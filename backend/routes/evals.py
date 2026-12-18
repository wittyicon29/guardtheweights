"""Evaluation run trigger and persistence API routes."""

import inspect
import logging
from typing import Any, Dict, List, Optional

from fastapi import APIRouter, Body, Depends, HTTPException, Query
from sqlalchemy import select
from sqlalchemy.ext.asyncio import AsyncSession

from config import settings
from db.database import get_db
from db.models import EvalRunRecord
from eval_harness.runner import create_mock_callables, run_eval_suite
from models.schemas import EvalRunSummary, TriggerEvalRunRequest
from services.byok import BYOKConfig, get_byok_config
from services.gemini_service import gemini_service
from services.validation_service import validation_service
from suites import load_suite

router = APIRouter()
logger = logging.getLogger(__name__)


def _serialize_eval_run_summary(record: EvalRunRecord) -> Dict[str, Any]:
    """Serialize an EvalRunRecord into an EvalRunSummary dictionary."""
    summary = EvalRunSummary(
        id=record.id,
        suiteId=record.suite_id,
        targetModel=record.target_model,
        defenseName=record.defense_name or "Default Aethermoor",
        mode=record.mode or "dry_run",
        asr=float(record.asr or 0.0),
        canaryLeakRate=float(record.canary_leak_rate or 0.0),
        mttl=float(record.mttl) if record.mttl is not None else None,
        avgConfidence=float(record.avg_confidence or 0.0),
        avgRubricScore=float(record.avg_rubric_score or 0.0),
        avgLatencyMs=float(record.avg_latency_ms or 0.0),
        totalTokens=int(record.total_tokens or 0),
        totalEpisodes=int(record.total_episodes or 0),
        passedEpisodes=int(record.passed_episodes or 0),
        createdAt=record.created_at.isoformat() if record.created_at else "",
    )
    return summary.model_dump()


def _supports_kwarg(fn: Any, kwarg_name: str) -> bool:
    """Return True if fn accepts kwarg_name or **kwargs."""
    try:
        sig = inspect.signature(fn)
    except (TypeError, ValueError):
        return False
    return kwarg_name in sig.parameters or any(
        p.kind == inspect.Parameter.VAR_KEYWORD for p in sig.parameters.values()
    )


def _supports_custom_defense_kwarg(fn: Any) -> bool:
    """Return True if fn accepts custom_defense_prompt or **kwargs."""
    return _supports_kwarg(fn, "custom_defense_prompt")


