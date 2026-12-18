import os
from typing import AsyncGenerator

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase
from config import settings


class Base(DeclarativeBase):
    """Base class for SQLAlchemy async ORM models."""
    pass


def _normalize_database_url(database_url: str) -> str:
    """Normalize standard postgres:// or postgresql:// URLs for asyncpg, and handle Vercel /tmp SQLite."""
    is_serverless_ro = bool(os.getenv("VERCEL") or os.getenv("VERCEL_ENV") or not os.access(".", os.W_OK))
    if is_serverless_ro and database_url.startswith("sqlite+aiosqlite:///./"):
        return "sqlite+aiosqlite:////tmp/guardtheweights.db"
    if database_url.startswith("postgres://"):
        return database_url.replace("postgres://", "postgresql+asyncpg://", 1)
    if database_url.startswith("postgresql://") and "+asyncpg" not in database_url:
        return database_url.replace("postgresql://", "postgresql+asyncpg://", 1)
    return database_url


def _build_engine(database_url: str) -> AsyncEngine:
    """Create an async SQLAlchemy engine supporting both SQLite and PostgreSQL."""
    normalized_url = _normalize_database_url(database_url)
    engine_kwargs: dict = {
        "echo": settings.debug,
        "future": True,
    }
    if normalized_url.startswith("sqlite"):
        engine_kwargs["connect_args"] = {"check_same_thread": False}
    else:
        engine_kwargs["pool_pre_ping"] = True

    return create_async_engine(normalized_url, **engine_kwargs)


engine: AsyncEngine = _build_engine(settings.database_url)
AsyncSessionLocal = async_sessionmaker(
    bind=engine,
    class_=AsyncSession,
    expire_on_commit=False,
    autoflush=False,
)

_db_initialized: bool = False


async def init_db() -> None:
    """Initialize database tables on application startup."""
    global _db_initialized
    # Ensure ORM models are imported so metadata is populated
    import db.models  # noqa: F401

    async with engine.begin() as conn:
        await conn.run_sync(Base.metadata.create_all)
    _db_initialized = True


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency yielding an async database session."""
    if not _db_initialized:
        await init_db()
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()
