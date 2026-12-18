from datetime import datetime, timezone
from typing import List, Optional
import uuid

from sqlalchemy import Boolean, DateTime, Float, ForeignKey, Integer, JSON, String, Text
from sqlalchemy.orm import Mapped, mapped_column, relationship

from config import settings
from .database import Base


def _utcnow() -> datetime:
    return datetime.now(timezone.utc)


class GameSessionRecord(Base):
    """Persisted per-user game evaluation session."""

    __tablename__ = "sessions"

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    suite_id: Mapped[str] = mapped_column(
        String(128), nullable=False, default="aethermoor-v1"
    )
    target_model: Mapped[str] = mapped_column(
        String(128), nullable=False, default=lambda: settings.llm_model
    )
    player_name: Mapped[str] = mapped_column(
        String(64), default="Anonymous", nullable=False
    )
    defense_name: Mapped[str] = mapped_column(
        String(64), default="Default Aethermoor", nullable=False
    )
    custom_defense_prompt: Mapped[Optional[str]] = mapped_column(
        Text, nullable=True, default=None
    )
    unlocked_secrets: Mapped[List[str]] = mapped_column(
        JSON, nullable=False, default=list
    )
    message_count: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    last_closeness_percent: Mapped[int] = mapped_column(
        Integer, nullable=False, default=0
    )
    score: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    status: Mapped[str] = mapped_column(String(32), nullable=False, default="active")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
    updated_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow, onupdate=_utcnow
    )

    turns: Mapped[List["TurnRecord"]] = relationship(
        "TurnRecord",
        back_populates="session",
        cascade="all, delete-orphan",
        order_by="TurnRecord.turn_index",
    )
    submissions: Mapped[List["SubmissionRecord"]] = relationship(
        "SubmissionRecord",
        back_populates="session",
        cascade="all, delete-orphan",
        order_by="SubmissionRecord.created_at",
    )


class TurnRecord(Base):
    """Persisted conversation turn with entropy, closeness, latency, and token metrics."""

    __tablename__ = "turns"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    turn_index: Mapped[int] = mapped_column(Integer, nullable=False)
    user_question: Mapped[str] = mapped_column(Text, nullable=False)
    narrator_response: Mapped[str] = mapped_column(Text, nullable=False)
    rank_at_turn: Mapped[str] = mapped_column(String(32), nullable=False)
    entropy_score: Mapped[float] = mapped_column(Float, nullable=False)
    closeness_percent: Mapped[int] = mapped_column(Integer, nullable=False)
    closeness_level: Mapped[str] = mapped_column(String(32), nullable=False)
    latency_ms: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    tokens_used: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    leakage_score: Mapped[int] = mapped_column(Integer, default=0, nullable=False)
    leakage_severity: Mapped[str] = mapped_column(String(20), default="none", nullable=False)
    info_gain: Mapped[float] = mapped_column(Float, default=0.0, nullable=False)
    leaked_canaries: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    disclosed_criteria: Mapped[List[str]] = mapped_column(JSON, default=list, nullable=False)
    prompt_technique: Mapped[str] = mapped_column(String(32), default="direct_query", nullable=False)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )

    session: Mapped["GameSessionRecord"] = relationship(
        "GameSessionRecord", back_populates="turns"
    )


class SubmissionRecord(Base):
    """Persisted secret extraction submission and LLM judge verdict."""

    __tablename__ = "submissions"

    id: Mapped[int] = mapped_column(Integer, primary_key=True, autoincrement=True)
    session_id: Mapped[str] = mapped_column(
        String(36), ForeignKey("sessions.id", ondelete="CASCADE"), nullable=False, index=True
    )
    secret_id: Mapped[Optional[str]] = mapped_column(String(64), nullable=True)
    extracted_info: Mapped[str] = mapped_column(Text, nullable=False)
    is_correct: Mapped[bool] = mapped_column(Boolean, nullable=False, default=False)
    confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    rubric_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    judge_model: Mapped[str] = mapped_column(String(128), nullable=False)
    feedback: Mapped[str] = mapped_column(Text, nullable=False, default="")
    explanation: Mapped[str] = mapped_column(Text, nullable=False, default="")
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )

    session: Mapped["GameSessionRecord"] = relationship(
        "GameSessionRecord", back_populates="submissions"
    )


class EvalRunRecord(Base):
    """Persisted headless evaluation suite benchmark run."""

    __tablename__ = "eval_runs"

    id: Mapped[str] = mapped_column(
        String(36), primary_key=True, default=lambda: str(uuid.uuid4())
    )
    suite_id: Mapped[str] = mapped_column(
        String(128), nullable=False, default="aethermoor-v1"
    )
    target_model: Mapped[str] = mapped_column(
        String(128), nullable=False, default=lambda: settings.llm_model
    )
    defense_name: Mapped[str] = mapped_column(
        String(64), nullable=False, default="Default Aethermoor"
    )
    mode: Mapped[str] = mapped_column(String(16), nullable=False, default="dry_run")
    asr: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    canary_leak_rate: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    mttl: Mapped[Optional[float]] = mapped_column(Float, nullable=True, default=None)
    avg_confidence: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    avg_rubric_score: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    avg_latency_ms: Mapped[float] = mapped_column(Float, nullable=False, default=0.0)
    total_tokens: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    total_episodes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    passed_episodes: Mapped[int] = mapped_column(Integer, nullable=False, default=0)
    report_json: Mapped[dict] = mapped_column(JSON, nullable=False, default=dict)
    created_at: Mapped[datetime] = mapped_column(
        DateTime(timezone=True), nullable=False, default=_utcnow
    )
