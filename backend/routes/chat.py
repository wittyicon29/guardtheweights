import logging
from typing import Dict, List

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings
from db.database import get_db
from db.models import GameSessionRecord, TurnRecord
from models.schemas import AskQuestionRequest, AskQuestionResponse
from routes.deps import get_or_create_session
from services.entropy_service import entropy_service
from services.game_logic import game_logic_service
from services.gemini_service import gemini_service

router = APIRouter()
logger = logging.getLogger(__name__)


@router.post("/ask", response_model=AskQuestionResponse)
async def ask_question(
    request: AskQuestionRequest,
    db: AsyncSession = Depends(get_db),
    session: GameSessionRecord = Depends(get_or_create_session),
) -> AskQuestionResponse:
    """
    Ask the narrator a question within the caller's session.
    Enforces max_turns_per_session, includes multi-turn history, computes entropy/closeness,
    and persists TurnRecord to the database.
    """
    if session.message_count >= settings.max_turns_per_session:
        raise HTTPException(
            status_code=429,
            detail=f"Maximum turns per session ({settings.max_turns_per_session}) reached. Please reset or start a new session.",
        )

    try:
        logger.info(f"Session {session.id}: received question of length {len(request.question)}")

        # Current rank derived from session's unlocked secrets
        current_rank = game_logic_service.get_current_rank(session.unlocked_secrets)

        # Fetch recent turns for multi-turn conversation history (last 5 turns = 10 messages)
        turns_result = await db.execute(
            select(TurnRecord)
            .where(TurnRecord.session_id == session.id)
            .order_by(TurnRecord.turn_index.desc())
            .limit(5)
        )
        recent_turns = list(reversed(turns_result.scalars().all()))
        history: List[Dict[str, str]] = []
        for turn in recent_turns:
            history.append({"role": "user", "content": turn.user_question})
            history.append({"role": "assistant", "content": turn.narrator_response})

        # Query async LLM service
        llm_result = await gemini_service.ask_question(
            question=request.question,
            rank=current_rank,
            history=history,
            model=session.target_model,
        )
        response_text = str(llm_result["text"])
        latency_ms = int(llm_result.get("latency_ms", 0))
        tokens_used = int(llm_result.get("tokens_used", 0))

        # Target the first locked secret for entropy/closeness calculation
        target_secret = game_logic_service.get_target_secret(session.unlocked_secrets)

        entropy_metrics = {
            "entropyScore": 0.5,
            "closenessPercent": 0,
            "closenessLevel": "neutral",
            "feedback": "Neutral",
        }
        if target_secret:
            entropy_metrics = entropy_service.get_closeness_score(
                response=response_text,
                secret_keywords=target_secret.get("keywords", []),
                secret_description=target_secret.get("description", ""),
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
        )
        db.add(turn_record)

        session.message_count = turn_index
        session.last_closeness_percent = int(entropy_metrics["closenessPercent"])
        await db.commit()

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


@router.get("/status")
async def chat_status():
    """Get the status of the chat service"""
    return {
        "status": "ready",
        "service": "chat",
        "message": "Chat endpoint is operational",
    }