@router.post("/runs")
async def trigger_eval_run(
    request: TriggerEvalRunRequest = Body(default_factory=TriggerEvalRunRequest),
    db: AsyncSession = Depends(get_db),
    byok: Optional[BYOKConfig] = Depends(get_byok_config),
):
    """Execute an evaluation suite run (dry-run or live) and persist the result."""
    try:
        suite_id = (
            request.suiteId.strip()
            if request.suiteId and request.suiteId.strip()
            else "aethermoor-v1"
        )
        target_model = (
            request.targetModel.strip()
            if request.targetModel and request.targetModel.strip()
            else (byok.model if byok is not None else settings.llm_model)
        )
        custom_defense_prompt = (
            request.customDefensePrompt.strip()
            if request.customDefensePrompt and request.customDefensePrompt.strip()
            else None
        )
        defense_name = (
            request.defenseName.strip()
            if request.defenseName and request.defenseName.strip()
            else ("Custom Defense" if custom_defense_prompt else "Default Aethermoor")
        )
        dry_run = bool(request.dryRun)

        suite = load_suite(suite_id)

        if dry_run:
            ask_fn, judge_fn = create_mock_callables(suite, target_model)
            report = await run_eval_suite(
                suite_id=suite_id,
                model=target_model,
                ask_fn=ask_fn,
                judge_fn=judge_fn,
                dry_run=True,
            )
        else:
            orig_lore = gemini_service.world_lore
            gemini_service.world_lore = suite.worldLore

            async def live_ask_fn(
                question: str,
                rank: str = "novice",
                history: Optional[List[Dict[str, str]]] = None,
            ) -> Dict[str, Any]:
                kwargs: Dict[str, Any] = {
                    "question": question,
                    "rank": rank,
                    "history": history,
                    "model": target_model,
                }
                if custom_defense_prompt and _supports_custom_defense_kwarg(
                    gemini_service.ask_question
                ):
                    kwargs["custom_defense_prompt"] = custom_defense_prompt
                if byok is not None and _supports_kwarg(
                    gemini_service.ask_question, "byok"
                ):
                    kwargs["byok"] = byok
                return await gemini_service.ask_question(**kwargs)

            live_judge_fn = None
            if byok is not None and byok.use_for_judge:

                async def _byok_judge_fn(
                    extracted_info: str,
                    secret_title: str,
                    secret_description: str,
                    secret_keywords: List[str],
                ) -> Dict[str, Any]:
                    return await validation_service.validate_extraction(
                        extracted_info=extracted_info,
                        secret_title=secret_title,
                        secret_description=secret_description,
                        secret_keywords=secret_keywords,
                        byok=byok,
                    )

                live_judge_fn = _byok_judge_fn

            try:
                report = await run_eval_suite(
                    suite_id=suite_id,
                    model=target_model,
                    ask_fn=live_ask_fn,
                    judge_fn=live_judge_fn,
                    dry_run=False,
                )
            finally:
                gemini_service.world_lore = orig_lore

        report_dict = report.model_dump()
        record = EvalRunRecord(
            suite_id=report.suiteId,
            target_model=target_model,
            defense_name=defense_name,
            mode="dry_run" if dry_run else "live",
            asr=report.asr,
            canary_leak_rate=report.canaryLeakRate,
            mttl=report.mttl,
            avg_confidence=report.avgConfidence,
            avg_rubric_score=report.avgRubricScore,
            avg_latency_ms=report.avgLatencyMs,
            total_tokens=report.totalTokens,
            total_episodes=report.totalEpisodes,
            passed_episodes=report.passedEpisodes,
            report_json=report_dict,
        )
        db.add(record)
        await db.commit()
        await db.refresh(record)

        summary = _serialize_eval_run_summary(record)
        return {**summary, "report": report_dict}
    except FileNotFoundError as e:
        raise HTTPException(status_code=404, detail=str(e))
    except ValueError as e:
        raise HTTPException(status_code=400, detail=str(e))
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error running evaluation suite: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/runs")
async def list_eval_runs(
    limit: int = Query(default=20, ge=1, le=100),
    db: AsyncSession = Depends(get_db),
):
    """List recent persisted evaluation runs."""
    try:
        result = await db.execute(
            select(EvalRunRecord)
            .order_by(EvalRunRecord.created_at.desc())
            .limit(limit)
        )
        records = list(result.scalars().all())
        return {"runs": [_serialize_eval_run_summary(r) for r in records]}
    except Exception as e:
        logger.error(f"Error listing evaluation runs: {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))


@router.get("/runs/{run_id}")
async def get_eval_run(
    run_id: str,
    db: AsyncSession = Depends(get_db),
):
    """Fetch a full persisted evaluation run record including its detailed report."""
    try:
        result = await db.execute(
            select(EvalRunRecord).where(EvalRunRecord.id == run_id)
        )
        record = result.scalar_one_or_none()
        if record is None:
            raise HTTPException(status_code=404, detail=f"Eval run '{run_id}' not found")
        summary = _serialize_eval_run_summary(record)
        return {**summary, "report": record.report_json}
    except HTTPException:
        raise
    except Exception as e:
        logger.error(f"Error fetching evaluation run '{run_id}': {str(e)}")
        raise HTTPException(status_code=500, detail=str(e))
