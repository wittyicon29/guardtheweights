import os
from typing import AsyncGenerator
from urllib.parse import quote

from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import NullPool
from config import settings


class Base(DeclarativeBase):
    """Base class for SQLAlchemy async ORM models."""
    pass


def _is_serverless() -> bool:
    return bool(os.getenv("VERCEL") or os.getenv("VERCEL_ENV"))


def _encode_password_in_url(url: str) -> str:
    """Safely percent-encode unencoded special characters (like '@') in the URL password."""
    if "://" not in url:
        return url
    scheme, rest = url.split("://", 1)
    # Split authority from path/query
    slash_idx = rest.find("/")
    if slash_idx == -1:
        authority, suffix = rest, ""
    else:
        authority, suffix = rest[:slash_idx], rest[slash_idx:]

    if "@" not in authority:
        return url

    # Use rsplit so any '@' inside the password stays in userinfo
    userinfo, hostport = authority.rsplit("@", 1)
    if ":" not in userinfo:
        return url
    user, password = userinfo.split(":", 1)
    # Only re-encode if password contains raw characters that break URL parsing
    if any(ch in password for ch in ("@", ":", "/", "?", "#")):
        password = quote(password, safe="")
    return f"{scheme}://{user}:{password}@{hostport}{suffix}"


def _normalize_database_url(database_url: str) -> str:
    """Normalize PostgreSQL URLs for psycopg3 async (libpq TLS-safe on Vercel uvloop) and handle /tmp SQLite."""
    is_ro = _is_serverless() or not os.access(".", os.W_OK)
    if is_ro and database_url.startswith("sqlite+aiosqlite:///./"):
        return "sqlite+aiosqlite:////tmp/guardtheweights.db"

    # Prefer psycopg3 async driver (natively handles sslmode/channel_binding & avoids asyncpg+uvloop EBUSY)
    if database_url.startswith("postgres://"):
        database_url = database_url.replace("postgres://", "postgresql+psycopg://", 1)
    elif database_url.startswith("postgresql+asyncpg://"):
        database_url = database_url.replace("postgresql+asyncpg://", "postgresql+psycopg://", 1)
    elif database_url.startswith("postgresql://"):
        database_url = database_url.replace("postgresql://", "postgresql+psycopg://", 1)

    if database_url.startswith("postgresql"):
        database_url = _encode_password_in_url(database_url)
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
        if _is_serverless():
            engine_kwargs["poolclass"] = NullPool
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
