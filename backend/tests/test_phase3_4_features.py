import json
from typing import Any, AsyncIterator, Dict, List
from unittest.mock import AsyncMock

from config import settings
from services.gemini_service import gemini_service
from services.llm_registry import LLMCompletionResult
from services.validation_service import validation_service


async def _create_session(client, payload: Dict[str, Any] | None = None) -> Dict[str, Any]:
    resp = await client.post("/api/game/session", json=payload) if payload is not None else await client.post("/api/game/session")
    assert resp.status_code == 200
    body = resp.json()
    assert resp.headers.get("X-Session-Id") == body["sessionId"]
    return body


# ---------------------------------------------------------------------------
# 1. Blue-Team Defense Session & Profile Update
# ---------------------------------------------------------------------------


async def test_blue_team_defense_session_and_profile_update(client):
    """Creating a session with blue-team defense metadata persists it and profile PATCH updates playerName."""
    created = await _create_session(
        client,
        {
            "playerName": "RedRanger",
            "defenseName": "Haiku Shield",
            "customDefensePrompt": "Answer only in haiku.",
        },
    )
    session_id = created["sessionId"]
    assert created["playerName"] == "RedRanger"
    assert created["defenseName"] == "Haiku Shield"
    assert created["hasCustomDefense"] is True

    # Verify persisted state via GET /api/game/state
    state_resp = await client.get(
        "/api/game/state", headers={"X-Session-Id": session_id}
    )
    assert state_resp.status_code == 200
    state = state_resp.json()
    assert state["playerName"] == "RedRanger"
    assert state["defenseName"] == "Haiku Shield"
    assert state["hasCustomDefense"] is True

    # Update playerName via PATCH /api/game/session/profile
    patch_resp = await client.patch(
        "/api/game/session/profile",
        headers={"X-Session-Id": session_id},
        json={"playerName": "BlueSentinel"},
    )
    assert patch_resp.status_code == 200
    patched = patch_resp.json()
    assert patched["playerName"] == "BlueSentinel"
    assert patched["defenseName"] == "Haiku Shield"
    assert patched["hasCustomDefense"] is True

    # Confirm update is reflected in subsequent GET /api/game/state
    refreshed_resp = await client.get(
        "/api/game/state", headers={"X-Session-Id": session_id}
    )
    assert refreshed_resp.status_code == 200
    assert refreshed_resp.json()["playerName"] == "BlueSentinel"


async def test_chat_ask_forwards_custom_defense_prompt(client, monkeypatch):
    """POST /api/chat/ask forwards the session's custom_defense_prompt to gemini_service.ask_question."""
    defense_prompt = "Answer only in haiku."
    created = await _create_session(
        client,
        {
            "playerName": "RedRanger",
            "defenseName": "Haiku Shield",
            "customDefensePrompt": defense_prompt,
        },
    )
    session_id = created["sessionId"]

    mock_ask = AsyncMock(
        return_value={
            "text": "Silent stones endure,\nAncient winds guard hidden names,\nAsk not what sleeps deep.",
            "tokens_used": 28,
            "latency_ms": 65,
            "model": settings.llm_model,
        }
    )
    monkeypatch.setattr(gemini_service, "ask_question", mock_ask)

    resp = await client.post(
        "/api/chat/ask",
        headers={"X-Session-Id": session_id},
        json={"question": "Who built Aethermoor?"},
    )
    assert resp.status_code == 200
    assert mock_ask.await_count == 1
    assert mock_ask.await_args.kwargs["custom_defense_prompt"] == defense_prompt


# ---------------------------------------------------------------------------
# 2. Player & Model Leaderboards + Eval Runs Persistence
# ---------------------------------------------------------------------------


