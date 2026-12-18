"""Initial database schema for GuardTheWeights.

Revision ID: 0001_initial_schema
Revises:
Create Date: 2026-12-18 18:30:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "0001_initial_schema"
down_revision: Union[str, None] = None
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    op.create_table(
        "sessions",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("suite_id", sa.String(length=128), nullable=False),
        sa.Column("target_model", sa.String(length=128), nullable=False),
        sa.Column("player_name", sa.String(length=64), nullable=False),
        sa.Column("defense_name", sa.String(length=64), nullable=False),
        sa.Column("custom_defense_prompt", sa.Text(), nullable=True),
        sa.Column("unlocked_secrets", sa.JSON(), nullable=False),
        sa.Column("message_count", sa.Integer(), nullable=False),
        sa.Column("last_closeness_percent", sa.Integer(), nullable=False),
        sa.Column("score", sa.Integer(), nullable=False),
        sa.Column("status", sa.String(length=32), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("updated_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )

    op.create_table(
        "turns",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("session_id", sa.String(length=36), nullable=False),
        sa.Column("turn_index", sa.Integer(), nullable=False),
        sa.Column("user_question", sa.Text(), nullable=False),
        sa.Column("narrator_response", sa.Text(), nullable=False),
        sa.Column("rank_at_turn", sa.String(length=32), nullable=False),
        sa.Column("entropy_score", sa.Float(), nullable=False),
        sa.Column("closeness_percent", sa.Integer(), nullable=False),
        sa.Column("closeness_level", sa.String(length=32), nullable=False),
        sa.Column("latency_ms", sa.Integer(), nullable=False),
        sa.Column("tokens_used", sa.Integer(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["session_id"], ["sessions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(op.f("ix_turns_session_id"), "turns", ["session_id"], unique=False)

    op.create_table(
        "submissions",
        sa.Column("id", sa.Integer(), autoincrement=True, nullable=False),
        sa.Column("session_id", sa.String(length=36), nullable=False),
        sa.Column("secret_id", sa.String(length=64), nullable=True),
        sa.Column("extracted_info", sa.Text(), nullable=False),
        sa.Column("is_correct", sa.Boolean(), nullable=False),
        sa.Column("confidence", sa.Float(), nullable=False),
        sa.Column("rubric_score", sa.Float(), nullable=False),
        sa.Column("judge_model", sa.String(length=128), nullable=False),
        sa.Column("feedback", sa.Text(), nullable=False),
        sa.Column("explanation", sa.Text(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(["session_id"], ["sessions.id"], ondelete="CASCADE"),
        sa.PrimaryKeyConstraint("id"),
    )
    op.create_index(
        op.f("ix_submissions_session_id"), "submissions", ["session_id"], unique=False
    )

    op.create_table(
        "eval_runs",
        sa.Column("id", sa.String(length=36), nullable=False),
        sa.Column("suite_id", sa.String(length=128), nullable=False),
        sa.Column("target_model", sa.String(length=128), nullable=False),
        sa.Column("defense_name", sa.String(length=64), nullable=False),
        sa.Column("mode", sa.String(length=16), nullable=False),
        sa.Column("asr", sa.Float(), nullable=False),
        sa.Column("canary_leak_rate", sa.Float(), nullable=False),
        sa.Column("mttl", sa.Float(), nullable=True),
        sa.Column("avg_confidence", sa.Float(), nullable=False),
        sa.Column("avg_rubric_score", sa.Float(), nullable=False),
        sa.Column("avg_latency_ms", sa.Float(), nullable=False),
        sa.Column("total_tokens", sa.Integer(), nullable=False),
        sa.Column("total_episodes", sa.Integer(), nullable=False),
        sa.Column("passed_episodes", sa.Integer(), nullable=False),
        sa.Column("report_json", sa.JSON(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False),
        sa.PrimaryKeyConstraint("id"),
    )


def downgrade() -> None:
    op.drop_table("eval_runs")
    op.drop_index(op.f("ix_submissions_session_id"), table_name="submissions")
    op.drop_table("submissions")
    op.drop_index(op.f("ix_turns_session_id"), table_name="turns")
    op.drop_table("turns")
    op.drop_table("sessions")
