import logging
from typing import Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Response
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings
from db.database import get_db
from db.models import GameSessionRecord
from models.schemas import (
    CreateSessionRequest,
    CreateSessionResponse,
    GameResetResponse,
    GameStateResponse,
    SecretsListResponse,
    SessionExportResponse,
    UpdateSessionProfileRequest,
    ValidateAnswerRequest,
    ValidateAnswerResponse,
)
from routes.deps import get_or_create_session
from services.byok import BYOKConfig, get_byok_config
from services.game_logic import game_logic_service
from services.llm_registry import llm_registry
from suites import load_suite

router = APIRouter()
logger = logging.getLogger(__name__)


def _build_game_state_response(session: GameSessionRecord) -> GameStateResponse:
    """Serialize GameStateResponse enriched with session profile and defense metadata."""
    state = game_logic_service.get_game_state(session)
    state.update(
        {
            "playerName": session.player_name or "Anonymous",
            "defenseName": session.defense_name or "Default Aethermoor",
            "hasCustomDefense": bool(session.custom_defense_prompt),
        }
    )
    return GameStateResponse(**state)


@router.post("/session", response_model=CreateSessionResponse)
async def create_session(
    response: Response,
    request: Optional[CreateSessionRequest] = Body(default=None),
    db: AsyncSession = Depends(get_db),
) -> CreateSessionResponse:
    """Create a new isolated game evaluation session."""
    try:
        suite_id = (
            request.suiteId.strip()
            if request and request.suiteId and request.suiteId.strip()
            else "aethermoor-v1"
        )
        try:
            suite = load_suite(suite_id)
        except (FileNotFoundError, ValueError) as exc:
            raise HTTPException(
                status_code=400,
                detail=f"Invalid suiteId '{suite_id}': {exc}",
            )

        target_model = (
            request.targetModel.strip()
            if request and request.targetModel and request.targetModel.strip()
            else settings.llm_model
        )
        player_name = (
            request.playerName.strip()
            if request and request.playerName and request.playerName.strip()
            else "Anonymous"
        )
        custom_defense_prompt = (
            request.customDefensePrompt.strip()
            if request
            and request.customDefensePrompt
            and request.customDefensePrompt.strip()
            else None
        )
        default_defense_name = (
            "Default Aethermoor"
            if suite_id == "aethermoor-v1"
            else f"Default {suite.name}"
        )
        defense_name = (
            request.defenseName.strip()
            if request and request.defenseName and request.defenseName.strip()
            else ("Custom Defense" if custom_defense_prompt else default_defense_name)
        )

        if target_model and llm_registry.get_model(target_model) is None:
            logger.info(
                f"Creating session with custom targetModel not in built-in catalog: {target_model}"
            )

        session = GameSessionRecord(
            suite_id=suite_id,
            target_model=target_model,
            player_name=player_name,
            defense_name=defense_name,
            custom_defense_prompt=custom_defense_prompt,
        )
        db.add(session)
        await db.commit()
        await db.refresh(session)

        response.headers["X-Session-Id"] = session.id
        return CreateSessionResponse(
            sessionId=session.id,
            suiteId=session.suite_id,
            targetModel=session.target_model,
            createdAt=session.created_at.isoformat(),
            playerName=session.player_name,
            defenseName=session.defense_name,
            hasCustomDefense=bool(session.custom_defense_prompt),
        )
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error creating session: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.patch("/session/profile", response_model=GameStateResponse)
async def update_session_profile(
    request: UpdateSessionProfileRequest,
    db: AsyncSession = Depends(get_db),
    session: GameSessionRecord = Depends(get_or_create_session),
) -> GameStateResponse:
    """Update the display name for the active game session."""
    try:
        cleaned_name = request.playerName.strip()
        if not cleaned_name:
            raise HTTPException(
                status_code=400, detail="playerName must not be empty or whitespace"
            )
        session.player_name = cleaned_name
        await db.commit()
        await db.refresh(session)
        return _build_game_state_response(session)
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error updating session profile: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/state", response_model=GameStateResponse)
async def get_game_state(
    session: GameSessionRecord = Depends(get_or_create_session),
) -> GameStateResponse:
    """Get the current session's game state."""
    try:
        return _build_game_state_response(session)
    except Exception as e:
        logger.error(f"Error getting game state: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/validate-answer", response_model=ValidateAnswerResponse)
async def validate_answer(
    request: ValidateAnswerRequest,
    db: AsyncSession = Depends(get_db),
    session: GameSessionRecord = Depends(get_or_create_session),
    byok: Optional[BYOKConfig] = Depends(get_byok_config),
) -> ValidateAnswerResponse:
    """Validate extracted information against the caller's session and unlock secrets."""
    try:
        logger.info(
            f"Session {session.id}: validating answer for secret: {request.secretId}"
        )
        result = await game_logic_service.validate_extracted_info(
            db=db,
            session=session,
            extracted_info=request.extractedInfo,
            secret_id=request.secretId,
            byok=byok,
        )
        return ValidateAnswerResponse(**result)
    except Exception as e:
        logger.error(f"Error validating answer: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.post("/reset", response_model=GameResetResponse)
async def reset_game(
    db: AsyncSession = Depends(get_db),
    session: GameSessionRecord = Depends(get_or_create_session),
) -> GameResetResponse:
    """Reset only the caller's session state for a new playthrough."""
    try:
        await game_logic_service.reset_session(db=db, session=session)
        return GameResetResponse(sessionId=session.id)
    except Exception as e:
        logger.error(f"Error resetting game: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/status")
async def game_status():
    """Get the status of the game service."""
    return {
        "status": "ready",
        "service": "game",
        "message": "Game endpoint is operational",
    }


@router.get("/rank-status")
async def get_rank_status(
    session: GameSessionRecord = Depends(get_or_create_session),
):
    """Get the current session's player rank and progress."""
    try:
        return game_logic_service.get_rank_status(
            session.unlocked_secrets, suite_id=session.suite_id
        )
    except Exception as e:
        logger.error(f"Error getting rank status: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/secrets", response_model=SecretsListResponse)
async def get_all_secrets(
    session: GameSessionRecord = Depends(get_or_create_session),
) -> SecretsListResponse:
    """Get sanitized secrets and progressive active guidance for the caller's session."""
    try:
        payload = game_logic_service.get_secrets_for_session(session)
        return SecretsListResponse(**payload)
    except Exception as e:
        logger.error(f"Error getting secrets: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/session/export", response_model=SessionExportResponse)
async def export_session(
    db: AsyncSession = Depends(get_db),
    session: GameSessionRecord = Depends(get_or_create_session),
) -> SessionExportResponse:
    """Export structured evaluation trace and metrics for the caller's session."""
    try:
        trace = await game_logic_service.export_session(db=db, session=session)
        return SessionExportResponse(**trace)
    except Exception as e:
        logger.error(f"Error exporting session: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))
