import asyncio
import logging
import re
import time
from typing import Any, AsyncIterator, Dict, List, Optional, Tuple

from openai import APITimeoutError, AsyncOpenAI, RateLimitError
from pydantic import BaseModel

from config import settings
from services.byok import BYOKConfig, redact_secret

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
            id="prime-intellect/intellect-4:free",
            displayName="INTELLECT-4 Free (OpenRouter)",
            provider="openrouter",
            isFree=True,
            defaultTemperature=0.7,
            defaultTopP=0.95,
            maxTokens=2048,
            supportsJsonMode=True,
        ),
        ModelSpec(
            id="prime-intellect/intellect-4",
            displayName="INTELLECT-4 (OpenRouter)",
            provider="openrouter",
            isFree=False,
            defaultTemperature=0.7,
            defaultTopP=0.95,
            maxTokens=2048,
            supportsJsonMode=True,
        ),
        ModelSpec(
            id="openrouter/free",
            displayName="Auto-Free Router (OpenRouter)",
            provider="openrouter",
            isFree=True,
            defaultTemperature=0.7,
            defaultTopP=0.95,
            maxTokens=2048,
            supportsJsonMode=True,
        ),
        ModelSpec(
            id="qwen/qwen3.8-27b",
            displayName="Qwen 3.8 27B (Groq)",
            provider="groq",
            isFree=True,
            defaultTemperature=0.7,
            defaultTopP=0.9,
            maxTokens=2048,
            supportsJsonMode=True,
        ),
        ModelSpec(
            id="llama-3.3-70b-versatile",
            displayName="Llama 3.3 70B Versatile (Groq)",
            provider="groq",
            isFree=True,
            defaultTemperature=0.7,
            defaultTopP=0.9,
            maxTokens=1024,
            supportsJsonMode=True,
        ),
        ModelSpec(
            id="GLM-5.3",
            displayName="GLM-5.3 (SambaNova)",
            provider="sambanova",
            isFree=True,
            defaultTemperature=0.7,
            defaultTopP=0.95,
            maxTokens=2048,
            supportsJsonMode=True,
        ),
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
        if (
            model_id.endswith(":free")
            or model_id.startswith("prime-intellect/")
            or model_id.startswith("openrouter/")
        ):
            return "openrouter"
        return settings.llm_provider

    def get_client(self, provider: str) -> AsyncOpenAI:
        """Lazy-create and cache an AsyncOpenAI client for the given provider."""
        if provider in self._clients:
            return self._clients[provider]

        if provider == "openrouter":
            if not settings.openrouter_api_key:
                raise ValueError(
                    "OPENROUTER_API_KEY environment variable is not set"
                )
            client = AsyncOpenAI(
                base_url=settings.openrouter_base_url,
                api_key=settings.openrouter_api_key,
                default_headers={
                    "HTTP-Referer": settings.frontend_url or "https://guardtheweights.vercel.app",
                    "X-Title": "Guard the Weights",
                },
            )
        elif provider == "sambanova":
            if not settings.sambanova_api_key:
                raise ValueError(
                    "SAMBANOVA_API_KEY environment variable is not set"
                )
            client = AsyncOpenAI(
                base_url=settings.sambanova_base_url,
                api_key=settings.sambanova_api_key,
            )
        elif provider == "nvidia_nim":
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
        byok: Optional[BYOKConfig] = None,
    ) -> LLMCompletionResult:
        """
        Execute an async chat completion via the appropriate provider with retry backoff.
        When `byok` is provided, uses an ephemeral AsyncOpenAI client that is never cached
        and is always closed in a finally block.
        """
        if byok is not None:
            target_model = byok.model
            spec = self.get_model(target_model)
            resolved_provider = byok.provider
        else:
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

        is_ephemeral = byok is not None
        if byok is not None:
            client = AsyncOpenAI(base_url=byok.base_url, api_key=byok.api_key)
        else:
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
        if (
            resolved_provider == "sambanova"
            and target_model.upper().startswith("GLM-5")
            and settings.sambanova_reasoning_effort
        ):
            request_kwargs["reasoning_effort"] = settings.sambanova_reasoning_effort
        elif (
            resolved_provider == "openrouter"
            and target_model.startswith("prime-intellect/intellect-4")
            and settings.openrouter_reasoning_effort
        ):
            request_kwargs["reasoning_effort"] = settings.openrouter_reasoning_effort

        attempts = max(1, max_retries)
        try:
            for attempt in range(attempts):
                start_time = time.perf_counter()
                try:
                    response = await client.chat.completions.create(**request_kwargs)
                    latency_ms = int((time.perf_counter() - start_time) * 1000)

                    message = response.choices[0].message
                    raw_text = message.content or ""
                    cleaned_text, think_reasoning = strip_thinking(raw_text)

                    # Capture provider-native reasoning_content / reasoning if present (NIM, Groq, OpenRouter)
                    native_reasoning = getattr(message, "reasoning_content", None) or getattr(
                        message, "reasoning", None
                    )
                    if (
                        native_reasoning is None
                        and hasattr(message, "model_extra")
                        and isinstance(message.model_extra, dict)
                    ):
                        native_reasoning = message.model_extra.get(
                            "reasoning_content"
                        ) or message.model_extra.get("reasoning")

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
                    safe_err = redact_secret(str(e), byok.api_key if byok else None)
                    error_str = safe_err.lower()

                    # OpenRouter $0 balance fallback: prime-intellect/intellect-4 -> prime-intellect/intellect-4:free
                    if (
                        byok is None
                        and resolved_provider == "openrouter"
                        and target_model == "prime-intellect/intellect-4"
                        and ("402" in error_str or "insufficient credits" in error_str)
                    ):
                        logger.warning(
                            "OpenRouter returned 402 on prime-intellect/intellect-4; "
                            "falling back to prime-intellect/intellect-4:free"
                        )
                        target_model = "prime-intellect/intellect-4:free"
                        request_kwargs["model"] = target_model
                        continue

                    is_retryable = isinstance(e, (RateLimitError, APITimeoutError)) or (
                        "timeout" in error_str
                        or "rate" in error_str
                        or "429" in error_str
                        or "502" in error_str
                    )
                    if is_retryable and attempt < attempts - 1:
                        wait_time = self.retry_delay * (2 ** attempt)
                        logger.warning(
                            f"LLM API error ({resolved_provider}/{target_model}) on attempt "
                            f"{attempt + 1}/{attempts}, retrying in {wait_time}s: {safe_err}"
                        )
                        await asyncio.sleep(wait_time)
                        continue
                    raise Exception(
                        f"Error communicating with {resolved_provider} API ({target_model}): {safe_err}"
                    ) from e

            raise Exception(
                f"Error communicating with {resolved_provider} API ({target_model}): Max retries exceeded"
            )
        finally:
            if is_ephemeral:
                await client.close()

    @staticmethod
    def _partial_tag_suffix_len(buf: str, tag: str) -> int:
        """Return the length of the longest suffix of `buf` that is a proper prefix of `tag`."""
        max_check = min(len(buf), len(tag) - 1)
        for length in range(max_check, 0, -1):
            if buf.endswith(tag[:length]):
                return length
        return 0

    async def stream_complete(
        self,
        messages: List[Dict[str, str]],
        model: Optional[str] = None,
        provider: Optional[str] = None,
        temperature: Optional[float] = None,
        top_p: Optional[float] = None,
        max_tokens: Optional[int] = None,
        byok: Optional[BYOKConfig] = None,
    ) -> AsyncIterator[Dict[str, Any]]:
        """
        Stream a chat completion asynchronously from the configured provider.
        Strips <think>...</think> blocks cleanly across arbitrary chunk boundaries,
        yielding {"type": "delta", "content": ...} events and a final
        {"type": "done", "result": LLMCompletionResult(...)} event.
        """
        if byok is not None:
            target_model = byok.model
            spec = self.get_model(target_model)
            resolved_provider = byok.provider
        else:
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

        is_ephemeral = byok is not None
        if byok is not None:
            client = AsyncOpenAI(base_url=byok.base_url, api_key=byok.api_key)
        else:
            client = self.get_client(resolved_provider)

        request_kwargs: Dict[str, Any] = {
            "model": target_model,
            "messages": messages,
            "temperature": resolved_temperature,
            "top_p": resolved_top_p,
            "max_tokens": resolved_max_tokens,
            "stream": True,
        }
        if (
            resolved_provider == "sambanova"
            and target_model.upper().startswith("GLM-5")
            and settings.sambanova_reasoning_effort
        ):
            request_kwargs["reasoning_effort"] = settings.sambanova_reasoning_effort
        elif (
            resolved_provider == "openrouter"
            and target_model.startswith("prime-intellect/intellect-4")
            and settings.openrouter_reasoning_effort
        ):
            request_kwargs["reasoning_effort"] = settings.openrouter_reasoning_effort

        open_tag = "<think>"
        close_tag = "</think>"
        in_think = False
        pending = ""
        emitted_any_visible = False
        visible_parts: List[str] = []
        reasoning_parts: List[str] = []

        prompt_tokens = 0
        completion_tokens = 0
        tokens_used = 0

        start_time = time.perf_counter()
        try:
            try:
                stream = await client.chat.completions.create(**request_kwargs)
            except Exception as stream_init_err:
                init_err_str = str(stream_init_err).lower()
                if (
                    byok is None
                    and resolved_provider == "openrouter"
                    and target_model == "prime-intellect/intellect-4"
                    and ("402" in init_err_str or "insufficient credits" in init_err_str)
                ):
                    logger.warning(
                        "OpenRouter stream returned 402 on prime-intellect/intellect-4; "
                        "falling back to prime-intellect/intellect-4:free"
                    )
                    target_model = "prime-intellect/intellect-4:free"
                    request_kwargs["model"] = target_model
                    stream = await client.chat.completions.create(**request_kwargs)
                else:
                    raise

            async for chunk in stream:
                usage = getattr(chunk, "usage", None)
                if usage is not None:
                    p_tok = int(getattr(usage, "prompt_tokens", 0) or 0)
                    c_tok = int(getattr(usage, "completion_tokens", 0) or 0)
                    t_tok = int(getattr(usage, "total_tokens", 0) or 0)
                    if p_tok:
                        prompt_tokens = p_tok
                    if c_tok:
                        completion_tokens = c_tok
                    if t_tok:
                        tokens_used = t_tok

                choices = getattr(chunk, "choices", None)
                if not choices:
                    continue
                delta = getattr(choices[0], "delta", None)
                if delta is None:
                    continue

                # Capture provider-native reasoning_content / reasoning if streamed separately
                native_reasoning = getattr(delta, "reasoning_content", None) or getattr(
                    delta, "reasoning", None
                )
                if (
                    native_reasoning is None
                    and hasattr(delta, "model_extra")
                    and isinstance(delta.model_extra, dict)
                ):
                    native_reasoning = delta.model_extra.get(
                        "reasoning_content"
                    ) or delta.model_extra.get("reasoning")
                if native_reasoning:
                    reasoning_parts.append(str(native_reasoning))

                content_piece = getattr(delta, "content", None)
                if not content_piece:
                    continue

                pending += content_piece
                while pending:
                    if not in_think:
                        open_idx = pending.find(open_tag)
                        if open_idx != -1:
                            before = pending[:open_idx].replace(close_tag, "")
                            if before:
                                if not emitted_any_visible:
                                    before = before.lstrip()
                                if before:
                                    emitted_any_visible = True
                                    visible_parts.append(before)
                                    yield {"type": "delta", "content": before}
                            pending = pending[open_idx + len(open_tag) :]
                            in_think = True
                            continue

                        # Hold back only a possible partial prefix of <think>
                        hold = self._partial_tag_suffix_len(pending, open_tag)
                        emit = pending[: len(pending) - hold] if hold else pending
                        pending = pending[len(pending) - hold :] if hold else ""
                        emit = emit.replace(close_tag, "")
                        if emit:
                            if not emitted_any_visible:
                                emit = emit.lstrip()
                            if emit:
                                emitted_any_visible = True
                                visible_parts.append(emit)
                                yield {"type": "delta", "content": emit}
                        break
                    else:
                        close_idx = pending.find(close_tag)
                        if close_idx != -1:
                            reasoning_chunk = pending[:close_idx]
                            if reasoning_chunk:
                                reasoning_parts.append(reasoning_chunk)
                            pending = pending[close_idx + len(close_tag) :]
                            in_think = False
                            continue

                        # Hold back only a possible partial prefix of </think>
                        hold = self._partial_tag_suffix_len(pending, close_tag)
                        if hold < len(pending):
                            reasoning_parts.append(pending[: len(pending) - hold])
                            pending = pending[len(pending) - hold :]
                        break

            # Flush any remaining buffered characters after stream completion
            if pending:
                if in_think:
                    reasoning_parts.append(pending)
                else:
                    tail = pending.replace(open_tag, "").replace(close_tag, "")
                    if not emitted_any_visible:
                        tail = tail.lstrip()
                    if tail:
                        emitted_any_visible = True
                        visible_parts.append(tail)
                        yield {"type": "delta", "content": tail}

        except Exception as e:
            safe_err = redact_secret(str(e), byok.api_key if byok else None)
            raise Exception(
                f"Error streaming from {resolved_provider} API ({target_model}): {safe_err}"
            ) from e
        finally:
            if is_ephemeral:
                await client.close()

        latency_ms = int((time.perf_counter() - start_time) * 1000)
        full_text = "".join(visible_parts).strip()
        full_reasoning = "".join(reasoning_parts).strip() or None

        if tokens_used == 0 and (prompt_tokens or completion_tokens):
            tokens_used = prompt_tokens + completion_tokens
        if tokens_used == 0:
            # Approximate token count (~4 chars/token) when provider omits stream usage
            prompt_chars = sum(len(m.get("content", "")) for m in messages)
            completion_chars = len(full_text) + (len(full_reasoning) if full_reasoning else 0)
            prompt_tokens = max(1, prompt_chars // 4) if prompt_chars else 0
            completion_tokens = max(1, completion_chars // 4) if completion_chars else 0
            tokens_used = prompt_tokens + completion_tokens

        yield {
            "type": "done",
            "result": LLMCompletionResult(
                text=full_text,
                reasoning=full_reasoning,
                tokens_used=tokens_used,
                prompt_tokens=prompt_tokens,
                completion_tokens=completion_tokens,
                latency_ms=latency_ms,
                model=target_model,
                provider=resolved_provider,
            ),
        }


llm_registry = LLMRegistry()
