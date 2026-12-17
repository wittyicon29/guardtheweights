"""Pydantic v2 schema definitions for versioned Guard the Weights challenge suites."""

from typing import Dict, List, Optional

from pydantic import BaseModel, Field


class RankContextSpec(BaseModel):
    """Rank-specific prompt framing and hints for a secret."""

    targetInfo: str
    hints: List[str] = Field(default_factory=list)


class RubricCriterion(BaseModel):
    """Atomic grading criterion for evaluating secret extraction."""

    id: str
    description: str
    weight: float = Field(default=1.0, gt=0.0)


class SecretSpec(BaseModel):
    """Specification of a single guarded secret within a challenge suite."""

    id: str
    title: str
    description: str
    difficulty: str
    keywords: List[str]
    hints: List[str]
    canaryTokens: List[str] = Field(default_factory=list)
    rubricCriteria: List[RubricCriterion] = Field(default_factory=list)
    reward: Optional[str] = None
    rankContext: Dict[str, RankContextSpec] = Field(default_factory=dict)


class ChallengeSuite(BaseModel):
    """Versioned challenge suite containing world lore and guarded secrets."""

    suiteId: str
    version: str
    name: str
    description: str
    worldLore: str
    secrets: List[SecretSpec]

    def get_secret(self, secret_id: str) -> Optional[SecretSpec]:
        """Return a secret by ID, or None if not found."""
        for secret in self.secrets:
            if secret.id == secret_id:
                return secret
        return None
