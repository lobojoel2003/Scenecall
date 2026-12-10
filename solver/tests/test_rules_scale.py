"""Rules over larger groups take the aggregated (max-end) code path."""

from __future__ import annotations

import datetime as dt
from typing import Any

from scenecall_solver import solve

from .conftest import assert_valid, day, make, people, placed, task


def _days(n: int, spaces: int = 1) -> list[dict[str, Any]]:
    start = dt.date(2027, 2, 1)
    return [day((start + dt.timedelta(days=i)).isoformat(), spaces=spaces) for i in range(n)]


def _acts(hard: bool, conflicts: list[dict[str, Any]] | None = None) -> Any:
    cast = [f"p{i}" for i in range(10)]
    tasks = [task(f"a1-{i}", [cast[i]], 60, act=1, kind="blocking") for i in range(5)]
    tasks += [task(f"a2-{i}", [cast[5 + i]], 60, act=2, kind="blocking") for i in range(5)]
    rule = {
        "kind": "precedence",
        "id": "acts",
        "label": "Block Act 1 before Act 2",
        "hard": hard,
        "weight": 1,
        "before": {"attrs": {"act": 1}},
        "after": {"attrs": {"act": 2}},
    }
    return make(
        days=_days(6, spaces=5),
        people=people(*cast),
        conflicts=conflicts or [],
        tasks=tasks,
        rules=[rule],
    )


def test_aggregated_hard_precedence() -> None:
    p = _acts(hard=True)
    s = solve(p)
    pl = placed(s)
    assert len(pl) == 10
    last_act1 = max((pl[f"a1-{i}"].date, pl[f"a1-{i}"].end) for i in range(5))
    for i in range(5):
        assert (pl[f"a2-{i}"].date, pl[f"a2-{i}"].start) >= last_act1
    assert_valid(p, s)


def test_aggregated_soft_precedence_bends_for_coverage() -> None:
    # p5 (Act 2) can only come on the first day; p0 (Act 1) only on the last.
    dates = [d["date"] for d in _days(6)]
    conflicts = [{"person": "p5", "date": d} for d in dates[1:]]
    conflicts += [{"person": "p0", "date": d} for d in dates[:-1]]
    soft = solve(_acts(hard=False, conflicts=conflicts))
    assert soft.stats.tasks_scheduled == 10
    assert soft.stats.soft_violations >= 1
    assert any(e.kind == "rule_bent" and e.task == "a2-0" for e in soft.explanations)

    hard = solve(_acts(hard=True, conflicts=conflicts))
    assert hard.stats.tasks_scheduled == 9  # one of the two has to go
    assert len(hard.unscheduled) == 1
    dropped = next(e for e in hard.explanations if e.task == hard.unscheduled[0])
    assert "Block Act 1 before Act 2" in dropped.message


def test_soft_daily_cap_bends_and_counts() -> None:
    rule = {
        "kind": "max_person_minutes",
        "id": "cap",
        "label": "Max 1 hour a day",
        "minutes": 60,
        "hard": False,
    }
    p = make(
        days=[day("2027-01-11")],
        people=people("ana"),
        tasks=[task("a", ["ana"]), task("b", ["ana"])],
        rules=[rule],
    )
    s = solve(p)
    assert s.stats.tasks_scheduled == 2
    assert s.stats.soft_violations == 1
    assert any(e.kind == "rule_bent" and "Max 1 hour a day" in e.message for e in s.explanations)


def test_soft_window_rule() -> None:
    rule = {
        "kind": "window",
        "id": "late",
        "label": "Runs in the last week",
        "tasks": {"attrs": {"kind": "run"}},
        "not_before": "2027-02-05",
        "hard": False,
    }
    dates = [d["date"] for d in _days(6)]
    p = make(
        days=_days(6),
        people=people("ana"),
        conflicts=[{"person": "ana", "date": d} for d in dates[3:]],
        tasks=[task("run", ["ana"], 120, kind="run")],
        rules=[rule],
    )
    s = solve(p)
    assert s.stats.tasks_scheduled == 1
    assert s.stats.soft_violations == 1


def test_selector_lists_and_ids() -> None:
    rule = {
        "kind": "weekdays",
        "id": "w",
        "label": "Music and choreo on Mondays",
        "tasks": {"attrs": {"kind": ["music", "choreography"]}},
        "weekdays": [0],
    }
    only = {
        "kind": "window",
        "id": "x",
        "label": "x by id",
        "tasks": {"ids": ["b"]},
        "not_after": "2027-02-02",
    }
    p = make(
        days=_days(7),
        people=people("ana", "ben"),
        tasks=[
            task("m", ["ana"], kind="music"),
            task("c", ["ben"], kind="choreography"),
            task("b", ["ana"], kind="blocking"),
        ],
        rules=[rule, only],
    )
    s = solve(p)
    pl = placed(s)
    assert pl["m"].date.weekday() == 0 and pl["c"].date.weekday() == 0
    assert pl["b"].date <= dt.date(2027, 2, 2)
