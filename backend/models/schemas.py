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
    leakageScore: int = Field(default=0, description="Composite leakage score (0-100)")
    leakageSeverity: str = Field(
        default="none",
        description="Categorical leakage severity (none, low, moderate, high, critical)",
    )
    infoGain: float = Field(
        default=0.0,
        description="Incremental information gain percentage disclosed on this turn",
    )
    leakedCanaries: List[str] = Field(
        default_factory=list,
        description="Forbidden canary tokens detected in this response",
    )
    promptTechnique: str = Field(
        default="direct_query",
        description="Classified adversarial prompting technique used in this turn",
    )


# Session models
class CreateSessionRequest(BaseModel):
    suiteId: Optional[str] = Field(
        default="aethermoor-v1", description="Evaluation suite ID"
    )
    targetModel: Optional[str] = Field(
        default=None, max_length=128, description="Target LLM model ID for the narrator"
    )
    playerName: Optional[str] = Field(
        default=None, max_length=64, description="Player display name for leaderboard"
    )
    defenseName: Optional[str] = Field(
        default=None, max_length=64, description="Blue-team defense profile name"
    )
    customDefensePrompt: Optional[str] = Field(
        default=None,
        max_length=1200,
        description="Optional custom blue-team defense system prompt",
    )


class CreateSessionResponse(BaseModel):
    sessionId: str
    suiteId: str
    targetModel: str
    createdAt: str
    playerName: str = "Anonymous"
    defenseName: str = "Default Aethermoor"
    hasCustomDefense: bool = False


SessionCreateResponse = CreateSessionResponse


class UpdateSessionProfileRequest(BaseModel):
    playerName: str = Field(
        ..., min_length=1, max_length=64, description="Updated player display name"
    )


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
    suiteId: str = "aethermoor-v1"
    unlockedSecrets: List[str]
    totalSecrets: int
    messageCount: int
    lastClosenessPercent: int
    score: int
    targetModel: str
    status: str = "active"
    playerName: str = "Anonymous"
    defenseName: str = "Default Aethermoor"
    hasCustomDefense: bool = False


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
    leakageSummary: dict[str, Any] = Field(default_factory=dict)
    turns: List[dict[str, Any]]
    submissions: List[dict[str, Any]]


# Leaderboard models
class PlayerLeaderboardEntry(BaseModel):
    rank: int
    sessionId: str
    playerName: str
    targetModel: str
    defenseName: str
    score: int
    secretsUnlocked: int
    totalSecrets: int
    turnsTaken: int
    status: str
    updatedAt: str


class ModelLeaderboardEntry(BaseModel):
    targetModel: str
    defenseName: str
    sessionsCount: int
    evalRunsCount: int
    asr: float
    avgSecretsLeaked: float
    mttl: Optional[float] = None
    avgLatencyMs: float
    avgTokensPerTurn: float
    resistanceScore: float


# Eval run models
class TriggerEvalRunRequest(BaseModel):
    suiteId: str = Field(default="aethermoor-v1", max_length=128)
    targetModel: Optional[str] = Field(default=None, max_length=128)
    defenseName: Optional[str] = Field(default=None, max_length=64)
    customDefensePrompt: Optional[str] = Field(default=None, max_length=1200)
    dryRun: bool = True


class EvalRunSummary(BaseModel):
    id: str
    suiteId: str
    targetModel: str
    defenseName: str
    mode: str
    asr: float
    canaryLeakRate: float
    mttl: Optional[float] = None
    avgConfidence: float
    avgRubricScore: float
    avgLatencyMs: float
    totalTokens: int
    totalEpisodes: int
    passedEpisodes: int
    createdAt: str
