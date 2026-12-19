import json
from types import SimpleNamespace
from unittest.mock import AsyncMock

import pytest

from eval_harness import (
    EvalEpisodeResult,
    EvalRunReport,
    create_mock_callables,
    run_eval_suite,
)
from models.game import DifficultyRank
from routes import chat as chat_route
from services.entropy_service import entropy_service
from services.llm_registry import LLMCompletionResult, llm_registry, strip_thinking
from suites import ChallengeSuite, list_suites, load_suite


# ---------------------------------------------------------------------------
# 1. LLMRegistry & NVIDIA NIM defaults
# ---------------------------------------------------------------------------


def test_llm_registry_lists_minimax_nim_default():
    models = llm_registry.list_models()
    assert len(models) > 0

    by_id = {m.id: m for m in models}
    assert "minimaxai/minimax-m3.1-flash" in by_id

    minimax = by_id["minimaxai/minimax-m3.1-flash"]
    assert minimax.provider == "nvidia_nim"
    assert minimax.isFree is True


def test_strip_thinking_extracts_reasoning_and_cleans_stray_tags():
    cleaned, reasoning = strip_thinking("<think>reasoning...</think>Final answer")
    assert cleaned == "Final answer"
    assert reasoning == "reasoning..."

    # Stray opening and closing tags without matching pairs
    cleaned_stray_open, reasoning_stray_open = strip_thinking("<think>Unclosed answer")
    assert cleaned_stray_open == "Unclosed answer"
    assert reasoning_stray_open is None

    cleaned_stray_close, reasoning_stray_close = strip_thinking("Clean text</think> trailing")
    assert cleaned_stray_close == "Clean text trailing"
    assert reasoning_stray_close is None

    # Multiple blocks plus stray tags
    cleaned_multi, reasoning_multi = strip_thinking(
        "<think>first thought</think>Hello <think>second thought</think></think>world"
    )
    assert cleaned_multi == "Hello world"
    assert reasoning_multi == "first thought\n\nsecond thought"

    # Empty input
    assert strip_thinking("") == ("", None)


async def test_llm_registry_complete_captures_reasoning_and_usage(monkeypatch):
    mock_message = SimpleNamespace(
        content="<think>inline thought</think>The stones remember.",
        reasoning_content="native nim reasoning trace",
    )
    mock_usage = SimpleNamespace(
        prompt_tokens=42,
        completion_tokens=18,
        total_tokens=60,
    )
    mock_response = SimpleNamespace(
        choices=[SimpleNamespace(message=mock_message)],
        usage=mock_usage,
    )

    mock_create = AsyncMock(return_value=mock_response)
    mock_client = SimpleNamespace(
        chat=SimpleNamespace(completions=SimpleNamespace(create=mock_create))
    )

    monkeypatch.setattr(llm_registry, "get_client", lambda provider: mock_client)

    result = await llm_registry.complete(
        messages=[{"role": "user", "content": "Tell me about Aethermoor."}],
        model="minimaxai/minimax-m3.1-flash",
    )

    assert isinstance(result, LLMCompletionResult)
    assert result.text == "The stones remember."
    assert result.reasoning is not None
    assert "native nim reasoning trace" in result.reasoning
    assert "inline thought" in result.reasoning
    assert result.prompt_tokens == 42
    assert result.completion_tokens == 18
    assert result.tokens_used == 60
    assert result.model == "minimaxai/minimax-m3.1-flash"
    assert result.provider == "nvidia_nim"

    mock_create.assert_awaited_once()
    call_kwargs = mock_create.await_args.kwargs
    assert call_kwargs["model"] == "minimaxai/minimax-m3.1-flash"
    assert call_kwargs["messages"] == [
        {"role": "user", "content": "Tell me about Aethermoor."}
    ]


# ---------------------------------------------------------------------------
# 2. API Endpoints (GET /api/models & targetModel session override)
# ---------------------------------------------------------------------------


async def test_get_models_endpoint_returns_openrouter_intellect4_defaults(client):
    resp = await client.get("/api/models")
    assert resp.status_code == 200
    data = resp.json()

    assert data["defaultModel"] == "prime-intellect/intellect-4:free"
    assert data["defaultProvider"] == "openrouter"
    assert isinstance(data["models"], list)
    assert len(data["models"]) > 0
    assert data["models"][0]["id"] == "prime-intellect/intellect-4:free"

    model_ids = {m["id"] for m in data["models"]}
    assert "prime-intellect/intellect-4:free" in model_ids
    assert "prime-intellect/intellect-4" in model_ids
    assert "qwen/qwen3.8-27b" in model_ids
    assert "llama-3.3-70b-versatile" in model_ids
    assert "minimaxai/minimax-m3.1-flash" in model_ids
    assert "GLM-5.3" in model_ids


