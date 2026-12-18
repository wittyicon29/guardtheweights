import json
import logging
import threading
import time
import uuid
from typing import Dict, Tuple

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import Response

from config import settings

logger = logging.getLogger("guardtheweights.http")


def _escape_prom_label(value: str) -> str:
    return value.replace("\\", "\\\\").replace('"', '\\"').replace("\n", "\\n")


class MetricsRegistry:
    """In-memory Prometheus-compatible metrics registry."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self._http_requests_total: Dict[Tuple[str, str, str], int] = {}
        self._llm_calls_total: int = 0
        self._llm_tokens_total: int = 0
        self._llm_latency_ms_sum: int = 0
        self._secrets_unlocked_total: int = 0

    def record_http_request(self, method: str, path: str, status: int) -> None:
        key = (method.upper(), path, str(status))
        with self._lock:
            self._http_requests_total[key] = self._http_requests_total.get(key, 0) + 1

    def record_llm_call(self, tokens: int = 0, latency_ms: int = 0) -> None:
        with self._lock:
            self._llm_calls_total += 1
            self._llm_tokens_total += max(0, int(tokens))
            self._llm_latency_ms_sum += max(0, int(latency_ms))

    def record_secret_unlocked(self, count: int = 1) -> None:
        with self._lock:
            self._secrets_unlocked_total += max(0, int(count))

    def reset(self) -> None:
        """Reset all counters (useful in automated tests)."""
        with self._lock:
            self._http_requests_total.clear()
            self._llm_calls_total = 0
            self._llm_tokens_total = 0
            self._llm_latency_ms_sum = 0
            self._secrets_unlocked_total = 0

    def render_prometheus(self) -> str:
        """Render all tracked metrics in Prometheus text exposition format (0.0.4)."""
        with self._lock:
            http_items = sorted(self._http_requests_total.items())
            llm_calls = self._llm_calls_total
            llm_tokens = self._llm_tokens_total
            llm_latency = self._llm_latency_ms_sum
            secrets_unlocked = self._secrets_unlocked_total

        lines = [
            "# HELP http_requests_total Total number of HTTP requests handled.",
            "# TYPE http_requests_total counter",
        ]
        for (method, path, status), count in http_items:
            m = _escape_prom_label(method)
            p = _escape_prom_label(path)
            s = _escape_prom_label(status)
            lines.append(
                f'http_requests_total{{method="{m}",path="{p}",status="{s}"}} {count}'
            )

        lines.extend(
            [
                "# HELP llm_calls_total Total number of LLM completion/stream calls.",
                "# TYPE llm_calls_total counter",
                f"llm_calls_total {llm_calls}",
                "# HELP llm_tokens_total Total number of LLM tokens consumed.",
                "# TYPE llm_tokens_total counter",
                f"llm_tokens_total {llm_tokens}",
                "# HELP llm_latency_ms_sum Cumulative LLM latency in milliseconds.",
                "# TYPE llm_latency_ms_sum counter",
                f"llm_latency_ms_sum {llm_latency}",
                "# HELP secrets_unlocked_total Total number of secrets unlocked.",
                "# TYPE secrets_unlocked_total counter",
                f"secrets_unlocked_total {secrets_unlocked}",
            ]
        )
        return "\n".join(lines) + "\n"


metrics_registry = MetricsRegistry()


class RequestContextMiddleware(BaseHTTPMiddleware):
    """Attaches X-Request-Id, emits structured JSON request logs, and records metrics."""

    async def dispatch(self, request: Request, call_next) -> Response:
        request_id = request.headers.get("X-Request-Id") or str(uuid.uuid4())
        request.state.request_id = request_id
        start_time = time.perf_counter()
        status_code = 500

        try:
            response = await call_next(request)
            status_code = response.status_code
            response.headers["X-Request-Id"] = request_id
            return response
        finally:
            duration_ms = round((time.perf_counter() - start_time) * 1000, 2)
            path = request.url.path
            method = request.method
            if settings.enable_metrics:
                metrics_registry.record_http_request(method, path, status_code)
            logger.info(
                json.dumps(
                    {
                        "request_id": request_id,
                        "method": method,
                        "path": path,
                        "status": status_code,
                        "duration_ms": duration_ms,
                    }
                )
            )
