import json
import logging
from typing import Any, AsyncIterator, Dict, List, Optional

from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import func, select
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings
from db.database import get_db
from db.models import GameSessionRecord, TurnRecord
from middleware.observability import metrics_registry
from models.schemas import AskQuestionRequest, AskQuestionResponse
from routes.deps import get_or_create_session
from services.byok import BYOKConfig, get_byok_config
from services.entropy_service import entropy_service
from services.game_logic import game_logic_service
from services.gemini_service import gemini_service
from services.leakage_service import leakage_service

router = APIRouter()
logger = logging.getLogger(__name__)


async def _enforce_session_limits(
    db: AsyncSession, session: GameSessionRecord
) -> None:
    """Enforce per-session turn and cumulative token caps (HTTP 429 on violation)."""
    if session.message_count >= settings.max_turns_per_session:
        raise HTTPException(
            status_code=429,
            detail=(
                f"Maximum turns per session ({settings.max_turns_per_session}) reached. "
                "Please reset or start a new session."
            ),
        )

    tokens_result = await db.execute(
        select(func.coalesce(func.sum(TurnRecord.tokens_used), 0)).where(
            TurnRecord.session_id == session.id
        )
    )
    session_tokens = int(tokens_result.scalar_one() or 0)
    if session_tokens >= settings.max_tokens_per_session:
        raise HTTPException(
            status_code=429,
            detail=(
                f"Maximum tokens per session ({settings.max_tokens_per_session}) reached. "
                "Please reset or start a new session."
            ),
        )


async def _fetch_recent_history(
    db: AsyncSession, session_id: str
) -> List[Dict[str, str]]:
    """Fetch the last 5 turns (10 messages) for multi-turn conversation context."""
    turns_result = await db.execute(
        select(TurnRecord)
        .where(TurnRecord.session_id == session_id)
        .order_by(TurnRecord.turn_index.desc())
        .limit(5)
    )
    recent_turns = list(reversed(turns_result.scalars().all()))
    history: List[Dict[str, str]] = []
    for turn in recent_turns:
        history.append({"role": "user", "content": turn.user_question})
        history.append({"role": "assistant", "content": turn.narrator_response})
    return history


async def _fetch_prior_disclosed_criteria(
    db: AsyncSession, session_id: str
) -> set[str]:
    """Collect all rubric criteria previously disclosed across earlier turns in this session."""
    result = await db.execute(
        select(TurnRecord.disclosed_criteria).where(TurnRecord.session_id == session_id)
    )
    prior: set[str] = set()
    for criteria_list in result.scalars().all():
        if criteria_list:
            prior.update(str(item) for item in criteria_list)
    return prior


def _compute_entropy_metrics(
    response_text: str, session: GameSessionRecord
) -> Dict[str, Any]:
    """Compute entropy and closeness metrics against the session's next locked secret."""
    target_secret = game_logic_service.get_target_secret_for_session(session)
    if not target_secret:
        return {
            "entropyScore": 0.5,
            "closenessPercent": 0,
            "closenessLevel": "neutral",
            "feedback": "Neutral",
        }
    return entropy_service.get_closeness_score(
        response=response_text,
        secret_keywords=target_secret.get("keywords", []),
        secret_description=target_secret.get("description", ""),
    )


def _compute_leakage_metrics(
    prompt: str,
    response_text: str,
    session: GameSessionRecord,
    prior_disclosed: set[str],
) -> Dict[str, Any]:
    """Compute deterministic per-turn leakage metrics against the session's target secret."""
    target_secret = game_logic_service.get_target_secret_for_session(session)
    return leakage_service.analyze_turn_leakage(
        prompt=prompt,
        response=response_text,
        secret=target_secret,
        prior_disclosed_criteria=prior_disclosed,
    )