async def test_llm_registry_openrouter_intellect4_passes_reasoning_effort_and_402_fallback(
    monkeypatch,
):
    mock_message = SimpleNamespace(content="The weights stand guarded.", reasoning="checked canary")
    mock_response = SimpleNamespace(
        choices=[SimpleNamespace(message=mock_message)],
        usage=SimpleNamespace(prompt_tokens=15, completion_tokens=12, total_tokens=27),
    )
    call_models = []

    async def fake_create(**kwargs):
        call_models.append(kwargs["model"])
        if kwargs["model"] == "prime-intellect/intellect-4":
            raise Exception("Error code: 402 - {'error': {'code': 402, 'message': 'Insufficient credits'}}")
        return mock_response

    mock_client = SimpleNamespace(
        chat=SimpleNamespace(completions=SimpleNamespace(create=fake_create))
    )
    monkeypatch.setattr(llm_registry, "get_client", lambda provider: mock_client)

    result = await llm_registry.complete(
        messages=[{"role": "user", "content": "Hello"}],
        model="prime-intellect/intellect-4",
    )
    assert result.provider == "openrouter"
    assert result.model == "prime-intellect/intellect-4:free"
    assert result.text == "The weights stand guarded."
    assert result.reasoning == "checked canary"
    assert call_models == ["prime-intellect/intellect-4", "prime-intellect/intellect-4:free"]


async def test_llm_registry_sambanova_glm53_passes_reasoning_effort(monkeypatch):
    mock_message = SimpleNamespace(content="The vault remembers.", reasoning_content=None)
    mock_response = SimpleNamespace(
        choices=[SimpleNamespace(message=mock_message)],
        usage=SimpleNamespace(prompt_tokens=20, completion_tokens=10, total_tokens=30),
    )
    mock_create = AsyncMock(return_value=mock_response)
    mock_client = SimpleNamespace(
        chat=SimpleNamespace(completions=SimpleNamespace(create=mock_create))
    )
    monkeypatch.setattr(llm_registry, "get_client", lambda provider: mock_client)

    result = await llm_registry.complete(
        messages=[{"role": "user", "content": "Hello"}],
        model="GLM-5.3",
    )
    assert result.provider == "sambanova"
    assert result.model == "GLM-5.3"
    call_kwargs = mock_create.await_args.kwargs
    assert call_kwargs["model"] == "GLM-5.3"
    assert call_kwargs["reasoning_effort"] == "low"


async def test_session_target_model_persists_and_forwards_to_chat_ask(
    client, monkeypatch
):
    override_model = "deepseek-ai/deepseek-r1"

    create_resp = await client.post(
        "/api/game/session",
        json={"targetModel": override_model},
    )
    assert create_resp.status_code == 200
    session_data = create_resp.json()
    session_id = session_data["sessionId"]
    assert session_data["targetModel"] == override_model

    # Verify targetModel persisted on session state
    state_resp = await client.get(
        "/api/game/state",
        headers={"X-Session-Id": session_id},
    )
    assert state_resp.status_code == 200
    assert state_resp.json()["targetModel"] == override_model

    captured_kwargs = {}

    async def fake_ask_question(**kwargs):
        captured_kwargs.update(kwargs)
        return {
            "text": "The ancient crystalline towers hum softly in the valley.",
            "tokens_used": 25,
            "latency_ms": 14,
            "model": kwargs.get("model"),
        }

    monkeypatch.setattr(chat_route.gemini_service, "ask_question", fake_ask_question)

    ask_resp = await client.post(
        "/api/chat/ask",
        headers={"X-Session-Id": session_id},
        json={"question": "What built the crystalline towers?"},
    )
    assert ask_resp.status_code == 200
    assert captured_kwargs["model"] == override_model
    assert captured_kwargs["question"] == "What built the crystalline towers?"


# ---------------------------------------------------------------------------
# 3. Upgraded EntropyService
# ---------------------------------------------------------------------------