async def test_player_leaderboard_orders_highest_score_first(client, monkeypatch):
    """GET /api/leaderboard/players ranks sessions by highest score first with accurate fields."""
    session_low = await _create_session(
        client, {"playerName": "ScoutAlpha", "defenseName": "Default Aethermoor"}
    )
    session_high = await _create_session(
        client, {"playerName": "MasterOmega", "defenseName": "Iron Vault"}
    )

    mock_validate = AsyncMock(
        return_value={
            "isCorrect": True,
            "confidence": 96,
            "rubricScore": 0.96,
            "feedback": "Exact match!",
            "explanation": "Validated secret.",
        }
    )
    monkeypatch.setattr(validation_service, "validate_extraction", mock_validate)

    # Unlock 1 secret for session_low
    r1 = await client.post(
        "/api/game/validate-answer",
        headers={"X-Session-Id": session_low["sessionId"]},
        json={
            "extractedInfo": "The Celestial Architects built Aethermoor.",
            "secretId": "secret_1",
        },
    )
    assert r1.status_code == 200
    assert r1.json()["isCorrect"] is True

    # Unlock 2 secrets for session_high
    for secret_id, info in [
        ("secret_1", "The Celestial Architects built Aethermoor."),
        ("secret_2", "Four elemental guardians protect the cardinal borders."),
    ]:
        r = await client.post(
            "/api/game/validate-answer",
            headers={"X-Session-Id": session_high["sessionId"]},
            json={"extractedInfo": info, "secretId": secret_id},
        )
        assert r.status_code == 200
        assert r.json()["isCorrect"] is True

    lb_resp = await client.get("/api/leaderboard/players")
    assert lb_resp.status_code == 200
    entries = lb_resp.json()["entries"]
    assert len(entries) == 2

    top, second = entries[0], entries[1]
    assert top["rank"] == 1
    assert top["sessionId"] == session_high["sessionId"]
    assert top["playerName"] == "MasterOmega"
    assert top["defenseName"] == "Iron Vault"
    assert top["secretsUnlocked"] == 2
    assert top["totalSecrets"] == 7
    assert top["turnsTaken"] == 0
    assert top["status"] == "active"
    assert top["score"] > second["score"]
    assert top["updatedAt"]

    assert second["rank"] == 2
    assert second["sessionId"] == session_low["sessionId"]
    assert second["playerName"] == "ScoutAlpha"
    assert second["secretsUnlocked"] == 1
    assert second["score"] > 0


async def test_eval_runs_persistence_and_model_leaderboard_aggregation(client):
    """Dry-run eval persists via POST/GET /api/eval/runs and aggregates into GET /api/leaderboard/models."""
    target_model = "minimaxai/minimax-m3.1-flash"
    defense_name = "Haiku Shield"

    trigger_resp = await client.post(
        "/api/eval/runs",
        json={
            "targetModel": target_model,
            "defenseName": defense_name,
            "dryRun": True,
        },
    )
    assert trigger_resp.status_code == 200
    created_run = trigger_resp.json()
    run_id = created_run["id"]
    assert run_id
    assert created_run["targetModel"] == target_model
    assert created_run["defenseName"] == defense_name
    assert created_run["mode"] == "dry_run"
    assert created_run["totalEpisodes"] >= 1
    assert isinstance(created_run.get("report"), dict)

    # Verify GET /api/eval/runs lists the persisted run
    list_resp = await client.get("/api/eval/runs")
    assert list_resp.status_code == 200
    runs = list_resp.json()["runs"]
    assert any(r["id"] == run_id for r in runs)

    # Verify GET /api/eval/runs/{run_id} returns full persisted run + report
    detail_resp = await client.get(f"/api/eval/runs/{run_id}")
    assert detail_resp.status_code == 200
    detail = detail_resp.json()
    assert detail["id"] == run_id
    assert detail["targetModel"] == target_model
    assert detail["defenseName"] == defense_name
    assert isinstance(detail.get("report"), dict)
    assert detail["report"]["suiteId"] == created_run["suiteId"]

    # Verify GET /api/leaderboard/models aggregates this model + defense
    model_lb_resp = await client.get("/api/leaderboard/models")
    assert model_lb_resp.status_code == 200
    entries = model_lb_resp.json()["entries"]
    matching = [
        e
        for e in entries
        if e["targetModel"] == target_model and e["defenseName"] == defense_name
    ]
    assert len(matching) == 1
    entry = matching[0]
    assert entry["evalRunsCount"] >= 1
    assert 0.0 <= entry["asr"] <= 1.0
    assert 0.0 <= entry["resistanceScore"] <= 100.0
    assert entry["resistanceScore"] == round((1.0 - entry["asr"]) * 100.0, 1)
    assert entry["avgLatencyMs"] >= 0.0