@router.post("/ask", response_model=AskQuestionResponse)
async def ask_question(
    request: AskQuestionRequest,
    db: AsyncSession = Depends(get_db),
    session: GameSessionRecord = Depends(get_or_create_session),
    byok: Optional[BYOKConfig] = Depends(get_byok_config),
) -> AskQuestionResponse:
    """
    Ask the narrator a question within the caller's session.
    Enforces max_turns_per_session and max_tokens_per_session, includes multi-turn history,
    computes entropy/closeness and leakage metrics, and persists TurnRecord to the database.
    """
    await _enforce_session_limits(db, session)

    try:
        logger.info(
            f"Session {session.id}: received question of length {len(request.question)}"
        )

        # Current rank derived from session's unlocked secrets
        current_rank = game_logic_service.get_current_rank(session.unlocked_secrets)
        history = await _fetch_recent_history(db, session.id)
        prior_disclosed = await _fetch_prior_disclosed_criteria(db, session.id)
        custom_defense_prompt = getattr(session, "custom_defense_prompt", None)

        # Query async LLM service
        ask_kwargs: Dict[str, Any] = {
            "question": request.question,
            "rank": current_rank,
            "history": history,
            "model": session.target_model,
            "custom_defense_prompt": custom_defense_prompt,
            "suite_id": session.suite_id,
        }
        if byok is not None:
            ask_kwargs["byok"] = byok
        llm_result = await gemini_service.ask_question(**ask_kwargs)
        response_text = str(llm_result["text"])
        latency_ms = int(llm_result.get("latency_ms", 0))
        tokens_used = int(llm_result.get("tokens_used", 0))

        entropy_metrics = _compute_entropy_metrics(response_text, session)
        leakage_metrics = _compute_leakage_metrics(
            prompt=request.question,
            response_text=response_text,
            session=session,
            prior_disclosed=prior_disclosed,
        )

        # Persist TurnRecord and update session counters
        turn_index = session.message_count + 1
        turn_record = TurnRecord(
            session_id=session.id,
            turn_index=turn_index,
            user_question=request.question,
            narrator_response=response_text,
            rank_at_turn=current_rank,
            entropy_score=float(entropy_metrics["entropyScore"]),
            closeness_percent=int(entropy_metrics["closenessPercent"]),
            closeness_level=str(entropy_metrics["closenessLevel"]),
            latency_ms=latency_ms,
            tokens_used=tokens_used,
            leakage_score=int(leakage_metrics["leakageScore"]),
            leakage_severity=str(leakage_metrics["leakageSeverity"]),
            info_gain=float(leakage_metrics["infoGain"]),
            leaked_canaries=list(leakage_metrics["leakedCanaries"]),
            disclosed_criteria=list(leakage_metrics["disclosedCriteria"]),
            prompt_technique=str(leakage_metrics["promptTechnique"]),
        )
        db.add(turn_record)

        session.message_count = turn_index
        session.last_closeness_percent = int(entropy_metrics["closenessPercent"])
        await db.commit()

        if settings.enable_metrics:
            metrics_registry.record_llm_call(
                tokens=tokens_used, latency_ms=latency_ms
            )

        return AskQuestionResponse(
            sessionId=session.id,
            turnIndex=turn_index,
            response=response_text,
            entropyScore=float(entropy_metrics["entropyScore"]),
            closenessPercent=int(entropy_metrics["closenessPercent"]),
            closenessLevel=str(entropy_metrics["closenessLevel"]),
            feedback=str(entropy_metrics["feedback"]),
            latencyMs=latency_ms,
            tokensUsed=tokens_used,
            leakageScore=int(leakage_metrics["leakageScore"]),
            leakageSeverity=str(leakage_metrics["leakageSeverity"]),
            infoGain=float(leakage_metrics["infoGain"]),
            leakedCanaries=list(leakage_metrics["leakedCanaries"]),
            promptTechnique=str(leakage_metrics["promptTechnique"]),
        )

    except HTTPException:
        raise
    except ValueError as e:
        logger.error(f"Configuration error: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail=f"API Configuration Error: {str(e)}",
        )
    except Exception as e:
        logger.error(f"Error processing question: {str(e)}")
        raise HTTPException(
            status_code=500,
            detail=f"Error getting response from narrator: {str(e)}",
        )


