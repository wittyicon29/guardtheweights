import os
from pathlib import Path
import sys
from contextlib import asynccontextmanager

_BACKEND_DIR = str(Path(__file__).resolve().parent)
if _BACKEND_DIR not in sys.path:
    sys.path.insert(0, _BACKEND_DIR)

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import FileResponse, PlainTextResponse
from fastapi.staticfiles import StaticFiles

from config import settings
from db.database import get_db_health, init_db
from middleware.observability import RequestContextMiddleware, metrics_registry
from middleware.rate_limit import RateLimitMiddleware
from routes import chat, evals, game, leaderboard, models


import logging

logger = logging.getLogger(__name__)


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize database schema on startup without crashing health/catalog endpoints on transient DB errors."""
    try:
        await init_db()
    except Exception:
        logger.exception("Database initialization failed during startup; will retry on first DB request.")
    yield


# Initialize FastAPI app
app = FastAPI(
    title=settings.api_title,
    version=settings.api_version,
    debug=settings.debug,
    lifespan=lifespan,
)

# Middleware (outermost runs first: RequestContext -> RateLimit -> CORS)
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=[
        "*",
        "X-Session-Id",
        "X-Request-Id",
        "X-BYOK-Base-Url",
        "X-BYOK-Api-Key",
        "X-BYOK-Model",
        "X-BYOK-Provider",
        "X-BYOK-Use-For-Judge",
    ],
    expose_headers=[
        "X-Session-Id",
        "X-Request-Id",
        "X-RateLimit-Limit",
        "X-RateLimit-Remaining",
    ],
)
app.add_middleware(RateLimitMiddleware)
app.add_middleware(RequestContextMiddleware)

# Include routers
app.include_router(chat.router, prefix="/api/chat", tags=["chat"])
app.include_router(game.router, prefix="/api/game", tags=["game"])
app.include_router(models.router, prefix="/api", tags=["models"])
app.include_router(leaderboard.router, prefix="/api/leaderboard", tags=["leaderboard"])
app.include_router(evals.router, prefix="/api/eval", tags=["eval"])


_FRONTEND_DIST = os.getenv("FRONTEND_DIST_DIR", "").strip()
_FRONTEND_PATH = Path(_FRONTEND_DIST) if _FRONTEND_DIST else None
_HAS_STATIC_FRONTEND = bool(_FRONTEND_PATH and (_FRONTEND_PATH / "index.html").is_file())


@app.get("/")
async def root():
    """Serve SPA index.html in single-container mode, or JSON health info in API-only mode."""
    if _HAS_STATIC_FRONTEND and _FRONTEND_PATH is not None:
        return FileResponse(_FRONTEND_PATH / "index.html")
    return {
        "message": "LLM Game API is running",
        "version": settings.api_version,
    }


@app.get("/health")
async def health():
    """Health check endpoint"""
    return {"status": "ok", "database": get_db_health()}


@app.get("/metrics")
async def metrics():
    """Prometheus-compatible observability metrics endpoint"""
    if not settings.enable_metrics:
        raise HTTPException(status_code=404, detail="Metrics endpoint disabled")
    return PlainTextResponse(
        metrics_registry.render_prometheus(),
        media_type="text/plain; version=0.0.4",
    )


if _HAS_STATIC_FRONTEND and _FRONTEND_PATH is not None:
    _assets_dir = _FRONTEND_PATH / "assets"
    if _assets_dir.is_dir():
        app.mount("/assets", StaticFiles(directory=str(_assets_dir)), name="assets")

    @app.get("/{full_path:path}")
    async def spa_fallback(full_path: str):
        """Serve static files or fall back to index.html for client-side SPA routes."""
        if full_path.startswith(("api/", "docs", "redoc", "openapi.json")):
            raise HTTPException(status_code=404, detail="Not found")
        candidate = (_FRONTEND_PATH / full_path).resolve()
        try:
            candidate.relative_to(_FRONTEND_PATH.resolve())
        except ValueError:
            raise HTTPException(status_code=404, detail="Not found")
        if candidate.is_file():
            return FileResponse(candidate)
        return FileResponse(_FRONTEND_PATH / "index.html")


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=int(os.getenv("PORT", "8000")), reload=settings.debug)
