import pytest
from sqlalchemy.exc import OperationalError

import db.database as database


def test_normalize_encodes_at_in_password_and_strips_pgbouncer():
    raw = (
        "postgresql://postgres.lzxiokpukjlfpgdegffe:Guard@Weights_2026"
        "@aws-0-eu-central-1.pooler.supabase.com:6543/postgres"
        "?pgbouncer=true&sslmode=require&connection_limit=1"
    )
    norm = database._normalize_database_url(raw)
    assert norm == (
        "postgresql+psycopg://postgres.lzxiokpukjlfpgdegffe:Guard%40Weights_2026"
        "@aws-0-eu-central-1.pooler.supabase.com:6543/postgres?sslmode=require"
    )


def test_normalize_preserves_already_encoded_password():
    raw = "postgres://postgres:Guard%40Weights_2026@aws-0-eu-central-1.pooler.supabase.com:6543/postgres"
    norm = database._normalize_database_url(raw)
    assert norm == (
        "postgresql+psycopg://postgres:Guard%40Weights_2026"
        "@aws-0-eu-central-1.pooler.supabase.com:6543/postgres"
    )


@pytest.mark.asyncio
async def test_serverless_fallback_to_tmp_sqlite_on_unreachable_pg(monkeypatch, tmp_path):
    fallback_file = tmp_path / "fallback.db"
    fallback_url = f"sqlite+aiosqlite:///{fallback_file}"

    orig_engine = database.engine
    orig_session_local = database.AsyncSessionLocal
    orig_init = database._db_initialized
    orig_mode = database._db_mode
    orig_reason = database._db_fallback_reason

    class _FailingConnCtx:
        async def __aenter__(self):
            raise OperationalError("connect", {}, OSError(16, "Device or resource busy"))

        async def __aexit__(self, *args):
            return False

    class _FakePgEngine:
        url = "postgresql+psycopg://postgres:***@db.example.supabase.co:5432/postgres"

        def begin(self):
            return _FailingConnCtx()

        async def dispose(self):
            pass

    try:
        monkeypatch.setenv("VERCEL", "1")
        monkeypatch.setattr(database, "_SERVERLESS_SQLITE_URL", fallback_url)
        database.engine = _FakePgEngine()  # type: ignore[assignment]
        database._db_initialized = False
        database._db_mode = "postgresql"
        database._db_fallback_reason = None

        await database.init_db()

        assert database._db_initialized is True
        assert database._db_mode == "sqlite_serverless_fallback"
        health = database.get_db_health()
        assert health["mode"] == "sqlite_serverless_fallback"
        assert "Transaction Pooler" in health["warning"]
    finally:
        if database.engine is not orig_engine and hasattr(database.engine, "dispose"):
            await database.engine.dispose()
        database.engine = orig_engine
        database.AsyncSessionLocal = orig_session_local
        database._db_initialized = orig_init
        database._db_mode = orig_mode
        database._db_fallback_reason = orig_reason
