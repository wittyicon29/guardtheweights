from fastapi import APIRouter

from config import settings
from services.llm_registry import llm_registry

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
