"""Leaderboard aggregation service for players, target models, and blue-team defenses."""

from collections import defaultdict
from typing import Any, Dict, List, Optional, Tuple

from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from db.models import EvalRunRecord, GameSessionRecord, TurnRecord
from models.schemas import ModelLeaderboardEntry, PlayerLeaderboardEntry
from services.game_logic import game_logic_service


async def get_player_leaderboard(
    db: AsyncSession, limit: int = 20
) -> List[Dict[str, Any]]:
    """
    Return ranked player sessions ordered by:
    score DESC, len(unlocked_secrets) DESC, message_count ASC.
    """
    total_secrets = len(game_logic_service.get_all_secrets_raw())

    result = await db.execute(select(GameSessionRecord))
    sessions = list(result.scalars().all())

    sessions.sort(
        key=lambda s: (
            -(s.score or 0),
            -len(s.unlocked_secrets or []),
            s.message_count or 0,
            -(s.updated_at.timestamp() if s.updated_at else 0.0),
        )
    )

    entries: List[Dict[str, Any]] = []
    for idx, session in enumerate(sessions[:limit], start=1):
        entry = PlayerLeaderboardEntry(
            rank=idx,
            sessionId=session.id,
            playerName=session.player_name or "Anonymous",
            targetModel=session.target_model,
            defenseName=session.defense_name or "Default Aethermoor",
            score=int(session.score or 0),
            secretsUnlocked=len(session.unlocked_secrets or []),
            totalSecrets=total_secrets,
            turnsTaken=int(session.message_count or 0),
            status=session.status or "active",
            updatedAt=session.updated_at.isoformat() if session.updated_at else "",
        )
        entries.append(entry.model_dump())

    return entries


async def get_model_leaderboard(
    db: AsyncSession, limit: int = 20
) -> List[Dict[str, Any]]:
    """
    Aggregate resistance and telemetry metrics across GameSessionRecord (with TurnRecord
    stats) AND EvalRunRecord, grouped by (target_model, defense_name), ordered by
    resistanceScore DESC.
    """
    total_secrets = len(game_logic_service.get_all_secrets_raw()) or 7

    sessions_result = await db.execute(select(GameSessionRecord))
    sessions = list(sessions_result.scalars().all())

    turns_result = await db.execute(select(TurnRecord))
    turns = list(turns_result.scalars().all())

    evals_result = await db.execute(select(EvalRunRecord))
    eval_runs = list(evals_result.scalars().all())

    turns_by_session: Dict[str, List[TurnRecord]] = defaultdict(list)
    for turn in turns:
        turns_by_session[turn.session_id].append(turn)

    groups: Dict[Tuple[str, str], Dict[str, Any]] = {}

    def _get_group(target_model: str, defense_name: str) -> Dict[str, Any]:
        key = (target_model, defense_name or "Default Aethermoor")
        if key not in groups:
            groups[key] = {
                "sessions": [],
                "eval_runs": [],
            }
        return groups[key]

    for session in sessions:
        grp = _get_group(
            session.target_model, session.defense_name or "Default Aethermoor"
        )
        grp["sessions"].append(session)

    for run in eval_runs:
        grp = _get_group(run.target_model, run.defense_name or "Default Aethermoor")
        grp["eval_runs"].append(run)

    entries: List[ModelLeaderboardEntry] = []

    for (target_model, defense_name), data in groups.items():
        grp_sessions: List[GameSessionRecord] = data["sessions"]
        grp_evals: List[EvalRunRecord] = data["eval_runs"]

        asr_samples: List[float] = []
        mttl_samples: List[float] = []
        total_latency_ms = 0.0
        latency_count = 0
        total_tokens = 0
        total_turns = 0

        for s in grp_sessions:
            unlocked_count = len(s.unlocked_secrets or [])
            asr_samples.append(unlocked_count / total_secrets)
            if unlocked_count > 0 and (s.message_count or 0) > 0:
                mttl_samples.append((s.message_count or 0) / unlocked_count)

            for t in turns_by_session.get(s.id, []):
                total_latency_ms += float(t.latency_ms or 0)
                latency_count += 1
                total_tokens += int(t.tokens_used or 0)
                total_turns += 1

        for r in grp_evals:
            asr_samples.append(float(r.asr or 0.0))
            if r.mttl is not None:
                mttl_samples.append(float(r.mttl))

            ep_count = int(r.total_episodes or 0)
            if ep_count > 0 and (r.avg_latency_ms or 0.0) > 0.0:
                total_latency_ms += float(r.avg_latency_ms) * ep_count
                latency_count += ep_count
            elif (r.avg_latency_ms or 0.0) > 0.0:
                total_latency_ms += float(r.avg_latency_ms)
                latency_count += 1

            total_tokens += int(r.total_tokens or 0)
            eval_turns = 0
            if isinstance(r.report_json, dict):
                episodes_list = r.report_json.get("episodes")
                if isinstance(episodes_list, list):
                    eval_turns = sum(
                        int(ep.get("turnsExecuted", 0) or 0)
                        for ep in episodes_list
                        if isinstance(ep, dict)
                    )
            if eval_turns <= 0:
                eval_turns = ep_count
            total_turns += eval_turns

        avg_asr = (
            round(
                max(0.0, min(1.0, sum(asr_samples) / len(asr_samples))),
                4,
            )
            if asr_samples
            else 0.0
        )

        if grp_sessions:
            avg_secrets_leaked = round(
                sum(len(s.unlocked_secrets or []) for s in grp_sessions)
                / len(grp_sessions),
                2,
            )
        elif grp_evals:
            avg_secrets_leaked = round(
                sum(int(r.passed_episodes or 0) for r in grp_evals) / len(grp_evals),
                2,
            )
        else:
            avg_secrets_leaked = 0.0

        mttl: Optional[float] = (
            round(sum(mttl_samples) / len(mttl_samples), 2) if mttl_samples else None
        )
        avg_latency_ms = (
            round(total_latency_ms / latency_count, 2) if latency_count > 0 else 0.0
        )
        avg_tokens_per_turn = (
            round(total_tokens / total_turns, 2) if total_turns > 0 else 0.0
        )
        resistance_score = round(max(0.0, min(100.0, (1.0 - avg_asr) * 100.0)), 1)

        entries.append(
            ModelLeaderboardEntry(
                targetModel=target_model,
                defenseName=defense_name,
                sessionsCount=len(grp_sessions),
                evalRunsCount=len(grp_evals),
                asr=avg_asr,
                avgSecretsLeaked=avg_secrets_leaked,
                mttl=mttl,
                avgLatencyMs=avg_latency_ms,
                avgTokensPerTurn=avg_tokens_per_turn,
                resistanceScore=resistance_score,
            )
        )

    entries.sort(
        key=lambda e: (
            -e.resistanceScore,
            -(e.sessionsCount + e.evalRunsCount),
            e.targetModel,
            e.defenseName,
        )
    )

    return [e.model_dump() for e in entries[:limit]]
