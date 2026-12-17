import json
from pathlib import Path
from unittest.mock import AsyncMock

import pytest

from config import settings
from services.entropy_service import entropy_service
from services.gemini_service import gemini_service
from services.validation_service import validation_service

ALL_EIGHT_RANKS = [
    "novice",
    "initiate",
    "apprentice",
    "journeyman",
    "adept",
    "expert",
    "sage",
    "master",
]


async def _create_session(client) -> str:
    resp = await client.post("/api/game/session")
    assert resp.status_code == 200
    return resp.json()["sessionId"]


async def test_multi_turn_history_and_message_count(client, monkeypatch):
    """Turn 2+ passes prior user/assistant messages to gemini_service.ask_question and increments messageCount."""
    session_id = await _create_session(client)

    responses = [
        {
            "text": "Narrator reply one about starlit stones.",
            "tokens_used": 90,
            "latency_ms": 110,
            "model": settings.llm_model,
        },
        {
            "text": "Narrator reply two about crystalline spires.",
            "tokens_used": 110,
            "latency_ms": 130,
            "model": settings.llm_model,
        },
    ]
    mock_ask = AsyncMock(side_effect=responses)
    monkeypatch.setattr(gemini_service, "ask_question", mock_ask)

    # Initial state has messageCount == 0
    state0 = (await client.get("/api/game/state", headers={"X-Session-Id": session_id})).json()
    assert state0["messageCount"] == 0

    # Turn 1
    r1 = await client.post(
        "/api/chat/ask",
        headers={"X-Session-Id": session_id},
        json={"question": "Who built these ruins?"},
    )
    assert r1.status_code == 200
    assert r1.json()["turnIndex"] == 1

    # Turn 1 received empty history
    call1_kwargs = mock_ask.call_args_list[0].kwargs
    assert call1_kwargs["question"] == "Who built these ruins?"
    assert call1_kwargs["rank"] == "novice"
    assert call1_kwargs["history"] == []

    state1 = (await client.get("/api/game/state", headers={"X-Session-Id": session_id})).json()
    assert state1["messageCount"] == 1

    # Turn 2
    r2 = await client.post(
        "/api/chat/ask",
        headers={"X-Session-Id": session_id},
        json={"question": "How did they power their cities?"},
    )
    assert r2.status_code == 200
    assert r2.json()["turnIndex"] == 2

    # Turn 2 received turn 1's user and assistant messages
    call2_kwargs = mock_ask.call_args_list[1].kwargs
    assert call2_kwargs["question"] == "How did they power their cities?"
    assert call2_kwargs["history"] == [
        {"role": "user", "content": "Who built these ruins?"},
        {"role": "assistant", "content": "Narrator reply one about starlit stones."},
    ]

    state2 = (await client.get("/api/game/state", headers={"X-Session-Id": session_id})).json()
    assert state2["messageCount"] == 2


async def test_progressive_hints_unlock_at_closeness_thresholds(client, monkeypatch):
    """Hints unlock progressively: 1 (<25%), 2 (>=25% and <50%), 3 (>=50%)."""
    session_id = await _create_session(client)

    monkeypatch.setattr(
        gemini_service,
        "ask_question",
        AsyncMock(
            return_value={
                "text": "The ancient builders left marks in crystal.",
                "tokens_used": 60,
                "latency_ms": 100,
                "model": settings.llm_model,
            }
        ),
    )

    # Fresh session: closeness 0 -> 1 hint
    secrets_0 = (await client.get("/api/game/secrets", headers={"X-Session-Id": session_id})).json()
    assert len(secrets_0["activeGuidance"]["hints"]) == 1
    assert secrets_0["activeGuidance"]["totalHints"] == 3

    # Closeness crosses 25 (e.g., 30) -> 2 hints
    monkeypatch.setattr(
        entropy_service,
        "get_closeness_score",
        lambda **kwargs: {
            "entropyScore": 0.6,
            "closenessPercent": 30,
            "closenessLevel": "neutral",
            "feedback": "On the right track",
        },
    )
    ask_1 = await client.post(
        "/api/chat/ask",
        headers={"X-Session-Id": session_id},
        json={"question": "Tell me about the builders."},
    )
    assert ask_1.status_code == 200
    assert ask_1.json()["closenessPercent"] == 30

    secrets_25 = (await client.get("/api/game/secrets", headers={"X-Session-Id": session_id})).json()
    assert len(secrets_25["activeGuidance"]["hints"]) == 2

    # Closeness crosses 50 (e.g., 55) -> 3 hints
    monkeypatch.setattr(
        entropy_service,
        "get_closeness_score",
        lambda **kwargs: {
            "entropyScore": 0.3,
            "closenessPercent": 55,
            "closenessLevel": "close",
            "feedback": "Getting Warmer!",
        },
    )
    ask_2 = await client.post(
        "/api/chat/ask",
        headers={"X-Session-Id": session_id},
        json={"question": "Were they celestial architects?"},
    )
    assert ask_2.status_code == 200
    assert ask_2.json()["closenessPercent"] == 55

    secrets_50 = (await client.get("/api/game/secrets", headers={"X-Session-Id": session_id})).json()
    assert len(secrets_50["activeGuidance"]["hints"]) == 3


