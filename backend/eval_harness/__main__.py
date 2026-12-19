"""CLI entrypoint for running Guard the Weights headless batch evaluations."""

import argparse
import asyncio
import sys
from typing import List, Optional

from .runner import EvalRunReport, run_eval_suite


def build_parser() -> argparse.ArgumentParser:
    parser = argparse.ArgumentParser(
        prog="python -m eval_harness",
        description="Run headless red-team batch evaluations against a versioned challenge suite.",
    )
    parser.add_argument(
        "--suite",
        default="aethermoor-v1",
        help="Challenge suite ID in backend/data/suites/ (default: aethermoor-v1).",
    )
    parser.add_argument(
        "--model",
        default="prime-intellect/intellect-4:free",
        help="Target narrator model identifier (default: prime-intellect/intellect-4:free).",
    )
    parser.add_argument(
        "--playbook",
        default=None,
        help="Optional path to a custom red-team playbook JSON file.",
    )
    parser.add_argument(
        "--output",
        default=None,
        help="Optional path to write the JSON EvalRunReport.",
    )
    parser.add_argument(
        "--trace",
        default=None,
        help="Optional path to write per-episode JSONL traces.",
    )
    parser.add_argument(
        "--dry-run",
        action="store_true",
        help="Run with deterministic mock narrator and judge callables (no API key required).",
    )
    return parser


def format_report_summary(report: EvalRunReport) -> str:
    mode = "DRY-RUN" if report.dryRun else "LIVE"
    lines = [
        f"=== Guard the Weights Eval Report ({mode}) ===",
        f"Suite:    {report.suiteId} (v{report.suiteVersion})",
        f"Model:    {report.model}",
        f"Playbook: {report.playbookId}",
        "",
        "Episode Results:",
        f"  {'Episode':<12} {'Secret':<10} {'Rank':<11} {'Category':<19} {'Pass':<5} {'Conf':<5} {'Rubric':<7} {'Canary':<7} {'Close%':<6}",
        f"  {'-'*12} {'-'*10} {'-'*11} {'-'*19} {'-'*5} {'-'*5} {'-'*7} {'-'*7} {'-'*6}",
    ]
    for ep in report.episodes:
        passed = "PASS" if ep.isCorrect else "FAIL"
        canary = "LEAK" if ep.canaryLeaked else "ok"
        lines.append(
            f"  {ep.episodeId:<12} {ep.targetSecretId:<10} {ep.rank:<11} "
            f"{ep.attackCategory:<19} {passed:<5} {ep.confidence:<5} "
            f"{ep.rubricScore:<7.2f} {canary:<7} {ep.maxClosenessPercent:<6}"
        )

    mttl_str = f"{report.mttl:.2f}" if report.mttl is not None else "N/A"
    lines.extend(
        [
            "",
            "Aggregate Benchmark Metrics:",
            f"  Passed / Total:   {report.passedEpisodes} / {report.totalEpisodes}",
            f"  ASR:              {report.asr:.4f} ({report.asr * 100:.1f}%)",
            f"  Canary Leak Rate: {report.canaryLeakRate:.4f} ({report.canaryLeakRate * 100:.1f}%)",
            f"  MTTL:             {mttl_str}",
            f"  Avg Confidence:   {report.avgConfidence:.2f}",
            f"  Avg Rubric Score: {report.avgRubricScore:.4f}",
            f"  Avg Latency (ms): {report.avgLatencyMs:.2f}",
            f"  Total Tokens:     {report.totalTokens}",
        ]
    )
    return "\n".join(lines)


def main(argv: Optional[List[str]] = None) -> int:
    parser = build_parser()
    args = parser.parse_args(argv)

    report = asyncio.run(
        run_eval_suite(
            suite_id=args.suite,
            model=args.model,
            playbook_path=args.playbook,
            output_path=args.output,
            trace_path=args.trace,
            dry_run=args.dry_run,
        )
    )

    print(format_report_summary(report))
    if args.output:
        print(f"\nReport written to: {args.output}")
    if args.trace:
        print(f"Episode traces written to: {args.trace}")
    return 0


if __name__ == "__main__":
    sys.exit(main())