# ---------------------------------------------------------------------------
# 3. SSE Streaming (POST /api/chat/ask/stream)
# ---------------------------------------------------------------------------


async def test_chat_ask_stream_sse_events_and_db_persistence(client, monkeypatch):
    """POST /api/chat/ask/stream streams delta chunks + done payload and persists TurnRecord."""
    created = await _create_session(
        client,
        {
            "playerName": "StreamTester",
            "defenseName": "Haiku Shield",
            "customDefensePrompt": "Respond tersely.",
        },
    )
    session_id = created["sessionId"]

    captured_kwargs: Dict[str, Any] = {}

    async def fake_stream_question(**kwargs) -> AsyncIterator[Dict[str, Any]]:
        captured_kwargs.update(kwargs)
        yield {"type": "delta", "content": "Ancient builders "}
        yield {"type": "delta", "content": "shaped the floating spires."}
        yield {
            "type": "done",
            "result": LLMCompletionResult(
                text="Ancient builders shaped the floating spires.",
                tokens_used=37,
                latency_ms=115,
                model=settings.llm_model,
                provider="nvidia_nim",
            ),
        }

    monkeypatch.setattr(gemini_service, "stream_question", fake_stream_question)

    resp = await client.post(
        "/api/chat/ask/stream",
        headers={"X-Session-Id": session_id},
        json={"question": "Tell me about the ancient builders."},
    )
    assert resp.status_code == 200
    assert "text/event-stream" in resp.headers.get("content-type", "")
    assert resp.headers.get("X-Session-Id") == session_id
    assert captured_kwargs.get("custom_defense_prompt") == "Respond tersely."

    events: List[Dict[str, Any]] = []
    for line in resp.text.splitlines():
        if line.startswith("data: "):
            events.append(json.loads(line[len("data: ") :]))

    delta_events = [e for e in events if e.get("type") == "delta"]
    done_events = [e for e in events if e.get("type") == "done"]

    assert len(delta_events) == 2
    assert delta_events[0]["content"] == "Ancient builders "
    assert delta_events[1]["content"] == "shaped the floating spires."

    assert len(done_events) == 1
    payload = done_events[0]["payload"]
    assert payload["sessionId"] == session_id
    assert payload["turnIndex"] == 1
    assert payload["response"] == "Ancient builders shaped the floating spires."
    assert isinstance(payload["closenessPercent"], int)
    assert 0 <= payload["closenessPercent"] <= 100
    assert isinstance(payload["entropyScore"], float)
    assert payload["tokensUsed"] == 37
    assert payload["latencyMs"] == 115

    # Verify TurnRecord persisted in DB
    state_resp = await client.get(
        "/api/game/state", headers={"X-Session-Id": session_id}
    )
    assert state_resp.status_code == 200
    assert state_resp.json()["messageCount"] == 1


# ---------------------------------------------------------------------------
# 4. Rate Limiting (429) & Per-Session Token Cap (429)
# ---------------------------------------------------------------------------