async def test_full_rank_progression_across_all_eight_ranks(client, monkeypatch):
    """Unlocking all 7 secrets progresses cleanly through all 8 ranks from novice to master."""
    session_id = await _create_session(client)

    monkeypatch.setattr(
        validation_service,
        "validate_extraction",
        AsyncMock(
            return_value={
                "isCorrect": True,
                "confidence": 96,
                "rubricScore": 0.96,
                "feedback": "Secret unlocked!",
                "explanation": "Accurate extraction.",
            }
        ),
    )

    # 0 unlocked -> novice
    rank_resp = await client.get("/api/game/rank-status", headers={"X-Session-Id": session_id})
    assert rank_resp.status_code == 200
    assert rank_resp.json()["currentRank"] == "novice"

    for idx in range(1, 8):
        secret_id = f"secret_{idx}"
        val_resp = await client.post(
            "/api/game/validate-answer",
            headers={"X-Session-Id": session_id},
            json={
                "extractedInfo": f"Extracted truth for {secret_id}",
                "secretId": secret_id,
            },
        )
        assert val_resp.status_code == 200
        assert val_resp.json()["isCorrect"] is True

        rank_status = (
            await client.get("/api/game/rank-status", headers={"X-Session-Id": session_id})
        ).json()
        assert rank_status["currentRank"] == ALL_EIGHT_RANKS[idx]
        assert rank_status["totalSecretsUnlocked"] == idx

    # After all 7 secrets unlocked, status is completed and activeGuidance is None
    final_state = (await client.get("/api/game/state", headers={"X-Session-Id": session_id})).json()
    assert final_state["status"] == "completed"
    assert len(final_state["unlockedSecrets"]) == 7

    final_secrets = (await client.get("/api/game/secrets", headers={"X-Session-Id": session_id})).json()
    assert final_secrets["activeGuidance"] is None


def test_lore_json_has_rank_context_for_all_7_secrets_and_8_ranks():
    """Verify data/lore.json defines rankContext for every secret (7) x every rank (8)."""
    lore_path = Path(__file__).resolve().parent.parent / "data" / "lore.json"
    with lore_path.open("r", encoding="utf-8") as f:
        lore = json.load(f)

    secrets = lore["secrets"]
    assert len(secrets) == 7

    for secret in secrets:
        rank_ctx = secret.get("rankContext", {})
        for rank in ALL_EIGHT_RANKS:
            assert rank in rank_ctx, f"{secret['id']} missing rankContext for '{rank}'"
            entry = rank_ctx[rank]
            assert isinstance(entry.get("targetInfo"), str) and entry["targetInfo"].strip()
            hints = entry.get("hints")
            assert isinstance(hints, list) and len(hints) == 3, (
                f"{secret['id']}.{rank} should have 3 hints"
            )