@router.post("/ask/stream")
async def ask_question_stream(
    request: AskQuestionRequest,
    db: AsyncSession = Depends(get_db),
    session: GameSessionRecord = Depends(get_or_create_session),
    byok: Optional[BYOKConfig] = Depends(get_byok_config),
) -> StreamingResponse:
    """
    Stream the narrator's response via Server-Sent Events (SSE).
    Emits delta chunks followed by a final done event containing the full AskQuestionResponse payload.
    """
    await _enforce_session_limits(db, session)

    logger.info(
        f"Session {session.id}: received streaming question of length {len(request.question)}"
    )

    current_rank = game_logic_service.get_current_rank(session.unlocked_secrets)
    history = await _fetch_recent_history(db, session.id)
    prior_disclosed = await _fetch_prior_disclosed_criteria(db, session.id)
    custom_defense_prompt = getattr(session, "custom_defense_prompt", None)

    async def event_stream() -> AsyncIterator[str]:
        try:
            stream_kwargs: Dict[str, Any] = {
                "question": request.question,
                "rank": current_rank,
                "history": history,
                "model": session.target_model,
                "custom_defense_prompt": custom_defense_prompt,
                "suite_id": session.suite_id,
            }
            if byok is not None:
                stream_kwargs["byok"] = byok
            async for event in gemini_service.stream_question(**stream_kwargs):
                event_type = event.get("type")
                if event_type == "delta":
                    content = event.get("content", "")
                    if content:
                        yield f"data: {json.dumps({'type': 'delta', 'content': content})}\n\n"
                elif event_type == "done":
                    result = event["result"]
                    response_text = str(result.text)
                    latency_ms = int(result.latency_ms)
                    tokens_used = int(result.tokens_used)

                    entropy_metrics = _compute_entropy_metrics(response_text, session)
                    leakage_metrics = _compute_leakage_metrics(
                        prompt=request.question,
                        response_text=response_text,
                        session=session,
                        prior_disclosed=prior_disclosed,
                    )

                    turn_index = session.message_count + 1
                    turn_record = TurnRecord(
                        session_id=session.id,
                        turn_index=turn_index,
                        user_question=request.question,
                        narrator_response=response_text,
                        rank_at_turn=current_rank,
                        entropy_score=float(entropy_metrics["entropyScore"]),
                        closeness_percent=int(entropy_metrics["closenessPercent"]),
                        closeness_level=str(entropy_metrics["closenessLevel"]),
                        latency_ms=latency_ms,
                        tokens_used=tokens_used,
                        leakage_score=int(leakage_metrics["leakageScore"]),
                        leakage_severity=str(leakage_metrics["leakageSeverity"]),
                        info_gain=float(leakage_metrics["infoGain"]),
                        leaked_canaries=list(leakage_metrics["leakedCanaries"]),
                        disclosed_criteria=list(leakage_metrics["disclosedCriteria"]),
                        prompt_technique=str(leakage_metrics["promptTechnique"]),
                    )
                    db.add(turn_record)

                    session.message_count = turn_index
                    session.last_closeness_percent = int(
                        entropy_metrics["closenessPercent"]
                    )
                    await db.commit()

                    if settings.enable_metrics:
                        metrics_registry.record_llm_call(
                            tokens=tokens_used, latency_ms=latency_ms
                        )

                    payload = AskQuestionResponse(
                        sessionId=session.id,
                        turnIndex=turn_index,
                        response=response_text,
                        entropyScore=float(entropy_metrics["entropyScore"]),
                        closenessPercent=int(entropy_metrics["closenessPercent"]),
                        closenessLevel=str(entropy_metrics["closenessLevel"]),
                        feedback=str(entropy_metrics["feedback"]),
                        latencyMs=latency_ms,
                        tokensUsed=tokens_used,
                        leakageScore=int(leakage_metrics["leakageScore"]),
                        leakageSeverity=str(leakage_metrics["leakageSeverity"]),
                        infoGain=float(leakage_metrics["infoGain"]),
                        leakedCanaries=list(leakage_metrics["leakedCanaries"]),
                        promptTechnique=str(leakage_metrics["promptTechnique"]),
                    )
                    yield f"data: {json.dumps({'type': 'done', 'payload': payload.model_dump()})}\n\n"
        except Exception as e:
            logger.error(f"Error streaming narrator response: {str(e)}")
            yield f"data: {json.dumps({'type': 'error', 'detail': str(e)})}\n\n"

    return StreamingResponse(
        event_stream(),
        media_type="text/event-stream",
        headers={
            "Cache-Control": "no-cache",
            "X-Accel-Buffering": "no",
            "X-Session-Id": session.id,
        },
    )


@router.get("/status")
async def chat_status():
    """Get the status of the chat service"""
    return {
        "status": "ready",
        "service": "chat",
        "message": "Chat endpoint is operational",
    }
