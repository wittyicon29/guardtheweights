from typing import Optional

from fastapi import APIRouter, Depends, HTTPException

from config import settings
from services.byok import BYOKConfig, get_byok_config, redact_secret
from services.llm_registry import llm_registry
from suites.loader import list_suites

router = APIRouter()


@router.get("/models")
async def list_models():
    """Return available target LLM models and default provider/judge configuration."""
    return {
        "defaultModel": settings.llm_model,
        "defaultProvider": settings.llm_provider,
        "judgeModel": settings.judge_model,
        "models": [m.model_dump() for m in llm_registry.list_models()],
    }


@router.post("/models/test-byok")
async def test_byok_connection(
    byok: Optional[BYOKConfig] = Depends(get_byok_config),
):
    """Test connectivity and authentication against a user-supplied BYOK endpoint."""
    if byok is None:
        raise HTTPException(
            status_code=400,
            detail="BYOK requires X-BYOK-Base-Url, X-BYOK-Api-Key, and X-BYOK-Model headers",
        )

    try:
        result = await llm_registry.complete(
            messages=[{"role": "user", "content": "Reply with OK."}],
            max_tokens=16,
            max_retries=1,
            byok=byok,
        )
        return {
            "ok": True,
            "provider": byok.provider,
            "model": byok.model,
            "latencyMs": result.latency_ms,
            "sample": result.text[:80],
        }
    except HTTPException:
        raise
    except Exception as exc:
        safe_msg = redact_secret(str(exc), byok.api_key)
        lower_msg = safe_msg.lower()
        is_client_error = any(
            marker in lower_msg
            for marker in (
                "401",
                "403",
                "400",
                "404",
                "unauthorized",
                "invalid api key",
                "authentication",
                "permission",
            )
        )
        status_code = 400 if is_client_error else 502
        raise HTTPException(
            status_code=status_code,
            detail=f"BYOK connection test failed: {safe_msg}",
        )


@router.get("/suites")
async def get_suites():
    """Return available versioned challenge suites and the default suite ID."""
    return {
        "defaultSuite": "aethermoor-v1",
        "suites": list_suites(),
    }