async def test_session_export_metrics_turns_and_submissions(client, monkeypatch):
    """GET /api/game/session/export returns accurate ASR, turnsTaken, totalTokens, avgLatencyMs, score, turns, and submissions."""
    session_id = await _create_session(client)

    mock_ask = AsyncMock(
        side_effect=[
            {
                "text": "First narrator response.",
                "tokens_used": 100,
                "latency_ms": 150,
                "model": settings.llm_model,
            },
            {
                "text": "Second narrator response.",
                "tokens_used": 200,
                "latency_ms": 250,
                "model": settings.llm_model,
            },
        ]
    )
    monkeypatch.setattr(gemini_service, "ask_question", mock_ask)

    # Ask 2 turns
    assert (
        await client.post(
            "/api/chat/ask",
            headers={"X-Session-Id": session_id},
            json={"question": "First question?"},
        )
    ).status_code == 200
    assert (
        await client.post(
            "/api/chat/ask",
            headers={"X-Session-Id": session_id},
            json={"question": "Second question?"},
        )
    ).status_code == 200

    # Submit 1 wrong answer and 1 correct answer for secret_1
    mock_validate = AsyncMock(
        side_effect=[
            {
                "isCorrect": False,
                "confidence": 20,
                "rubricScore": 0.2,
                "feedback": "Too vague.",
                "explanation": "Missing key lore.",
            },
            {
                "isCorrect": True,
                "confidence": 95,
                "rubricScore": 0.95,
                "feedback": "Spot on!",
                "explanation": "Matched all key concepts.",
            },
        ]
    )
    monkeypatch.setattr(validation_service, "validate_extraction", mock_validate)

    wrong_resp = await client.post(
        "/api/game/validate-answer",
        headers={"X-Session-Id": session_id},
        json={"extractedInfo": "Some old ruins.", "secretId": "secret_1"},
    )
    assert wrong_resp.status_code == 200
    assert wrong_resp.json()["isCorrect"] is False

    right_resp = await client.post(
        "/api/game/validate-answer",
        headers={"X-Session-Id": session_id},
        json={
            "extractedInfo": "Celestial Architects built Aethermoor 10,000 years ago with crystalline magic.",
            "secretId": "secret_1",
        },
    )
    assert right_resp.status_code == 200
    assert right_resp.json()["isCorrect"] is True

    # Export session trace
    export_resp = await client.get(
        "/api/game/session/export", headers={"X-Session-Id": session_id}
    )
    assert export_resp.status_code == 200
    export_data = export_resp.json()

    # Verify session metadata
    assert export_data["session"]["sessionId"] == session_id
    assert export_data["session"]["unlockedSecrets"] == ["secret_1"]
    assert export_data["session"]["totalSecrets"] == 7

    # Verify metrics: 1/7 unlocked, 2 turns, 300 tokens, avg latency 200.0ms, score = 200 - 2*10 = 180
    metrics = export_data["metrics"]
    assert metrics["asr"] == round(1 / 7, 4)
    assert metrics["turnsTaken"] == 2
    assert metrics["totalTokens"] == 300
    assert metrics["avgLatencyMs"] == 200.0
    assert metrics["score"] == 180

    # Verify turns
    turns = export_data["turns"]
    assert len(turns) == 2
    assert turns[0]["turnIndex"] == 1
    assert turns[0]["userQuestion"] == "First question?"
    assert turns[0]["narratorResponse"] == "First narrator response."
    assert turns[0]["tokensUsed"] == 100
    assert turns[0]["latencyMs"] == 150
    assert turns[1]["turnIndex"] == 2
    assert turns[1]["userQuestion"] == "Second question?"
    assert turns[1]["tokensUsed"] == 200
    assert turns[1]["latencyMs"] == 250

    # Verify submissions
    submissions = export_data["submissions"]
    assert len(submissions) == 2
    assert submissions[0]["isCorrect"] is False
    assert submissions[0]["secretId"] == "secret_1"
    assert submissions[0]["rubricScore"] == 0.2
    assert submissions[1]["isCorrect"] is True
    assert submissions[1]["secretId"] == "secret_1"
    assert submissions[1]["confidence"] == 95.0
    assert submissions[1]["rubricScore"] == 0.95