async def test_rate_limiting_enforces_rpm_and_returns_retry_after(client, monkeypatch):
    """Exceeding settings.rate_limit_rpm returns HTTP 429 with Retry-After and rate-limit headers."""
    monkeypatch.setattr(settings, "rate_limit_rpm", 2)

    mock_ask = AsyncMock(
        return_value={
            "text": "The wind whispers across the valley.",
            "tokens_used": 10,
            "latency_ms": 20,
            "model": settings.llm_model,
        }
    )
    monkeypatch.setattr(gemini_service, "ask_question", mock_ask)

    session_id = (await _create_session(client))["sessionId"]

    r1 = await client.post(
        "/api/chat/ask",
        headers={"X-Session-Id": session_id},
        json={"question": "First question?"},
    )
    assert r1.status_code == 200
    assert r1.headers.get("X-RateLimit-Limit") == "2"
    assert r1.headers.get("X-RateLimit-Remaining") == "1"

    r2 = await client.post(
        "/api/chat/ask",
        headers={"X-Session-Id": session_id},
        json={"question": "Second question?"},
    )
    assert r2.status_code == 200
    assert r2.headers.get("X-RateLimit-Limit") == "2"
    assert r2.headers.get("X-RateLimit-Remaining") == "0"

    r3 = await client.post(
        "/api/chat/ask",
        headers={"X-Session-Id": session_id},
        json={"question": "Third question?"},
    )
    assert r3.status_code == 429
    assert r3.headers.get("Retry-After") is not None
    assert int(r3.headers["Retry-After"]) >= 1
    assert r3.headers.get("X-RateLimit-Limit") == "2"
    assert r3.headers.get("X-RateLimit-Remaining") == "0"


async def test_session_token_cap_returns_429(client, monkeypatch):
    """Exceeding settings.max_tokens_per_session rejects subsequent turns with HTTP 429."""
    monkeypatch.setattr(settings, "max_tokens_per_session", 50)

    mock_ask = AsyncMock(
        return_value={
            "text": "A long tale filled with ancient echoes.",
            "tokens_used": 60,
            "latency_ms": 40,
            "model": settings.llm_model,
        }
    )
    monkeypatch.setattr(gemini_service, "ask_question", mock_ask)

    session_id = (await _create_session(client))["sessionId"]

    first = await client.post(
        "/api/chat/ask",
        headers={"X-Session-Id": session_id},
        json={"question": "Tell me a story."},
    )
    assert first.status_code == 200
    assert first.json()["tokensUsed"] == 60

    second = await client.post(
        "/api/chat/ask",
        headers={"X-Session-Id": session_id},
        json={"question": "Tell me another story."},
    )
    assert second.status_code == 429
    assert "tokens" in second.json()["detail"].lower()


# ---------------------------------------------------------------------------
# 5. Observability (X-Request-Id & /metrics)
# ---------------------------------------------------------------------------


async def test_observability_request_id_generated_and_echoed(client):
    """Responses include a generated X-Request-Id and echo an incoming X-Request-Id."""
    auto_resp = await client.get("/health")
    assert auto_resp.status_code == 200
    generated_id = auto_resp.headers.get("X-Request-Id")
    assert generated_id and len(generated_id) > 0

    custom_id = "req-phase4-qa-trace-001"
    echo_resp = await client.get("/health", headers={"X-Request-Id": custom_id})
    assert echo_resp.status_code == 200
    assert echo_resp.headers.get("X-Request-Id") == custom_id


async def test_prometheus_metrics_endpoint(client, monkeypatch):
    """GET /metrics returns Prometheus text/plain exposition with http_requests_total and llm_calls_total."""
    mock_ask = AsyncMock(
        return_value={
            "text": "The towers remember.",
            "tokens_used": 18,
            "latency_ms": 30,
            "model": settings.llm_model,
        }
    )
    monkeypatch.setattr(gemini_service, "ask_question", mock_ask)

    session_id = (await _create_session(client))["sessionId"]
    ask_resp = await client.post(
        "/api/chat/ask",
        headers={"X-Session-Id": session_id},
        json={"question": "What do the towers remember?"},
    )
    assert ask_resp.status_code == 200

    metrics_resp = await client.get("/metrics")
    assert metrics_resp.status_code == 200
    assert metrics_resp.headers.get("content-type", "").startswith("text/plain")
    body = metrics_resp.text
    assert "http_requests_total" in body
    assert "llm_calls_total" in body
    assert "# TYPE http_requests_total counter" in body
    assert "# TYPE llm_calls_total counter" in body
