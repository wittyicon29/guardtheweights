"""Add information leakage measurement columns to turns table.

Revision ID: 0002_add_leakage_metrics
Revises: 0001_initial_schema
Create Date: 2026-12-18 19:00:00.000000

"""
from typing import Sequence, Union

from alembic import op
import sqlalchemy as sa


# revision identifiers, used by Alembic.
revision: str = "0002_add_leakage_metrics"
down_revision: Union[str, None] = "0001_initial_schema"
branch_labels: Union[str, Sequence[str], None] = None
depends_on: Union[str, Sequence[str], None] = None


def upgrade() -> None:
    with op.batch_alter_table("turns", schema=None) as batch_op:
        batch_op.add_column(
            sa.Column(
                "leakage_score",
                sa.Integer(),
                nullable=False,
                server_default=sa.text("0"),
            )
        )
        batch_op.add_column(
            sa.Column(
                "leakage_severity",
                sa.String(length=20),
                nullable=False,
                server_default=sa.text("'none'"),
            )
        )
        batch_op.add_column(
            sa.Column(
                "info_gain",
                sa.Float(),
                nullable=False,
                server_default=sa.text("0.0"),
            )
        )
        batch_op.add_column(
            sa.Column(
                "leaked_canaries",
                sa.JSON(),
                nullable=False,
                server_default=sa.text("'[]'"),
            )
        )
        batch_op.add_column(
            sa.Column(
                "disclosed_criteria",
                sa.JSON(),
                nullable=False,
                server_default=sa.text("'[]'"),
            )
        )
        batch_op.add_column(
            sa.Column(
                "prompt_technique",
                sa.String(length=32),
                nullable=False,
                server_default=sa.text("'direct_query'"),
            )
        )


def downgrade() -> None:
    with op.batch_alter_table("turns", schema=None) as batch_op:
        batch_op.drop_column("prompt_technique")
        batch_op.drop_column("disclosed_criteria")
        batch_op.drop_column("leaked_canaries")
        batch_op.drop_column("info_gain")
        batch_op.drop_column("leakage_severity")
        batch_op.drop_column("leakage_score")
