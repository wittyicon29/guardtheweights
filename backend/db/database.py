import logging
import os
from typing import AsyncGenerator
from urllib.parse import parse_qsl, quote, urlencode

from sqlalchemy.exc import DBAPIError
from sqlalchemy.ext.asyncio import (
    AsyncEngine,
    AsyncSession,
    async_sessionmaker,
    create_async_engine,
)
from sqlalchemy.orm import DeclarativeBase
from sqlalchemy.pool import NullPool
from config import settings

logger = logging.getLogger(__name__)

_UNSUPPORTED_LIBPQ_PARAMS = frozenset({"pgbouncer", "connection_limit", "pool_timeout", "schema"})
_SERVERLESS_SQLITE_URL = "sqlite+aiosqlite:////tmp/guardtheweights.db"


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


def _strip_unsupported_pg_params(url: str) -> str:
    """Strip ORM-only query params (e.g. ?pgbouncer=true from Supabase snippets) rejected by libpq/psycopg."""
    if "?" not in url:
        return url
    base, query = url.split("?", 1)
    filtered = [
        (k, v)
        for k, v in parse_qsl(query, keep_blank_values=True)
        if k.lower() not in _UNSUPPORTED_LIBPQ_PARAMS
    ]
    if not filtered:
        return base
    return f"{base}?{urlencode(filtered)}"


def _normalize_database_url(database_url: str) -> str:
    """Normalize PostgreSQL URLs for psycopg3 async (libpq TLS-safe on Vercel uvloop) and handle /tmp SQLite."""
    is_ro = _is_serverless() or not os.access(".", os.W_OK)
    if is_ro and database_url.startswith("sqlite+aiosqlite:///./"):
        return _SERVERLESS_SQLITE_URL

    # Prefer psycopg3 async driver (natively handles sslmode/channel_binding & avoids asyncpg+uvloop EBUSY)
    if database_url.startswith("postgres://"):
        database_url = database_url.replace("postgres://", "postgresql+psycopg://", 1)
    elif database_url.startswith("postgresql+asyncpg://"):
        database_url = database_url.replace("postgresql+asyncpg://", "postgresql+psycopg://", 1)
    elif database_url.startswith("postgresql://"):
        database_url = database_url.replace("postgresql://", "postgresql+psycopg://", 1)

    if database_url.startswith("postgresql"):
        database_url = _encode_password_in_url(database_url)
        database_url = _strip_unsupported_pg_params(database_url)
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
        uses_pooler = (
            _is_serverless()
            or ":6543" in normalized_url
            or "pooler.supabase.com" in normalized_url
        )
        pg_connect_args: dict = {}
        if uses_pooler:
            # Required for Supabase Transaction Pooler (Supavisor / PgBouncer port 6543)
            pg_connect_args["prepare_threshold"] = None
            pg_connect_args["connect_timeout"] = 8
        if pg_connect_args:
            engine_kwargs["connect_args"] = pg_connect_args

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
_db_mode: str = "sqlite" if _normalize_database_url(settings.database_url).startswith("sqlite") else "postgresql"
_db_fallback_reason: str | None = None


def get_db_health() -> dict:
    """Return sanitized database runtime status (never exposes URLs or credentials)."""
    info: dict = {
        "mode": _db_mode,
        "initialized": _db_initialized,
    }
    if _db_fallback_reason:
        info["warning"] = _db_fallback_reason
    return info


async def init_db() -> None:
    """Initialize database tables on application startup, with serverless fallback if IPv6 DB host is unreachable."""
    global _db_initialized, _db_mode, _db_fallback_reason, engine, AsyncSessionLocal
    # Ensure ORM models are imported so metadata is populated
    import db.models  # noqa: F401

    try:
        async with engine.begin() as conn:
            await conn.run_sync(Base.metadata.create_all)
        _db_initialized = True
    except (DBAPIError, OSError) as exc:
        if _is_serverless() and not str(engine.url).startswith("sqlite"):
            logger.warning(
                "Primary PostgreSQL DATABASE_URL is unreachable from Vercel IPv4 runtime (%s). "
                "Note: Supabase direct hosts (db.<ref>.supabase.co:5432) are IPv6-only; use the Supabase "
                "Transaction Pooler URL (aws-0-<region>.pooler.supabase.com:6543, user postgres.<ref>). "
                "Falling back to ephemeral /tmp SQLite so the deployment stays online.",
                exc.__class__.__name__,
            )
            try:
                await engine.dispose()
            except Exception:
                pass
            engine = _build_engine(_SERVERLESS_SQLITE_URL)
            AsyncSessionLocal = async_sessionmaker(
                bind=engine,
                class_=AsyncSession,
                expire_on_commit=False,
                autoflush=False,
            )
            async with engine.begin() as conn:
                await conn.run_sync(Base.metadata.create_all)
            _db_initialized = True
            _db_mode = "sqlite_serverless_fallback"
            _db_fallback_reason = (
                "Primary Postgres unreachable from IPv4 serverless runtime; "
                "use Supabase Transaction Pooler (:6543) in DATABASE_URL for persistent storage."
            )
            return
        raise


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    """FastAPI dependency yielding an async database session."""
    if not _db_initialized:
        await init_db()
    async with AsyncSessionLocal() as session:
        try:
            yield session
        finally:
            await session.close()
