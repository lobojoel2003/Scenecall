"""Command line entry point: ``scenecall-solve problem.json``."""

from __future__ import annotations

import argparse
import json
import sys
from pathlib import Path

from .buildinfo import build_info
from .explain import fmt_date, fmt_time
from .model import Problem, Solution
from .solve import solve


def _summary(problem: Problem, solution: Solution) -> str:
    labels = {t.id: t.label for t in problem.tasks}
    lines = [
        f"Status: {solution.status}  ·  {solution.stats.tasks_scheduled}/{solution.stats.tasks_total} "
        f"items with full cast ({solution.stats.coverage:.0%})  ·  {solution.stats.wall_time:.2f}s",
        "",
    ]
    current = None
    for pl in solution.placements:
        if pl.date != current:
            current = pl.date
            lines.append(fmt_date(pl.date))
        room = f" [room {pl.space + 1}]" if pl.space else ""
        lines.append(f"  {fmt_time(pl.start):>8} - {fmt_time(pl.end):<8} {labels[pl.task]}{room}")
    if solution.explanations:
        lines += ["", "Trade-offs:"]
        icon = {"critical": "✖", "warning": "!", "info": "·"}
        lines += [f"  {icon[e.severity]} {e.message}" for e in solution.explanations]
    return "\n".join(lines)


def main(argv: list[str] | None = None) -> int:
    parser = argparse.ArgumentParser(
        prog="scenecall-solve",
        description="Solve or repair a rehearsal schedule with OR-Tools CP-SAT.",
    )
    parser.add_argument("problem", nargs="?", help="Problem JSON file (default: stdin)")
    parser.add_argument("-o", "--output", help="Write the solution JSON here")
    parser.add_argument("--time-limit", type=float, help="Override options.time_limit (seconds)")
    parser.add_argument(
        "--json", action="store_true", help="Print solution JSON instead of a summary"
    )
    parser.add_argument(
        "--schema", action="store_true", help="Print the problem JSON schema and exit"
    )
    parser.add_argument("--version", action="store_true", help="Print version and exit")
    args = parser.parse_args(argv)

    if args.version:
        info = build_info()
        print(f"scenecall-solver {info['full_version']} (OR-Tools {info['ortools']})")
        return 0
    if args.schema:
        print(json.dumps(Problem.model_json_schema(), indent=2))
        return 0

    raw = Path(args.problem).read_text() if args.problem else sys.stdin.read()
    problem = Problem.model_validate_json(raw)
    if args.time_limit:
        problem.options.time_limit = args.time_limit
    solution = solve(problem)
    payload = solution.model_dump_json(indent=2)
    if args.output:
        Path(args.output).write_text(payload + "\n")
    if args.json:
        print(payload)
    else:
        print(_summary(problem, solution))
    return 0 if solution.status in ("optimal", "feasible") else 2


if __name__ == "__main__":  # pragma: no cover
    sys.exit(main())
