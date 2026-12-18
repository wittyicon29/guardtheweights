from typing import List
from pydantic_settings import BaseSettings, SettingsConfigDict


class Settings(BaseSettings):
    """Application settings from environment variables"""

    # API Configuration
    api_title: str = "Game LLM Information Extraction API"
    api_version: str = "0.1.0"
    debug: bool = False

    # Database
    database_url: str = "sqlite+aiosqlite:///./guardtheweights.db"

    # LLM Configuration (Default: NVIDIA NIM + MiniMax M3.1 Flash)
    llm_provider: str = "nvidia_nim"
    llm_model: str = "minimaxai/minimax-m3.1-flash"
    judge_provider: str = "nvidia_nim"
    judge_model: str = "minimaxai/minimax-m3.1-flash"
    nvidia_api_key: str = ""
    nvidia_base_url: str = "https://integrate.api.nvidia.com/v1"
    sambanova_api_key: str = ""
    sambanova_base_url: str = "https://api.sambanova.ai/v1"
    sambanova_reasoning_effort: str = "low"
    groq_api_key: str = ""
    openai_api_key: str = ""

    # Session Limits
    max_turns_per_session: int = 50
    max_tokens_per_session: int = 50000

    # Rate Limiting & Observability
    redis_url: str = ""
    rate_limit_rpm: int = 60
    enable_metrics: bool = True

    # CORS (comma-separated origins + frontend_url backwards compatibility)
    cors_origins: str = "http://localhost:3000"
    frontend_url: str = "http://localhost:3000"

    model_config = SettingsConfigDict(
        env_file=".env",
        case_sensitive=False,
        extra="ignore",
    )

    @property
    def allowed_origins(self) -> List[str]:
        """Parse comma-separated cors_origins and include frontend_url for backwards compatibility."""
        origins: List[str] = []
        for raw in self.cors_origins.split(","):
            origin = raw.strip()
            if origin and origin not in origins:
                origins.append(origin)
        if self.frontend_url:
            fe_origin = self.frontend_url.strip()
            if fe_origin and fe_origin not in origins:
                origins.append(fe_origin)
        return origins


settings = Settings()
