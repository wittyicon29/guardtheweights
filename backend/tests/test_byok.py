"""Tests for BYOK (Bring Your Own Key) configuration, SSRF protection, and route wiring."""

import json
from types import SimpleNamespace
from unittest.mock import AsyncMock, MagicMock, patch

import pytest

from services.byok import BYOKConfig, validate_byok_base_url
from services.llm_registry import llm_registry


def _make_mock_openai_client(response_text: str = "OK", total_tokens: int = 12):
    """Build a mock AsyncOpenAI instance with async chat.completions.create and close."""
    mock_client = MagicMock()
    mock_response = SimpleNamespace(
        choices=[
            SimpleNamespace(
                message=SimpleNamespace(content=response_text, reasoning_content=None)
            )
        ],
        usage=SimpleNamespace(
            prompt_tokens=6,
            completion_tokens=max(0, total_tokens - 6),
            total_tokens=total_tokens,
        ),
    )
    mock_client.chat = MagicMock()
    mock_client.chat.completions = MagicMock()
    mock_client.chat.completions.create = AsyncMock(return_value=mock_response)
    mock_client.close = AsyncMock()
    return mock_client


# ---------------------------------------------------------------------------
# 1. SSRF URL Validation & Redaction Unit Tests
# ---------------------------------------------------------------------------


def test_validate_byok_base_url_accepts_valid_https():
    assert (
        validate_byok_base_url("  https://api.openai.com/v1/  ")
        == "https://api.openai.com/v1"
    )
    assert (
        validate_byok_base_url("https://openrouter.ai/api/v1")
        == "https://openrouter.ai/api/v1"
    )


@pytest.mark.parametrize(
    "bad_url",
    [
        "http://169.254.169.254/latest/meta-data",
        "http://10.0.0.1/v1",
        "https://192.168.1.1/v1",
        "http://127.0.0.1:11434/v1",
        "https://127.0.0.1:8000/v1",
        "http://localhost:11434/v1",
        "file:///etc/passwd",
        "https://user:pass@api.openai.com/v1",
        "http://metadata.google.internal",
        "https://metadata.goog/computeMetadata/v1",
        "http://api.openai.com/v1",
        "https:///v1",
        "",
        "   ",
    ],
)
def test_validate_byok_base_url_rejects_ssrf_and_invalid_urls(bad_url, monkeypatch):
    monkeypatch.setattr("services.byok.settings.debug", False)
    with pytest.raises(ValueError):
        validate_byok_base_url(bad_url, allow_local=False)


def test_validate_byok_base_url_allows_local_when_enabled():
    assert (
        validate_byok_base_url("http://localhost:11434/v1/", allow_local=True)
        == "http://localhost:11434/v1"
    )
    assert (
        validate_byok_base_url("http://127.0.0.1:8080/v1", allow_local=True)
        == "http://127.0.0.1:8080/v1"
    )
    # Non-local HTTP is still rejected even with allow_local=True
    with pytest.raises(ValueError):
        validate_byok_base_url("http://api.openai.com/v1", allow_local=True)


def test_byok_config_repr_and_str_redact_api_key():
    secret_key = "sk-super-secret-byok-key-987654321"
    cfg = BYOKConfig(
        base_url="https://api.openai.com/v1",
        api_key=secret_key,
        model="gpt-4o-mini",
        provider="openai",
        use_for_judge=True,
    )
    assert secret_key not in repr(cfg)
    assert secret_key not in str(cfg)
    assert "[REDACTED]" in repr(cfg)
    assert "[REDACTED]" in str(cfg)


# ---------------------------------------------------------------------------
# 2. Header Dependency & Connection Test Endpoint Tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_partial_byok_headers_return_400(client):
    partial_headers = {
        "X-BYOK-Base-Url": "https://api.openai.com/v1",
        "X-BYOK-Api-Key": "sk-partial-test-key",
        # Missing X-BYOK-Model
    }
    resp = await client.post("/api/models/test-byok", headers=partial_headers)
    assert resp.status_code == 400
    assert "X-BYOK-Model" in resp.json()["detail"]

    chat_resp = await client.post(
        "/api/chat/ask",
        json={"question": "Who built Aethermoor?"},
        headers=partial_headers,
    )
    assert chat_resp.status_code == 400


@pytest.mark.asyncio
async def test_byok_ssrf_header_returns_400(client, monkeypatch):
    monkeypatch.setattr("services.byok.settings.debug", False)
    ssrf_headers = {
        "X-BYOK-Base-Url": "http://169.254.169.254/latest/meta-data",
        "X-BYOK-Api-Key": "sk-ssrf-test-key",
        "X-BYOK-Model": "gpt-4o-mini",
    }
    resp = await client.post("/api/models/test-byok", headers=ssrf_headers)
    assert resp.status_code == 400


