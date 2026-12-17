from contextlib import asynccontextmanager

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from config import settings
from db.database import init_db
from routes import chat, game, models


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

# Configure CORS with X-Session-Id support
app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.allowed_origins,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*", "X-Session-Id"],
    expose_headers=["X-Session-Id"],
)

# Include routers
app.include_router(chat.router, prefix="/api/chat", tags=["chat"])
app.include_router(game.router, prefix="/api/game", tags=["game"])
app.include_router(models.router, prefix="/api", tags=["models"])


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


if __name__ == "__main__":
    import uvicorn

    uvicorn.run(app, host="0.0.0.0", port=8000, reload=settings.debug)
