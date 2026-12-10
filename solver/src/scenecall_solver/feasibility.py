"""Who can be where, when.

Before building the CP-SAT model we work out, for every task and rehearsal day,
the start times at which the whole cast of the task is free. Those start times
become the domain of the task's start variable, so conflicts never enter the
model as constraints, and the same data feeds the explanations ("cannot have its
full cast until 4 March").
"""

from __future__ import annotations

import datetime as dt
from collections import defaultdict
from collections.abc import Iterable
from dataclasses import dataclass, field

from .model import Day, Problem, Task, WeekdayRule, WindowRule

Interval = tuple[int, int]
DAY_MINUTES = 24 * 60


def merge(intervals: Iterable[Interval]) -> list[Interval]:
    """Merge overlapping or touching half-open intervals."""
    out: list[Interval] = []
    for a, b in sorted(intervals):
        if out and a <= out[-1][1]:
            out[-1] = (out[-1][0], max(out[-1][1], b))
        else:
            out.append((a, b))
    return out


def overlaps(a: Interval, b: Interval) -> bool:
    return a[0] < b[1] and b[0] < a[1]


@dataclass
class DayCheck:
    """Result of checking one task against one day."""

    starts: list[int] = field(default_factory=list)
    """Grid start minutes at which every person is free."""
    missing: list[str] = field(default_factory=list)
    """Smallest set of people who would be absent at the best start (empty if ``starts``)."""
    allowed: bool = True
    """False if a hard weekday or window rule excludes the day for this task."""


class Availability:
    def __init__(self, problem: Problem) -> None:
        self.problem = problem
        self.granularity = problem.options.granularity
        busy: dict[tuple[str, dt.date], list[Interval]] = defaultdict(list)
        for c in problem.conflicts:
            if c.start is None or c.end is None:
                busy[(c.person, c.date)].append((0, DAY_MINUTES))
            else:
                busy[(c.person, c.date)].append((c.start, c.end))
        self.busy: dict[tuple[str, dt.date], list[Interval]] = {
            k: merge(v) for k, v in busy.items()
        }

    def busy_on(self, person: str, date: dt.date) -> list[Interval]:
        return self.busy.get((person, date), [])

    def is_free(self, person: str, date: dt.date, window: Interval) -> bool:
        return not any(overlaps(window, b) for b in self.busy_on(person, date))

    def grid(self, day: Day, duration: int) -> list[int]:
        g = self.granularity
        return list(range(day.start, day.end - duration + 1, g))

    def check(self, task: Task, day: Day) -> DayCheck:
        grid = self.grid(day, task.duration)
        if not grid:
            return DayCheck(starts=[], missing=[], allowed=True)
        starts: list[int] = []
        best_missing: list[str] | None = None
        for s in grid:
            window = (s, s + task.duration)
            absent = [p for p in task.people if not self.is_free(p, day.date, window)]
            if not absent:
                starts.append(s)
            elif best_missing is None or len(absent) < len(best_missing):
                best_missing = absent
        return DayCheck(starts=starts, missing=[] if starts else (best_missing or []))


def hard_day_filter(problem: Problem, task: Task, day: Day) -> bool:
    """True if no hard weekday/window rule forbids ``task`` on ``day``."""
    for rule in problem.rules:
        if not rule.hard:
            continue
        if isinstance(rule, WeekdayRule) and rule.tasks.matches(task):
            if day.date.weekday() not in rule.weekdays:
                return False
        elif isinstance(rule, WindowRule) and rule.tasks.matches(task):
            if rule.not_before and day.date < rule.not_before:
                return False
            if rule.not_after and day.date > rule.not_after:
                return False
    return True


@dataclass
class TaskAvailability:
    task: Task
    by_day: dict[int, DayCheck]
    """Day index -> check result, for every day the task could conceivably use."""

    @property
    def full_cast_days(self) -> list[int]:
        return [i for i, c in self.by_day.items() if c.allowed and c.starts]

    @property
    def allowed_days(self) -> list[int]:
        return [i for i, c in self.by_day.items() if c.allowed]


def analyse(problem: Problem, days: list[Day]) -> dict[str, TaskAvailability]:
    """Check every task against every day. ``days`` must be sorted by date."""
    avail = Availability(problem)
    out: dict[str, TaskAvailability] = {}
    for task in problem.tasks:
        by_day: dict[int, DayCheck] = {}
        for i, day in enumerate(days):
            check = avail.check(task, day)
            check.allowed = hard_day_filter(problem, task, day) and bool(
                avail.grid(day, task.duration)
            )
            by_day[i] = check
        out[task.id] = TaskAvailability(task=task, by_day=by_day)
    return out
