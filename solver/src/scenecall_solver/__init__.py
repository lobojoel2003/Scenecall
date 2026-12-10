"""Scenecall solver: rehearsal schedules with OR-Tools CP-SAT.

>>> from scenecall_solver import Problem, solve
>>> solution = solve(Problem.model_validate(data))  # doctest: +SKIP
"""

from ._version import __version__
from .model import (
    Call,
    Change,
    Conflict,
    Day,
    Explanation,
    MaxPersonMinutesRule,
    Options,
    Person,
    Placement,
    PrecedenceRule,
    Problem,
    Rule,
    Selector,
    Solution,
    Stats,
    Task,
    WeekdayRule,
    WindowRule,
)
from .solve import solve

__all__ = [
    "Call",
    "Change",
    "Conflict",
    "Day",
    "Explanation",
    "MaxPersonMinutesRule",
    "Options",
    "Person",
    "Placement",
    "PrecedenceRule",
    "Problem",
    "Rule",
    "Selector",
    "Solution",
    "Stats",
    "Task",
    "WeekdayRule",
    "WindowRule",
    "__version__",
    "solve",
]
