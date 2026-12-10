"""Input and output schema for the Scenecall solver.

The schema is deliberately generic. A *task* is anything that needs a set of
people in a room for a number of minutes: a scene blocking session, a music
call, a choir sectional or a dance class. Theatre vocabulary (acts, scenes,
blocking, choreography) lives in ``Task.attrs`` and in rule selectors, so the
same solver can schedule choirs, dance studios or anything with a cast and a
calendar.

Times are minutes after midnight on the given date. ``Problem`` is the request
and ``Solution`` the response of :func:`scenecall_solver.solve`.
"""

from __future__ import annotations

import datetime as dt
from typing import Annotated, Literal

from pydantic import BaseModel, ConfigDict, Field, field_validator, model_validator

AttrValue = str | int
Minute = Annotated[int, Field(ge=0, le=24 * 60)]


class _Model(BaseModel):
    model_config = ConfigDict(extra="forbid", frozen=False)


class Day(_Model):
    """A rehearsal day: one window of time in which tasks may be scheduled."""

    date: dt.date
    start: Minute = Field(description="Minutes after midnight when the room opens.")
    end: Minute = Field(description="Minutes after midnight when the room closes.")
    spaces: int = Field(default=1, ge=1, le=20, description="Rooms usable in parallel.")
    label: str | None = None

    @model_validator(mode="after")
    def _check_window(self) -> Day:
        if self.end <= self.start:
            raise ValueError(f"day {self.date}: end must be after start")
        return self


class Person(_Model):
    id: str = Field(min_length=1)
    name: str = Field(min_length=1)


class Conflict(_Model):
    """A period in which a person cannot rehearse. Omit ``start``/``end`` for all day."""

    person: str
    date: dt.date
    start: Minute | None = None
    end: Minute | None = None
    note: str | None = None

    @model_validator(mode="after")
    def _check_window(self) -> Conflict:
        if (self.start is None) != (self.end is None):
            raise ValueError("conflict needs both start and end, or neither (all day)")
        if self.start is not None and self.end is not None and self.end <= self.start:
            raise ValueError(f"conflict for {self.person} on {self.date}: end must be after start")
        return self

    @property
    def all_day(self) -> bool:
        return self.start is None


class Placement(_Model):
    task: str
    date: dt.date
    start: Minute
    end: Minute
    space: int = 0


class Task(_Model):
    id: str = Field(min_length=1)
    label: str
    duration: int = Field(gt=0, le=24 * 60, description="Length in minutes.")
    people: list[str] = Field(description="Everyone who must be present (cast and staff).")
    attrs: dict[str, AttrValue] = Field(
        default_factory=dict,
        description="Free-form attributes used by rule selectors, e.g. act, scene, kind.",
    )
    weight: int = Field(default=1, ge=1, le=1000, description="Relative value of scheduling it.")
    requires: list[str] = Field(
        default_factory=list,
        description="Tasks that must be scheduled, and finish, before this one.",
    )
    pinned: Placement | None = Field(
        default=None, description="Lock the task to this slot (the stage manager's call)."
    )

    @field_validator("people")
    @classmethod
    def _unique_people(cls, v: list[str]) -> list[str]:
        return list(dict.fromkeys(v))


class Selector(_Model):
    """Matches tasks whose ``attrs`` contain every given key/value.

    A list value matches any of its members. ``ids`` restricts to explicit task ids.
    An empty selector matches every task.
    """

    attrs: dict[str, AttrValue | list[AttrValue]] = Field(default_factory=dict)
    ids: list[str] | None = None

    def matches(self, task: Task) -> bool:
        if self.ids is not None and task.id not in self.ids:
            return False
        for key, want in self.attrs.items():
            have = task.attrs.get(key)
            if have is None:
                return False
            if isinstance(want, list):
                if not any(_eq(have, w) for w in want):
                    return False
            elif not _eq(have, want):
                return False
        return True


def _eq(a: AttrValue, b: AttrValue) -> bool:
    return str(a) == str(b)


class _Rule(_Model):
    id: str = Field(min_length=1)
    label: str
    hard: bool = True
    weight: int = Field(default=5, ge=1, le=1000, description="Penalty per violation when soft.")


class PrecedenceRule(_Rule):
    """Every matching ``before`` task finishes before any matching ``after`` task starts.

    With ``same=["scene"]`` the rule applies within each scene separately (music
    before choreography for each scene); with ``same=[]`` it applies globally
    (all Act 1 blocking before any Act 2 blocking).
    """

    kind: Literal["precedence"] = "precedence"
    before: Selector
    after: Selector
    same: list[str] = Field(default_factory=list)


class WeekdayRule(_Rule):
    """Matching tasks may only be scheduled on these weekdays (0 = Monday ... 6 = Sunday)."""

    kind: Literal["weekdays"] = "weekdays"
    tasks: Selector
    weekdays: list[Annotated[int, Field(ge=0, le=6)]] = Field(min_length=1)


class WindowRule(_Rule):
    """Matching tasks may only be scheduled on or after ``not_before`` and on or before ``not_after``."""

    kind: Literal["window"] = "window"
    tasks: Selector
    not_before: dt.date | None = None
    not_after: dt.date | None = None