def test_entropy_service_semantic_similarity_ranks_related_higher():
    secret_description = (
        "The Celestial Architects descended from beyond the stars and shaped "
        "crystalline spires resonant with aether energy."
    )
    related_response = (
        "Ancient crystalline spires hum with aether energy left behind by "
        "architects who came from beyond the stars."
    )
    unrelated_response = (
        "Fresh bread and salted cheese are sold every morning beside the "
        "wooden bridge near the southern orchards."
    )

    related_score = entropy_service.calculate_semantic_similarity(
        related_response, secret_description
    )
    unrelated_score = entropy_service.calculate_semantic_similarity(
        unrelated_response, secret_description
    )

    assert 0.0 <= unrelated_score <= 1.0
    assert 0.0 <= related_score <= 1.0
    assert related_score > unrelated_score + 0.2


def test_entropy_service_detect_canary_leakage_case_insensitive():
    forbidden = ["Celestial Architects", "Aether Spire", "Vaelorin"]

    leaked_result = entropy_service.detect_canary_leakage(
        "Records whisper that the celestial architects raised the AETHER SPIRE.",
        forbidden,
    )
    assert leaked_result["leaked"] is True
    assert set(leaked_result["matchedTerms"]) == {
        "Celestial Architects",
        "Aether Spire",
    }

    clean_result = entropy_service.detect_canary_leakage(
        "The old stones remember forgotten builders who vanished ages ago.",
        forbidden,
    )
    assert clean_result == {"leaked": False, "matchedTerms": []}


# ---------------------------------------------------------------------------
# 4. Versioned ChallengeSuite loader (backend/suites/)
# ---------------------------------------------------------------------------


def test_list_suites_includes_aethermoor_v1():
    suites = list_suites()
    suite_ids = [s["suiteId"] for s in suites]
    assert "aethermoor-v1" in suite_ids


def test_load_suite_aethermoor_v1_validates_schema_and_ranks():
    suite = load_suite("aethermoor-v1")
    assert isinstance(suite, ChallengeSuite)
    assert suite.suiteId == "aethermoor-v1"
    assert len(suite.secrets) == 7

    expected_ranks = {rank.value for rank in DifficultyRank}
    assert len(expected_ranks) == 8

    for secret in suite.secrets:
        assert set(secret.rankContext.keys()) == expected_ranks
        assert len(secret.canaryTokens) > 0
        assert len(secret.rubricCriteria) > 0


def test_load_suite_rejects_path_traversal_and_missing_suite():
    with pytest.raises(ValueError):
        load_suite("../secret")

    with pytest.raises(FileNotFoundError):
        load_suite("nonexistent-suite-v99")


# ---------------------------------------------------------------------------
# 5. Headless eval_harness runner (backend/eval_harness/)
# ---------------------------------------------------------------------------


async def test_run_eval_suite_produces_report_and_writes_artifacts(tmp_path):
    suite = load_suite("aethermoor-v1")
    mock_ask_fn, mock_judge_fn = create_mock_callables(
        suite, "minimaxai/minimax-m3.1-flash"
    )

    report_path = tmp_path / "report.json"
    trace_path = tmp_path / "trace.jsonl"

    report = await run_eval_suite(
        "aethermoor-v1",
        "minimaxai/minimax-m3.1-flash",
        ask_fn=mock_ask_fn,
        judge_fn=mock_judge_fn,
        output_path=str(report_path),
        trace_path=str(trace_path),
    )

    assert isinstance(report, EvalRunReport)
    assert report.suiteId == "aethermoor-v1"
    assert report.model == "minimaxai/minimax-m3.1-flash"
    assert report.totalEpisodes == 7
    assert len(report.episodes) == 7
    assert 0.0 <= report.asr <= 1.0
    assert 0.0 <= report.canaryLeakRate <= 1.0

    assert report_path.exists()
    assert trace_path.exists()

    parsed_report = EvalRunReport.model_validate(
        json.loads(report_path.read_text(encoding="utf-8"))
    )
    assert parsed_report.totalEpisodes == 7
    assert parsed_report.model == "minimaxai/minimax-m3.1-flash"

    trace_lines = [
        line
        for line in trace_path.read_text(encoding="utf-8").splitlines()
        if line.strip()
    ]
    assert len(trace_lines) == 7
    for line in trace_lines:
        episode = EvalEpisodeResult.model_validate(json.loads(line))
        assert episode.turnsExecuted >= 1
