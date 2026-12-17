from typing import Optional

from fastapi import Depends, Header, Response
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings
from db.database import get_db
from db.models import GameSessionRecord


async def get_or_create_session(
    response: Response,
    db: AsyncSession = Depends(get_db),
    x_session_id: Optional[str] = Header(None, alias="X-Session-Id"),
) -> GameSessionRecord:
    """
    Look up an existing game session by X-Session-Id header or create a new one.
    Always attaches the active session ID to the X-Session-Id response header.
    """
    session: Optional[GameSessionRecord] = None
    if x_session_id:
        result = await db.execute(
            select(GameSessionRecord).where(GameSessionRecord.id == x_session_id)
        )
        session = result.scalar_one_or_none()

    if session is None:
        session = GameSessionRecord(
            suite_id="aethermoor-v1",
            target_model=settings.llm_model,
        )
        db.add(session)
        await db.commit()
        await db.refresh(session)

    response.headers["X-Session-Id"] = session.id
    return session