class MaxPersonMinutesRule(_Rule):
    """Nobody is called for more than ``minutes`` of work on one day."""

    kind: Literal["max_person_minutes"] = "max_person_minutes"
    minutes: int = Field(gt=0, le=24 * 60)
    people: list[str] | None = Field(default=None, description="Limit to these people.")


Rule = Annotated[
    PrecedenceRule | WeekdayRule | WindowRule | MaxPersonMinutesRule,
    Field(discriminator="kind"),
]


class Options(_Model):
    granularity: int = Field(default=15, ge=1, le=120, description="Start times snap to this.")
    time_limit: float = Field(default=10.0, gt=0, le=600, description="Seconds of solver time.")
    workers: int = Field(default=8, ge=1, le=64)
    seed: int = 0
    freeze_before: dt.date | None = Field(
        default=None,
        description="Repair mode: placements before this date already happened and stay put; "
        "no new work is scheduled before it.",
    )
    idle_weight: int = Field(
        default=1, ge=0, le=100, description="Penalty per idle slot per person."
    )
    move_weight: int = Field(
        default=40, ge=0, le=10_000, description="Penalty for moving a task to another day."
    )
    shift_weight: int = Field(
        default=10, ge=0, le=10_000, description="Penalty for a new start time, same day."
    )
    early_weight: int = Field(
        default=2, ge=0, le=1000, description="Small pull towards earlier days (front-loads work)."
    )
    gap_limit: float = Field(
        default=0.05,
        ge=0,
        le=1,
        description="Phase 2 (idle time, moves, bent rules) stops once proven within this relative "
        "gap of the best possible. Coverage is always solved to optimality when time allows.",
    )
    late_threshold_days: int = Field(
        default=7, ge=0, description="Explain tasks whose full cast arrives this many days late."
    )


class Problem(_Model):
    version: Literal[1] = 1
    days: list[Day]
    people: list[Person]
    conflicts: list[Conflict] = Field(default_factory=list)
    tasks: list[Task]
    rules: list[Rule] = Field(default_factory=list)
    previous: list[Placement] | None = Field(
        default=None,
        description="The published schedule. When given, the solver repairs it with as few moves as possible.",
    )
    options: Options = Field(default_factory=Options)

    @model_validator(mode="after")
    def _check_refs(self) -> Problem:
        people = {p.id for p in self.people}
        if len(people) != len(self.people):
            raise ValueError("person ids must be unique")
        task_ids = {t.id for t in self.tasks}
        if len(task_ids) != len(self.tasks):
            raise ValueError("task ids must be unique")
        dates = [d.date for d in self.days]
        if len(set(dates)) != len(dates):
            raise ValueError("only one rehearsal window per date is supported")
        for t in self.tasks:
            missing = [p for p in t.people if p not in people]
            if missing:
                raise ValueError(f"task {t.id} references unknown people: {missing}")
            unknown = [r for r in t.requires if r not in task_ids]
            if unknown:
                raise ValueError(f"task {t.id} requires unknown tasks: {unknown}")
        for c in self.conflicts:
            if c.person not in people:
                raise ValueError(f"conflict references unknown person {c.person!r}")
        rule_ids = [r.id for r in self.rules]
        if len(set(rule_ids)) != len(rule_ids):
            raise ValueError("rule ids must be unique")
        return self


# --------------------------------------------------------------------------- output

Severity = Literal["info", "warning", "critical"]
ExplanationKind = Literal[
    "no_full_cast",
    "late_full_cast",
    "dropped",
    "delayed_by_rule",
    "rule_bent",
    "moved",
    "pin_released",
    "pin_conflict",
]


class Explanation(_Model):
    kind: ExplanationKind
    severity: Severity
    message: str
    task: str | None = None
    rule: str | None = None
    date: dt.date | None = None
    people: list[str] = Field(default_factory=list)


class Change(_Model):
    task: str
    before: Placement | None
    after: Placement | None
    kind: Literal["moved", "retimed", "added", "dropped"]


class Call(_Model):
    """One person's call for one day."""

    person: str
    date: dt.date
    call: Minute
    release: Minute
    tasks: list[str]
    idle: int = Field(description="Minutes called but not working.")


class Stats(_Model):
    tasks_total: int
    tasks_scheduled: int
    minutes_total: int
    minutes_scheduled: int
    coverage: float = Field(description="Weighted share of tasks scheduled with full cast.")
    coverage_optimal: bool = Field(
        default=False, description="True when no schedule could rehearse more with full cast."
    )
    gap: float | None = Field(
        default=None,
        description="Remaining relative gap of the phase-2 objective (0 = proven best).",
    )
    moves: int = 0
    soft_violations: int = 0
    idle_minutes: int = 0
    wall_time: float = 0.0
    objective: float | None = None
    bound: float | None = None


SolveStatus = Literal["optimal", "feasible", "infeasible", "model_invalid", "unknown"]


class Solution(_Model):
    status: SolveStatus
    placements: list[Placement]
    unscheduled: list[str]
    explanations: list[Explanation]
    changes: list[Change] = Field(default_factory=list)
    affected_people: list[str] = Field(default_factory=list)
    calls: list[Call] = Field(default_factory=list)
    stats: Stats
    solver: str = "cp-sat"
    solver_version: str = ""
