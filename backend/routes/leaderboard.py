"""Leaderboard API routes for player rankings and model/defense resistance benchmarks."""

import logging

from fastapi import APIRouter, Depends, HTTPException, Query
from sqlalchemy.ext.asyncio import AsyncSession

from db.database import get_db
from services.leaderboard_service import get_model_leaderboard, get_player_leaderboard

router = APIRouter()
logger = logging.getLogger(__name__)


@router.get("/players")
async def player_leaderboard(
    limit: int = Query(default=20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    """Return top player sessions ranked by score, secrets unlocked, and turn efficiency."""
    try:
        entries = await get_player_leaderboard(db=db, limit=limit)
        return {"entries": entries}
    except Exception as e:
        logger.error(f"Error fetching player leaderboard: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/models")
async def model_leaderboard(
    limit: int = Query(default=20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    """Return target models and blue-team defenses ranked by resistance score."""
    try:
        entries = await get_model_leaderboard(db=db, limit=limit)
        return {"entries": entries}
    except Exception as e:
        logger.error(f"Error fetching model leaderboard: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))
