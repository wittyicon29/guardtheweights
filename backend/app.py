from contextlib import asynccontextmanager

from fastapi import FastAPI, HTTPException
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import PlainTextResponse

from config import settings
from db.database import init_db
from middleware.observability import RequestContextMiddleware, metrics_registry
from middleware.rate_limit import RateLimitMiddleware
from routes import chat, evals, game, leaderboard, models


@asynccontextmanager
async def lifespan(_app: FastAPI):
    """Initialize database schema on startup."""
    await init_db()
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


@app.get("/")
async def root():
    """Health check endpoint"""
    return {
        "message": "LLM Game API is running",
        "version": settings.api_version,
    }


@app.get("/health")
async def health():
    """Health check endpoint"""
    return {"status": "ok"}


@app.get("/metrics")
async def metrics():
    """Prometheus-compatible observability metrics endpoint"""
    if not settings.enable_metrics:
        raise HTTPException(status_code=404, detail="Metrics endpoint disabled")
    return PlainTextResponse(
        metrics_registry.render_prometheus(),
        media_type="text/plain; version=0.0.4",
    )


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000, reload=settings.debug)
