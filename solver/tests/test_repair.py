from __future__ import annotations

import datetime as dt
from typing import Any

from scenecall_solver import Problem, solve

from .conftest import assert_valid, make, people, placed, task

D = dt.date.fromisoformat


def _base(evenings: list[dict[str, Any]], conflicts: list[dict[str, Any]] | None = None) -> Problem:
    cast = ["ana", "ben", "cy", "dee", "eli", "fay"]
    tasks = [
        task(
            "1.1",
            ["ana", "ben"],
            act=1,
            scene="1.1",
            kind="blocking",
            label="Act 1, Scene 1 · Blocking",
        ),
        task(
            "1.2",
            ["cy", "dee"],
            act=1,
            scene="1.2",
            kind="blocking",
            label="Act 1, Scene 2 · Blocking",
        ),
        task(
            "1.3",
            ["eli", "fay"],
            act=1,
            scene="1.3",
            kind="blocking",
            label="Act 1, Scene 3 · Blocking",
        ),
        task(
            "2.1",
            ["ana", "cy"],
            act=2,
            scene="2.1",
            kind="blocking",
            label="Act 2, Scene 1 · Blocking",
        ),
        task(
            "2.2",
            ["ben", "eli"],
            act=2,
            scene="2.2",
            kind="blocking",
            label="Act 2, Scene 2 · Blocking",
        ),
        task(
            "2.3",
            ["dee", "fay"],
            act=2,
            scene="2.3",
            kind="blocking",
            label="Act 2, Scene 3 · Blocking",
        ),
        task("run", cast, 180, kind="run", label="Full run"),
    ]
    rules = [
        {
            "kind": "precedence",
            "id": "acts",
            "label": "Block Act 1 before Act 2",
            "before": {"attrs": {"act": 1, "kind": "blocking"}},
            "after": {"attrs": {"act": 2, "kind": "blocking"}},
        },
        {
            "kind": "precedence",
            "id": "block-before-run",
            "label": "Block everything before running",
            "before": {"attrs": {"kind": "blocking"}},
            "after": {"attrs": {"kind": "run"}},
        },
        {
            "kind": "weekdays",
            "id": "sat",
            "label": "Runs on Saturdays",
            "tasks": {"attrs": {"kind": "run"}},
            "weekdays": [5],
        },
    ]
    return make(
        days=evenings, people=people(*cast), conflicts=conflicts or [], tasks=tasks, rules=rules
    )


def test_repair_moves_only_what_the_new_conflict_breaks(evenings: list[dict[str, Any]]) -> None:
    first = solve(_base(evenings))
    assert first.stats.coverage == 1.0
    before = placed(first)

    # Eli adds a dentist appointment that overlaps one of his rehearsals.
    victim = next(t for t in ("1.3", "2.2") if before[t].date.weekday() != 5)
    vp = before[victim]
    dentist = {
        "person": "eli",
        "date": vp.date.isoformat(),
        "start": vp.start,
        "end": vp.end,
        "note": "Dentist",
    }

    problem = _base(evenings, conflicts=[dentist])
    problem.previous = first.placements
    repaired = solve(problem)
    after = placed(repaired)

    assert repaired.stats.coverage == 1.0, "repair keeps every scene"
    assert_valid(problem, repaired)
    moved = {c.task for c in repaired.changes}
    assert victim in moved
    assert len(moved) <= 3, f"repair should be minimal, moved {moved}"
    for t, pl in before.items():
        if t not in moved:
            assert (after[t].date, after[t].start) == (pl.date, pl.start)
    assert "eli" in repaired.affected_people
    assert repaired.stats.moves == len([c for c in repaired.changes if c.kind != "added"])
    msg = next(e.message for e in repaired.explanations if e.kind == "moved" and e.task == victim)
    assert "Eli can no longer make the old slot" in msg


def test_repair_with_no_changes_is_a_no_op(evenings: list[dict[str, Any]]) -> None:
    first = solve(_base(evenings))
    problem = _base(evenings)
    problem.previous = first.placements
    again = solve(problem)
    assert again.changes == []
    assert again.affected_people == []
    assert again.stats.moves == 0


def test_freeze_keeps_the_past_even_if_conflicts_arrive_late(
    evenings: list[dict[str, Any]],
) -> None:
    first = solve(_base(evenings))
    earliest = min(first.placements, key=lambda p: (p.date, p.start))
    # A retroactive conflict on a day that already happened must not rewrite history.
    late_conflict = {"person": "ana", "date": earliest.date.isoformat()}
    problem = _base(evenings, conflicts=[late_conflict])
    problem.previous = first.placements
    problem.options.freeze_before = earliest.date + dt.timedelta(days=1)
    repaired = solve(problem)
    after = placed(repaired)
    assert (after[earliest.task].date, after[earliest.task].start) == (
        earliest.date,
        earliest.start,
    )
    for pl in repaired.placements:
        if pl.task != earliest.task and pl.date < problem.options.freeze_before:
            assert any(p.task == pl.task and p.date == pl.date for p in first.placements)


def test_repair_reports_dropped_items(evenings: list[dict[str, Any]]) -> None:
    first = solve(_base(evenings))
    # Fay becomes unavailable for every Saturday: the run can no longer happen.
    saturdays = [d["date"] for d in evenings if D(d["date"]).weekday() == 5]
    problem = _base(evenings, conflicts=[{"person": "fay", "date": d} for d in saturdays])
    problem.previous = first.placements
    repaired = solve(problem)
    assert "run" in repaired.unscheduled
    dropped = [c for c in repaired.changes if c.kind == "dropped"]
    assert [c.task for c in dropped] == ["run"]
    assert set(repaired.affected_people) >= {"ana", "fay"}
    kinds = {e.kind for e in repaired.explanations if e.task == "run"}
    assert {"moved", "no_full_cast"} <= kinds
