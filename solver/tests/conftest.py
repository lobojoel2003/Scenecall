from __future__ import annotations

import datetime as dt
from typing import Any

import pytest

from scenecall_solver import Problem, Solution

EVENING = (19 * 60, 22 * 60)
SATURDAY = (10 * 60, 16 * 60)


def day(date: str, window: tuple[int, int] = EVENING, spaces: int = 1) -> dict[str, Any]:
    return {"date": date, "start": window[0], "end": window[1], "spaces": spaces}


def task(
    tid: str,
    people: list[str],
    duration: int = 60,
    **attrs: Any,
) -> dict[str, Any]:
    label = attrs.pop("label", tid)
    return {"id": tid, "label": label, "duration": duration, "people": people, "attrs": attrs}


def people(*ids: str) -> list[dict[str, str]]:
    return [{"id": i, "name": i.title()} for i in ids]


def make(**kwargs: Any) -> Problem:
    kwargs.setdefault("options", {})
    kwargs["options"].setdefault("time_limit", 5)
    kwargs["options"].setdefault("workers", 4)
    return Problem.model_validate(kwargs)


def placed(solution: Solution) -> dict[str, Any]:
    return {p.task: p for p in solution.placements}


def assert_valid(problem: Problem, solution: Solution) -> None:
    """Independent checker: every placement has its full cast, fits its day, no double booking."""
    days = {d.date: d for d in problem.days}
    tasks = {t.id: t for t in problem.tasks}
    for pl in solution.placements:
        d = days[pl.date]
        t = tasks[pl.task]
        assert d.start <= pl.start and pl.end <= d.end, pl
        assert pl.end - pl.start == t.duration
        for c in problem.conflicts:
            if c.person in t.people and c.date == pl.date:
                if c.start is None or c.end is None:
                    raise AssertionError(f"{pl.task} placed on {c.person}'s all-day conflict")
                assert not (pl.start < c.end and c.start < pl.end), (pl, c)
    by_date: dict[dt.date, list[Any]] = {}
    for pl in solution.placements:
        by_date.setdefault(pl.date, []).append(pl)
    for date, items in by_date.items():
        for i, a in enumerate(items):
            for b in items[i + 1 :]:
                if a.start < b.end and b.start < a.end:
                    shared = set(tasks[a.task].people) & set(tasks[b.task].people)
                    assert not shared, f"{a.task} and {b.task} share {shared} on {date}"
                    assert a.space != b.space, f"{a.task} and {b.task} share a room"


@pytest.fixture
def evenings() -> list[dict[str, Any]]:
    # Mon 11 Jan 2027 .. Sat 23 Jan 2027, Mon/Tue/Thu evenings + Saturdays
    out = []
    start = dt.date(2027, 1, 11)
    for i in range(14):
        d = start + dt.timedelta(days=i)
        if d.weekday() in (0, 1, 3):
            out.append(day(d.isoformat()))
        elif d.weekday() == 5:
            out.append(day(d.isoformat(), SATURDAY))
    return out
