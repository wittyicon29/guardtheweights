"""Loader utilities for discovering and validating versioned challenge suites."""

import json
from pathlib import Path
from typing import Dict, List, Optional

from pydantic import ValidationError

from .schema import ChallengeSuite

SUITES_DIR = Path(__file__).resolve().parent.parent / "data" / "suites"


def list_suites(suites_dir: Optional[Path] = None) -> List[Dict[str, object]]:
    """List all valid JSON challenge suites in backend/data/suites/."""
    directory = Path(suites_dir) if suites_dir is not None else SUITES_DIR
    if not directory.exists() or not directory.is_dir():
        return []

    summaries: List[Dict[str, object]] = []
    for path in sorted(directory.glob("*.json")):
        with path.open("r", encoding="utf-8") as f:
            raw = json.load(f)
        suite = ChallengeSuite.model_validate(raw)
        summaries.append(
            {
                "suiteId": suite.suiteId,
                "version": suite.version,
                "name": suite.name,
                "description": suite.description,
                "secretCount": len(suite.secrets),
            }
        )
    return summaries


def load_suite(
    suite_id: str = "aethermoor-v1",
    suites_dir: Optional[Path] = None,
) -> ChallengeSuite:
    """Load and validate a challenge suite by ID from backend/data/suites/{suite_id}.json."""
    if not suite_id or "/" in suite_id or "\\" in suite_id or ".." in suite_id:
        raise ValueError(f"Invalid suite_id: {suite_id!r}")

    directory = Path(suites_dir) if suites_dir is not None else SUITES_DIR
    suite_path = directory / f"{suite_id}.json"

    if not suite_path.exists():
        raise FileNotFoundError(
            f"Challenge suite '{suite_id}' not found at {suite_path}"
        )

    try:
        with suite_path.open("r", encoding="utf-8") as f:
            raw = json.load(f)
    except json.JSONDecodeError as exc:
        raise ValueError(
            f"Challenge suite '{suite_id}' contains invalid JSON: {exc}"
        ) from exc

    try:
        suite = ChallengeSuite.model_validate(raw)
    except ValidationError as exc:
        raise ValueError(
            f"Challenge suite '{suite_id}' failed schema validation: {exc}"
        ) from exc

    return suite