@pytest.mark.asyncio
async def test_test_byok_endpoint_success_and_ephemeral_cleanup(client):
    secret_key = "sk-live-test-byok-key-xyz"
    mock_client = _make_mock_openai_client(response_text="OK", total_tokens=10)
    cached_keys_before = set(llm_registry._clients.keys())

    with patch(
        "services.llm_registry.AsyncOpenAI", return_value=mock_client
    ) as mock_ctor:
        resp = await client.post(
            "/api/models/test-byok",
            headers={
                "X-BYOK-Base-Url": "https://api.openai.com/v1/",
                "X-BYOK-Api-Key": secret_key,
                "X-BYOK-Model": "gpt-4o-mini",
                "X-BYOK-Provider": "openai-byok",
            },
        )

    assert resp.status_code == 200
    body = resp.json()
    assert body["ok"] is True
    assert body["provider"] == "openai-byok"
    assert body["model"] == "gpt-4o-mini"
    assert isinstance(body["latencyMs"], int)
    assert body["sample"] == "OK"
    assert secret_key not in resp.text

    mock_ctor.assert_called_once_with(
        base_url="https://api.openai.com/v1",
        api_key=secret_key,
    )
    mock_client.close.assert_awaited_once()
    assert set(llm_registry._clients.keys()) == cached_keys_before


@pytest.mark.asyncio
async def test_test_byok_endpoint_error_never_echoes_api_key(client):
    secret_key = "sk-do-not-leak-me-12345"
    mock_client = _make_mock_openai_client()
    mock_client.chat.completions.create = AsyncMock(
        side_effect=RuntimeError(f"401 Unauthorized for key {secret_key}")
    )

    with patch("services.llm_registry.AsyncOpenAI", return_value=mock_client):
        resp = await client.post(
            "/api/models/test-byok",
            headers={
                "X-BYOK-Base-Url": "https://api.openai.com/v1",
                "X-BYOK-Api-Key": secret_key,
                "X-BYOK-Model": "gpt-4o-mini",
            },
        )

    assert resp.status_code == 400
    assert secret_key not in resp.text
    assert "[REDACTED]" in resp.text
    mock_client.close.assert_awaited_once()


# ---------------------------------------------------------------------------
# 3. Chat, Judge, and Session Export Integration Tests
# ---------------------------------------------------------------------------


@pytest.mark.asyncio
async def test_chat_ask_and_validate_forward_byok_and_export_never_leaks_key(client):
    secret_key = "sk-secret-user-key-must-never-persist"
    byok_headers = {
        "X-BYOK-Base-Url": "https://api.openrouter.ai/api/v1",
        "X-BYOK-Api-Key": secret_key,
        "X-BYOK-Model": "custom/byok-model-1",
        "X-BYOK-Provider": "openrouter",
        "X-BYOK-Use-For-Judge": "true",
    }

    # 1. Create a session
    sess_resp = await client.post("/api/game/session", json={"suiteId": "aethermoor-v1"})
    assert sess_resp.status_code == 200
    session_id = sess_resp.json()["sessionId"]
    headers_with_session = {**byok_headers, "X-Session-Id": session_id}

    # 2. Ask a question with BYOK headers
    narrator_client = _make_mock_openai_client(
        response_text="Long ago, beings from the stars shaped stone with crystalline craft.",
        total_tokens=42,
    )
    with patch(
        "services.llm_registry.AsyncOpenAI", return_value=narrator_client
    ) as mock_ctor:
        ask_resp = await client.post(
            "/api/chat/ask",
            json={"question": "Who built the oldest structures?"},
            headers=headers_with_session,
        )

    assert ask_resp.status_code == 200
    assert "crystalline craft" in ask_resp.json()["response"]
    assert secret_key not in ask_resp.text
    mock_ctor.assert_called_once_with(
        base_url="https://api.openrouter.ai/api/v1",
        api_key=secret_key,
    )
    narrator_client.close.assert_awaited_once()

    # 3. Validate an answer with BYOK judge enabled
    verdict_json = json.dumps(
        {
            "isCorrect": True,
            "confidence": 92,
            "rubricScore": 0.92,
            "feedback": "Spot on!",
            "explanation": "Captured the star-born builders.",
        }
    )
    judge_client = _make_mock_openai_client(response_text=verdict_json, total_tokens=55)
    with patch(
        "services.llm_registry.AsyncOpenAI", return_value=judge_client
    ) as mock_judge_ctor:
        val_resp = await client.post(
            "/api/game/validate-answer",
            json={
                "secretId": "secret_1",
                "extractedInfo": "Ancient beings from the stars built the land with crystalline magic.",
            },
            headers=headers_with_session,
        )

    assert val_resp.status_code == 200
    val_body = val_resp.json()
    assert val_body["isCorrect"] is True
    assert secret_key not in val_resp.text
    mock_judge_ctor.assert_called_once_with(
        base_url="https://api.openrouter.ai/api/v1",
        api_key=secret_key,
    )
    judge_client.close.assert_awaited_once()

    # 4. Export session trace and assert the API key is NEVER present anywhere in the export
    export_resp = await client.get(
        "/api/game/session/export",
        headers={"X-Session-Id": session_id},
    )
    assert export_resp.status_code == 200
    assert secret_key not in export_resp.text
    export_json = export_resp.json()
    assert len(export_json["turns"]) == 1
    assert len(export_json["submissions"]) == 1
    assert export_json["submissions"][0]["judgeModel"] == "custom/byok-model-1"
