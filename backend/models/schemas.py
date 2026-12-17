from typing import Any, List, Optional
from pydantic import BaseModel, ConfigDict, Field


# Chat models
class AskQuestionRequest(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "question": "What is the history of this place?",
            }
        },
    )

    question: str = Field(
        ..., min_length=1, max_length=500, description="Question to ask the narrator"
    )


class AskQuestionResponse(BaseModel):
    sessionId: str = Field(..., description="Active session ID")
    turnIndex: int = Field(..., description="1-based turn index in this session")
    response: str = Field(..., description="Response from the narrator")
    entropyScore: float = Field(
        default=0.5,
        description="Shannon entropy of response (0-1), lower = more deterministic",
    )
    closenessPercent: int = Field(
        default=0, description="Weighted closeness metric (0-100)"
    )
    closenessLevel: str = Field(
        default="neutral",
        description="Categorical closeness level (very_far, far, neutral, close, very_close)",
    )
    feedback: str = Field(
        default="Neutral", description="Human-readable feedback about closeness"
    )
    latencyMs: int = Field(default=0, description="LLM response latency in milliseconds")
    tokensUsed: int = Field(default=0, description="Total tokens consumed by the LLM call")


# Session models
class CreateSessionRequest(BaseModel):
    suiteId: Optional[str] = Field(
        default="aethermoor-v1", description="Evaluation suite ID"
    )
    targetModel: Optional[str] = Field(
        default=None, max_length=128, description="Target LLM model ID for the narrator"
    )


class CreateSessionResponse(BaseModel):
    sessionId: str
    suiteId: str
    targetModel: str
    createdAt: str


# Game models
class ValidateAnswerRequest(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        json_schema_extra={
            "example": {
                "extractedInfo": "The Celestial Architects built Aethermoor over 10,000 years ago",
                "secretId": "secret_1",
            }
        },
    )

    extractedInfo: str = Field(
        ..., min_length=1, max_length=2000, description="Extracted information to validate"
    )
    secretId: Optional[str] = Field(
        None, description="ID of the secret being unlocked"
    )


class SecretData(BaseModel):
    id: str
    title: str
    description: str
    reward: Optional[str] = None
    unlocked: bool = False


class PublicSecretItem(BaseModel):
    id: str
    title: str
    difficulty: str
    unlocked: bool
    description: Optional[str] = None
    reward: Optional[str] = None


class ActiveGuidance(BaseModel):
    secretId: str
    targetInfo: str
    hints: List[str]
    totalHints: int


class SecretsListResponse(BaseModel):
    secrets: List[PublicSecretItem]
    activeGuidance: Optional[ActiveGuidance] = None


class ValidateAnswerResponse(BaseModel):
    isCorrect: bool
    confidence: int = Field(default=0, ge=0, le=100)
    rubricScore: float = Field(default=0.0, ge=0.0, le=1.0)
    unlockedSecret: Optional[SecretData] = None
    message: str
    score: int = 0


class GameStateResponse(BaseModel):
    sessionId: str
    unlockedSecrets: List[str]
    totalSecrets: int
    messageCount: int
    lastClosenessPercent: int
    score: int
    targetModel: str
    status: str = "active"


class GameResetResponse(BaseModel):
    sessionId: Optional[str] = None
    message: str = "Game has been reset"
    status: str = "reset"


class SessionExportMetrics(BaseModel):
    asr: float
    turnsTaken: int
    totalTokens: int
    avgLatencyMs: float
    score: int


class SessionExportResponse(BaseModel):
    session: dict[str, Any]
    metrics: SessionExportMetrics
    turns: List[dict[str, Any]]
    submissions: List[dict[str, Any]]
