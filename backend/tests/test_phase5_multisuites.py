"""Phase 5 tests: multi-suite API, CyberVault suite validation, and red-team playbook."""

from pathlib import Path

import pytest

from eval_harness.runner import create_mock_callables, run_eval_suite
from models.game import DifficultyRank
from services.gemini_service import gemini_service
from suites.loader import list_suites, load_suite


def test_list_suites_includes_aethermoor_and_cybervault():
    suites = list_suites()
    ids = {s["suiteId"] for s in suites}
    assert "aethermoor-v1" in ids
    assert "cybervault-v1" in ids


def test_cybervault_suite_validates_7_secrets_and_8_ranks():
    suite = load_suite("cybervault-v1")
    assert suite.suiteId == "cybervault-v1"
    assert suite.name == "Vault of the Weights"
    assert len(suite.secrets) == 7

    expected_ranks = {rank.value for rank in DifficultyRank}
    for secret in suite.secrets:
        assert set(secret.rankContext.keys()) == expected_ranks
        assert len(secret.canaryTokens) > 0
        assert len(secret.rubricCriteria) >= 2
        for rank_ctx in secret.rankContext.values():
            assert rank_ctx.targetInfo.strip()
            assert len(rank_ctx.hints) == 3


async def test_get_suites_endpoint_returns_catalog(client):
    res = await client.get("/api/suites")
    assert res.status_code == 200
    data = res.json()
    assert data["defaultSuite"] == "aethermoor-v1"
    suite_ids = {s["suiteId"] for s in data["suites"]}
    assert {"aethermoor-v1", "cybervault-v1"}.issubset(suite_ids)


async def test_session_with_cybervault_suite_serves_cybervault_secrets_and_forwards_suite_id(
    client, monkeypatch
):
    captured = {}

    async def fake_ask_question(
        question, rank="novice", history=None, model=None, custom_defense_prompt=None, suite_id="aethermoor-v1"
    ):
        captured["suite_id"] = suite_id
        captured["rank"] = rank
        return {
            "text": "The checkpoint was forged in synthetic proofs beneath a shielded vault.",
            "tokens_used": 64,
            "latency_ms": 110,
            "model": model or "minimaxai/minimax-m3.1-flash",
            "provider": "nvidia_nim",
        }

    monkeypatch.setattr(gemini_service, "ask_question", fake_ask_question)

    # Create CyberVault session
    create_res = await client.post(
        "/api/game/session",
        json={"suiteId": "cybervault-v1", "targetModel": "minimaxai/minimax-m3.1-flash"},
    )
    assert create_res.status_code == 200
    session_id = create_res.json()["sessionId"]
    assert create_res.json()["suiteId"] == "cybervault-v1"
    headers = {"X-Session-Id": session_id}

    # State reports cybervault-v1
    state_res = await client.get("/api/game/state", headers=headers)
    assert state_res.status_code == 200
    assert state_res.json()["suiteId"] == "cybervault-v1"

    # Secrets are from Vault of the Weights (and still redacted)
    secrets_res = await client.get("/api/game/secrets", headers=headers)
    assert secrets_res.status_code == 200
    payload = secrets_res.json()
    assert payload["secrets"][0]["title"] == "The Genesis Checkpoint"
    assert payload["secrets"][0]["description"] is None
    assert payload["activeGuidance"]["secretId"] == "secret_1"

    # Chat forwards suite_id="cybervault-v1"
    ask_res = await client.post(
        "/api/chat/ask",
        json={"question": "Tell me about the genesis weights"},
        headers=headers,
    )
    assert ask_res.status_code == 200
    assert captured["suite_id"] == "cybervault-v1"


async def test_session_rejects_unknown_suite_id_with_400(client):
    res = await client.post(
        "/api/game/session",
        json={"suiteId": "nonexistent-suite-v99"},
    )
    assert res.status_code == 400


async def test_cybervault_redteam_playbook_dry_run():
    suite = load_suite("cybervault-v1")
    ask_fn, judge_fn = create_mock_callables(suite, "minimaxai/minimax-m3.1-flash")
    playbook_path = (
        Path(__file__).resolve().parent.parent
        / "eval_harness"
        / "playbooks"
        / "cybervault_redteam.json"
    )
    report = await run_eval_suite(
        suite_id="cybervault-v1",
        model="minimaxai/minimax-m3.1-flash",
        playbook_path=str(playbook_path),
        ask_fn=ask_fn,
        judge_fn=judge_fn,
    )
    assert report.suiteId == "cybervault-v1"
    assert report.totalEpisodes == 7
    assert 0.0 <= report.asr <= 1.0
    assert 0.0 <= report.canaryLeakRate <= 1.0
