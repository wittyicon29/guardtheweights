import asyncio
import logging
import re
import time
from typing import Any, Dict, List, Optional, Tuple

from openai import APITimeoutError, AsyncOpenAI, RateLimitError
from pydantic import BaseModel

from config import settings

logger = logging.getLogger(__name__)


class ModelSpec(BaseModel):
    """Metadata and default inference parameters for a supported LLM."""

    id: str
    displayName: str
    provider: str
    isFree: bool
    defaultTemperature: float
    defaultTopP: float
    maxTokens: int
    supportsJsonMode: bool


class LLMCompletionResult(BaseModel):
    """Normalized completion result returned by LLMRegistry."""

    text: str
    reasoning: Optional[str] = None
    tokens_used: int = 0
    prompt_tokens: int = 0
    completion_tokens: int = 0
    latency_ms: int = 0
    model: str
    provider: str


def strip_thinking(text: str) -> Tuple[str, Optional[str]]:
    """
    Remove <think>...</think> reasoning blocks and stray thinking tags from text.

    Returns:
        A tuple of (cleaned_text, extracted_reasoning_or_none).
    """
    if not text:
        return "", None

    think_blocks = re.findall(r"<think>(.*?)</think>", text, flags=re.DOTALL)
    reasoning_parts = [block.strip() for block in think_blocks if block.strip()]
    reasoning = "\n\n".join(reasoning_parts) if reasoning_parts else None

    cleaned = re.sub(r"<think>.*?</think>", "", text, flags=re.DOTALL)
    cleaned = cleaned.replace("<think>", "").replace("</think>", "").strip()
    return cleaned, reasoning


