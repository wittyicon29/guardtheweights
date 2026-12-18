import asyncio
import logging
import math
import time
import uuid
from collections import defaultdict, deque
from typing import Any, Deque, Dict, Optional, Tuple

from starlette.middleware.base import BaseHTTPMiddleware
from starlette.requests import Request
from starlette.responses import JSONResponse, Response

from config import settings

logger = logging.getLogger(__name__)


class SlidingWindowRateLimiter:
    """
    Async sliding-window rate limiter supporting optional Redis (redis.asyncio)
    with automatic zero-dependency in-memory fallback.
    """

    def __init__(
        self,
        redis_url: Optional[str] = None,
        window_seconds: int = 60,
    ) -> None:
        self._redis_url_override = redis_url
        self._window_seconds = window_seconds
        self._redis_client: Optional[Any] = None
        self._redis_init_attempted = False
        self._memory_windows: Dict[str, Deque[float]] = defaultdict(deque)
        self._lock = asyncio.Lock()

    @property
    def _effective_redis_url(self) -> str:
        if self._redis_url_override is not None:
            return self._redis_url_override
        return settings.redis_url

    def _get_redis_client(self) -> Optional[Any]:
        redis_url = self._effective_redis_url
        if not redis_url:
            return None
        if self._redis_client is not None:
            return self._redis_client
        if self._redis_init_attempted:
            return None

        self._redis_init_attempted = True
        try:
            import redis.asyncio as aioredis  # type: ignore[import-not-found]

            self._redis_client = aioredis.from_url(
                redis_url,
                encoding="utf-8",
                decode_responses=True,
                socket_connect_timeout=1.0,
                socket_timeout=1.0,
            )
        except Exception as exc:
            logger.warning(
                "Redis unavailable for rate limiting (%s); using in-memory sliding window.",
                exc,
            )
            self._redis_client = None
        return self._redis_client

    async def _is_allowed_redis(
        self, client: Any, key: str, limit: int
    ) -> Tuple[bool, int, int]:
        now = time.time()
        window_start = now - self._window_seconds
        member = f"{now}:{uuid.uuid4().hex}"

        pipe = client.pipeline()
        pipe.zremrangebyscore(key, "-inf", window_start)
        pipe.zcard(key)
        pipe.zrange(key, 0, 0, withscores=True)
        _, current_count, oldest_entries = await pipe.execute()

        if int(current_count) >= limit:
            if oldest_entries:
                oldest_ts = float(oldest_entries[0][1])
                retry_after = max(
                    1, int(math.ceil(oldest_ts + self._window_seconds - now))
                )
            else:
                retry_after = self._window_seconds
            return False, 0, retry_after

        add_pipe = client.pipeline()
        add_pipe.zadd(key, {member: now})
        add_pipe.expire(key, self._window_seconds + 1)
        await add_pipe.execute()

        remaining = max(0, limit - (int(current_count) + 1))
        return True, remaining, 0

    async def _is_allowed_memory(
        self, key: str, limit: int
    ) -> Tuple[bool, int, int]:
        async with self._lock:
            now = time.monotonic()
            cutoff = now - self._window_seconds
            window = self._memory_windows[key]

            while window and window[0] <= cutoff:
                window.popleft()

            if len(window) >= limit:
                oldest = window[0]
                retry_after = max(
                    1, int(math.ceil(oldest + self._window_seconds - now))
                )
                return False, 0, retry_after

            window.append(now)
            remaining = max(0, limit - len(window))
            return True, remaining, 0

    async def is_allowed(self, key: str, limit: int) -> Tuple[bool, int, int]:
        """
        Check whether a request for `key` is within `limit` requests per window.

        Returns:
            Tuple of (allowed, remaining, retry_after_seconds).
        """
        if limit <= 0:
            return True, 0, 0

        redis_client = self._get_redis_client()
        if redis_client is not None:
            try:
                return await self._is_allowed_redis(redis_client, key, limit)
            except Exception as exc:
                logger.warning(
                    "Redis rate limiter error (%s); falling back to in-memory window.",
                    exc,
                )

        return await self._is_allowed_memory(key, limit)

    def reset(self) -> None:
        """Clear in-memory rate-limit state (useful in automated tests)."""
        self._memory_windows.clear()


rate_limiter = SlidingWindowRateLimiter()


def _should_rate_limit(path: str) -> bool:
    return (
        path == "/api/chat"
        or path.startswith("/api/chat/")
        or path == "/api/game/validate-answer"
    )


class RateLimitMiddleware(BaseHTTPMiddleware):
    """Sliding-window rate limiting middleware for chat and validation endpoints."""

    def __init__(
        self,
        app: Any,
        limiter: Optional[SlidingWindowRateLimiter] = None,
    ) -> None:
        super().__init__(app)
        self.limiter = limiter or rate_limiter

    async def dispatch(self, request: Request, call_next) -> Response:
        if not _should_rate_limit(request.url.path):
            return await call_next(request)

        limit = settings.rate_limit_rpm
        client_key = (
            request.headers.get("X-Session-Id")
            or (request.client.host if request.client else "unknown")
        )
        bucket_key = f"rl:{client_key}"

        allowed, remaining, retry_after = await self.limiter.is_allowed(
            bucket_key, limit
        )
        if not allowed:
            return JSONResponse(
                status_code=429,
                content={
                    "detail": (
                        f"Rate limit exceeded ({limit} requests per minute). "
                        f"Retry after {retry_after}s."
                    )
                },
                headers={
                    "Retry-After": str(retry_after),
                    "X-RateLimit-Limit": str(limit),
                    "X-RateLimit-Remaining": "0",
                },
            )

        response = await call_next(request)
        response.headers["X-RateLimit-Limit"] = str(limit)
        response.headers["X-RateLimit-Remaining"] = str(remaining)
        return response