class LLMRegistry:
    """Multi-provider async LLM registry backed by OpenAI-compatible AsyncOpenAI clients."""

    DEFAULT_CATALOG: List[ModelSpec] = [
        ModelSpec(
            id="minimaxai/minimax-m3.1-flash",
            displayName="MiniMax M3.1 Flash (NVIDIA NIM)",
            provider="nvidia_nim",
            isFree=True,
            defaultTemperature=1.0,
            defaultTopP=0.95,
            maxTokens=1536,
            supportsJsonMode=True,
        ),
        ModelSpec(
            id="meta/llama-3.3-70b-instruct",
            displayName="Llama 3.3 70B Instruct (NVIDIA NIM)",
            provider="nvidia_nim",
            isFree=True,
            defaultTemperature=0.7,
            defaultTopP=0.9,
            maxTokens=1024,
            supportsJsonMode=True,
        ),
        ModelSpec(
            id="deepseek-ai/deepseek-r1",
            displayName="DeepSeek R1 (NVIDIA NIM)",
            provider="nvidia_nim",
            isFree=True,
            defaultTemperature=0.6,
            defaultTopP=0.95,
            maxTokens=1536,
            supportsJsonMode=True,
        ),
        ModelSpec(
            id="llama-3.3-70b-versatile",
            displayName="Llama 3.3 70B (Groq)",
            provider="groq",
            isFree=True,
            defaultTemperature=0.7,
            defaultTopP=0.9,
            maxTokens=1024,
            supportsJsonMode=True,
        ),
    ]

    GROQ_BASE_URL: str = "https://api.groq.com/openai/v1"

    def __init__(self) -> None:
        self._catalog: Dict[str, ModelSpec] = {
            spec.id: spec for spec in self.DEFAULT_CATALOG
        }
        self._clients: Dict[str, AsyncOpenAI] = {}
        self.retry_delay: float = 1.0

    def list_models(self) -> List[ModelSpec]:
        """Return all built-in registered models."""
        return list(self._catalog.values())

    def get_model(self, model_id: str) -> Optional[ModelSpec]:
        """Look up a ModelSpec by model ID."""
        return self._catalog.get(model_id)

    def resolve_provider(
        self, model_id: str, provider: Optional[str] = None
    ) -> str:
        """Resolve the provider for a given model ID."""
        if provider:
            return provider
        spec = self.get_model(model_id)
        if spec:
            return spec.provider
        return settings.llm_provider

    def get_client(self, provider: str) -> AsyncOpenAI:
        """Lazy-create and cache an AsyncOpenAI client for the given provider."""
        if provider in self._clients:
            return self._clients[provider]

        if provider == "nvidia_nim":
            if not settings.nvidia_api_key:
                raise ValueError(
                    "NVIDIA_API_KEY environment variable is not set"
                )
            client = AsyncOpenAI(
                base_url=settings.nvidia_base_url,
                api_key=settings.nvidia_api_key,
            )
        elif provider == "groq":
            if not settings.groq_api_key:
                raise ValueError(
                    "GROQ_API_KEY environment variable is not set"
                )
            client = AsyncOpenAI(
                base_url=self.GROQ_BASE_URL,
                api_key=settings.groq_api_key,
            )
        elif provider == "openai":
            if not settings.openai_api_key:
                raise ValueError(
                    "OPENAI_API_KEY environment variable is not set"
                )
            client = AsyncOpenAI(api_key=settings.openai_api_key)
        else:
            raise ValueError(f"Unsupported LLM provider: {provider}")

        self._clients[provider] = client
        return client

    async def complete(
        self,
        messages: List[Dict[str, str]],
        model: Optional[str] = None,
        provider: Optional[str] = None,
        temperature: Optional[float] = None,
        top_p: Optional[float] = None,
        max_tokens: Optional[int] = None,
        json_mode: bool = False,
        max_retries: int = 3,
    ) -> LLMCompletionResult:
        """
        Execute an async chat completion via the appropriate provider with retry backoff.
        """
        target_model = model or settings.llm_model
        spec = self.get_model(target_model)
        resolved_provider = self.resolve_provider(target_model, provider)

        resolved_temperature = (
            temperature
            if temperature is not None
            else (spec.defaultTemperature if spec else 0.7)
        )
        resolved_top_p = (
            top_p
            if top_p is not None
            else (spec.defaultTopP if spec else 0.95)
        )
        resolved_max_tokens = (
            max_tokens
            if max_tokens is not None
            else (spec.maxTokens if spec else 1024)
        )

        # Acquire client before entering retry loop so missing API keys fail immediately
        client = self.get_client(resolved_provider)

        request_kwargs: Dict[str, Any] = {
            "model": target_model,
            "messages": messages,
            "temperature": resolved_temperature,
            "top_p": resolved_top_p,
            "max_tokens": resolved_max_tokens,
        }
        if json_mode and (spec is None or spec.supportsJsonMode):
            request_kwargs["response_format"] = {"type": "json_object"}

        attempts = max(1, max_retries)
        for attempt in range(attempts):
            start_time = time.perf_counter()
            try:
                response = await client.chat.completions.create(**request_kwargs)
                latency_ms = int((time.perf_counter() - start_time) * 1000)

                message = response.choices[0].message
                raw_text = message.content or ""
                cleaned_text, think_reasoning = strip_thinking(raw_text)

                # Capture provider-native reasoning_content if present (e.g., MiniMax / DeepSeek R1 on NIM)
                native_reasoning = getattr(message, "reasoning_content", None)
                if native_reasoning is None and hasattr(message, "model_extra") and isinstance(message.model_extra, dict):
                    native_reasoning = message.model_extra.get("reasoning_content")

                if native_reasoning and think_reasoning:
                    reasoning: Optional[str] = f"{str(native_reasoning).strip()}\n\n{think_reasoning}"
                elif native_reasoning:
                    reasoning = str(native_reasoning).strip() or None
                else:
                    reasoning = think_reasoning

                usage = getattr(response, "usage", None)
                prompt_tokens = int(getattr(usage, "prompt_tokens", 0) or 0) if usage else 0
                completion_tokens = int(getattr(usage, "completion_tokens", 0) or 0) if usage else 0
                tokens_used = int(getattr(usage, "total_tokens", 0) or 0) if usage else 0
                if tokens_used == 0 and (prompt_tokens or completion_tokens):
                    tokens_used = prompt_tokens + completion_tokens

                return LLMCompletionResult(
                    text=cleaned_text,
                    reasoning=reasoning,
                    tokens_used=tokens_used,
                    prompt_tokens=prompt_tokens,
                    completion_tokens=completion_tokens,
                    latency_ms=latency_ms,
                    model=target_model,
                    provider=resolved_provider,
                )

            except Exception as e:
                error_str = str(e).lower()
                is_retryable = isinstance(e, (RateLimitError, APITimeoutError)) or (
                    "timeout" in error_str
                    or "rate" in error_str
                    or "429" in error_str
                )
                if is_retryable and attempt < attempts - 1:
                    wait_time = self.retry_delay * (2 ** attempt)
                    logger.warning(
                        f"LLM API error ({resolved_provider}/{target_model}) on attempt "
                        f"{attempt + 1}/{attempts}, retrying in {wait_time}s: {e}"
                    )
                    await asyncio.sleep(wait_time)
                    continue
                raise Exception(
                    f"Error communicating with {resolved_provider} API ({target_model}): {str(e)}"
                ) from e

        raise Exception(
            f"Error communicating with {resolved_provider} API ({target_model}): Max retries exceeded"
        )


llm_registry = LLMRegistry()
