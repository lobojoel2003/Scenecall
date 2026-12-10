"""The CP-SAT model.

Every task gets, for each rehearsal day on which its full cast is free, an
optional interval whose start domain is exactly the free start times. A task is
scheduled when one of those intervals is present. The solve runs in two phases:

1. maximise the weighted number of tasks scheduled with everyone present;
2. holding that coverage, minimise moves from the previous schedule (repair
   mode), soft-rule violations and the time people sit idle between calls.

Rooms are a cumulative resource per day; people are a no-overlap resource per
day; director rules become precedence, weekday, window and daily-load
constraints.
"""

from __future__ import annotations

import datetime as dt
import time
from collections import defaultdict
from dataclasses import dataclass, field
from typing import Any

from ortools.sat.python import cp_model

from ._version import __version__ as _pkg_version
from .calls import compute_calls
from .explain import explain
from .feasibility import DAY_MINUTES, TaskAvailability, analyse, overlaps
from .model import (
    Change,
    Day,
    Explanation,
    MaxPersonMinutesRule,
    Placement,
    PrecedenceRule,
    Problem,
    Solution,
    SolveStatus,
    Stats,
    Task,
    WeekdayRule,
    WindowRule,
)

SOFT_RULE_UNIT = 60
"""A soft rule of weight 1 costs as much as one person sitting idle for an hour."""


@dataclass
class _Cand:
    day: int
    x: cp_model.IntVar
    start: cp_model.IntVar
    interval: cp_model.IntervalVar


@dataclass
class _TaskVars:
    task: Task
    present: cp_model.IntVar
    start: cp_model.IntVar
    end: cp_model.IntVar
    cands: dict[int, _Cand] = field(default_factory=dict)
    forced: bool = False


def _abs(day_index: int, minute: int) -> int:
    return day_index * DAY_MINUTES + minute


class _Builder:
    def __init__(self, problem: Problem) -> None:
        self.p = problem
        self.opts = problem.options
        self.days: list[Day] = sorted(problem.days, key=lambda d: d.date)
        self.day_index = {d.date: i for i, d in enumerate(self.days)}
        self.tasks = {t.id: t for t in problem.tasks}
        self.names = {p.id: p.name for p in problem.people}
        self.avail: dict[str, TaskAvailability] = analyse(problem, self.days)
        self.model = cp_model.CpModel()
        self.horizon = max(1, len(self.days)) * DAY_MINUTES
        self.vars: dict[str, _TaskVars] = {}
        self.forced: dict[str, Placement] = {}
        self.notes: list[Explanation] = []
        self.penalties: list[cp_model.LinearExprT] = []
        self.penalty_constant = 0
        self.soft_vars: list[tuple[Any, str, str | None]] = []
        self.idle_terms: list[cp_model.LinearExprT] = []
        self.stay: dict[str, tuple[cp_model.IntVar | None, cp_model.IntVar | None]] = {}

    # ------------------------------------------------------------------ forced
    def _collect_forced(self) -> None:
        """Frozen (already rehearsed) placements first, then the stage manager's pins."""
        candidates: list[tuple[Placement, str]] = []
        freeze = self.opts.freeze_before
        if self.p.previous and freeze:
            for pl in self.p.previous:
                if pl.task in self.tasks and pl.date < freeze and pl.date in self.day_index:
                    candidates.append((pl, "frozen"))
        frozen_ids = {pl.task for pl, _ in candidates}
        for t in self.p.tasks:
            if t.pinned and t.id not in frozen_ids:
                candidates.append((t.pinned.model_copy(update={"task": t.id}), "pinned"))

        kept: list[Placement] = []
        for pl, source in candidates:
            task = self.tasks[pl.task]
            reason = self._pin_problem(pl, task, kept)
            if reason and source == "pinned":
                self.notes.append(
                    Explanation(
                        kind="pin_released",
                        severity="warning",
                        task=task.id,
                        date=pl.date,
                        message=f"Unlocked {task.label}: {reason}.",
                    )
                )
                continue
            fixed_end = pl.start + task.duration
            pl = pl.model_copy(update={"end": fixed_end})
            kept.append(pl)
            self.forced[task.id] = pl
            if source == "pinned":
                absent = [p for p in task.people if not self._free(p, pl.date, (pl.start, pl.end))]
                if absent:
                    who = _names(absent, self.names)
                    self.notes.append(
                        Explanation(
                            kind="pin_conflict",
                            severity="warning",
                            task=task.id,
                            date=pl.date,
                            people=absent,
                            message=f"{task.label} is locked to {_fmt_date(pl.date)} but {who} "
                            f"{'is' if len(absent) == 1 else 'are'} unavailable.",
                        )
                    )

    def _free(self, person: str, date: dt.date, window: tuple[int, int]) -> bool:
        for c in self.p.conflicts:
            if c.person != person or c.date != date:
                continue
            if c.start is None or c.end is None:
                return False
            if overlaps(window, (c.start, c.end)):
                return False
        return True

    def _pin_problem(self, pl: Placement, task: Task, kept: list[Placement]) -> str | None:
        if pl.date not in self.day_index:
            return f"{_fmt_date(pl.date)} is not a rehearsal day"
        day = self.days[self.day_index[pl.date]]
        end = pl.start + task.duration
        if pl.start < day.start or end > day.end:
            return f"the slot falls outside rehearsal hours on {_fmt_date(pl.date)}"
        same_day = [
            k for k in kept if k.date == pl.date and overlaps((k.start, k.end), (pl.start, end))
        ]
        if len(same_day) >= day.spaces:
            return "it overlaps other locked items and there is no free room"
        for k in same_day:
            if set(self.tasks[k.task].people) & set(task.people):
                return f"it overlaps {self.tasks[k.task].label}, which shares cast"
        return None

    # ------------------------------------------------------------------ variables
    def _build_tasks(self) -> None:
        m = self.model
        freeze = self.opts.freeze_before
        for t in self.p.tasks:
            present = m.new_bool_var(f"present[{t.id}]")
            start = m.new_int_var(0, self.horizon, f"S[{t.id}]")
            end = m.new_int_var(0, self.horizon + DAY_MINUTES, f"E[{t.id}]")
            m.add(end == start + t.duration)
            tv = _TaskVars(task=t, present=present, start=start, end=end)
            self.vars[t.id] = tv

            options: dict[int, list[int]] = {}
            if t.id in self.forced:
                pl = self.forced[t.id]
                options[self.day_index[pl.date]] = [pl.start]
                tv.forced = True
            else:
                for di, check in self.avail[t.id].by_day.items():
                    if not check.allowed or not check.starts:
                        continue
                    if freeze and self.days[di].date < freeze:
                        continue
                    options[di] = check.starts

            for di, starts in options.items():
                x = m.new_bool_var(f"x[{t.id},{di}]")
                dom = cp_model.Domain.from_values([_abs(di, s) for s in starts])
                s = m.new_int_var_from_domain(dom, f"s[{t.id},{di}]")
                iv = m.new_optional_fixed_size_interval_var(s, t.duration, x, f"iv[{t.id},{di}]")
                m.add(start == s).only_enforce_if(x)
                tv.cands[di] = _Cand(day=di, x=x, start=s, interval=iv)

            if self.opts.early_weight and not tv.forced:
                self.penalties.extend(
                    self.opts.early_weight * di * c.x for di, c in tv.cands.items() if di
                )
            xs = [c.x for c in tv.cands.values()]
            if xs:
                m.add(sum(xs) == present)
            else:
                m.add(present == 0)
            m.add(start == 0).only_enforce_if(present.Not())
            if tv.forced:
                m.add(present == 1)

    def _resources(self) -> None:
        m = self.model
        by_day: dict[int, list[_Cand]] = defaultdict(list)
        by_person_day: dict[tuple[str, int], list[tuple[Task, _Cand]]] = defaultdict(list)
        for tv in self.vars.values():
            for di, c in tv.cands.items():
                by_day[di].append(c)
                for person in tv.task.people:
                    by_person_day[(person, di)].append((tv.task, c))
        for di, cands in by_day.items():
            spaces = self.days[di].spaces
            if len(cands) < 2:
                continue
            if spaces == 1:
                m.add_no_overlap([c.interval for c in cands])
            else:
                m.add_cumulative([c.interval for c in cands], [1] * len(cands), spaces)
        for (_person, di), items in by_person_day.items():
            if len(items) >= 2:
                m.add_no_overlap([c.interval for _, c in items])
            # idle time between a person's first call and last release on a day
            if len(items) >= 2 and self.opts.idle_weight > 0:
                day = self.days[di]
                lo, hi = _abs(di, day.start), _abs(di, day.end)
                first = m.new_int_var(lo, hi, "first")
                last = m.new_int_var(lo, hi, "last")
                m.add(last >= first)
                work = []
                for task, c in items:
                    m.add(first <= c.start).only_enforce_if(c.x)
                    m.add(last >= c.start + task.duration).only_enforce_if(c.x)
                    work.append(task.duration * c.x)
                # Idle time is never negative; saying so gives the solver a tight bound.
                idle = m.new_int_var(0, hi - lo, "idle")
                m.add(idle >= last - first - sum(work))
                self.idle_terms.append(idle)
        self._by_person_day = by_person_day

    def _requires(self) -> None:
        m = self.model
        for tv in self.vars.values():
            for rid in tv.task.requires:
                req = self.vars[rid]
                m.add_implication(tv.present, req.present)
                m.add(req.end <= tv.start).only_enforce_if(tv.present)

    # ------------------------------------------------------------------ rules
    def _rules(self) -> None:
        for rule in self.p.rules:
            if isinstance(rule, PrecedenceRule):
                self._precedence(rule)
            elif isinstance(rule, WeekdayRule | WindowRule):
                if not rule.hard:
                    self._soft_day_rule(rule)
            elif isinstance(rule, MaxPersonMinutesRule):
                self._max_minutes(rule)

    def _soft(self, rule_id: str, task_id: str | None, weight: int) -> cp_model.IntVar:
        v = self.model.new_bool_var(f"viol[{rule_id},{task_id}]")
        self.soft_vars.append((v, rule_id, task_id))
        self.penalties.append(weight * SOFT_RULE_UNIT * v)
        return v

    def _precedence(self, rule: PrecedenceRule) -> None:
        groups: dict[tuple[str, ...], tuple[list[_TaskVars], list[_TaskVars]]] = defaultdict(
            lambda: ([], [])
        )
        for tv in self.vars.values():
            t = tv.task
            if rule.same and any(k not in t.attrs for k in rule.same):
                continue
            key = tuple(str(t.attrs[k]) for k in rule.same)
            if rule.before.matches(t):
                groups[key][0].append(tv)
            if rule.after.matches(t):
                groups[key][1].append(tv)
        m = self.model
        for before, after in groups.values():
            before = [b for b in before if b.cands]
            after = [a for a in after if a.cands]
            if not before or not after:
                continue
            overlap = {b.task.id for b in before} & {a.task.id for a in after}
            if overlap or len(before) * len(after) <= 16:
                for a in before:
                    for b in after:
                        if a.task.id == b.task.id or (a.forced and b.forced):
                            continue
                        lits: list[Any] = [a.present, b.present]
                        if not rule.hard:
                            v = self._soft(rule.id, b.task.id, rule.weight)
                            lits.append(v.Not())
                        m.add(a.end <= b.start).only_enforce_if(lits)
                continue
            m_all = self._max_end(before, f"{rule.id}:all")
            free = [b for b in before if not b.forced]
            m_free = self._max_end(free, f"{rule.id}:free") if free else None
            for b in after:
                target = m_free if b.forced else m_all
                if target is None:
                    continue
                lits_b: list[Any] = [b.present]
                if not rule.hard:
                    v = self._soft(rule.id, b.task.id, rule.weight)
                    lits_b.append(v.Not())
                m.add(target <= b.start).only_enforce_if(lits_b)

    def _max_end(self, tvs: list[_TaskVars], name: str) -> cp_model.IntVar:
        m = self.model
        ends = []
        for tv in tvs:
            e = m.new_int_var(0, self.horizon + DAY_MINUTES, f"Eopt[{name},{tv.task.id}]")
            m.add(e == tv.end).only_enforce_if(tv.present)
            m.add(e == 0).only_enforce_if(tv.present.Not())
            ends.append(e)
        out = m.new_int_var(0, self.horizon + DAY_MINUTES, f"maxE[{name}]")
        m.add_max_equality(out, ends)
        return out

    def _soft_day_rule(self, rule: WeekdayRule | WindowRule) -> None:
        for tv in self.vars.values():
            if tv.forced or not rule.tasks.matches(tv.task):
                continue
            for di, c in tv.cands.items():
                date = self.days[di].date
                if isinstance(rule, WeekdayRule):
                    bad = date.weekday() not in rule.weekdays
                else:
                    bad = bool(
                        (rule.not_before and date < rule.not_before)
                        or (rule.not_after and date > rule.not_after)
                    )
                if bad:
                    v = self._soft(rule.id, tv.task.id, rule.weight)
                    self.model.add_implication(c.x, v)

    def _max_minutes(self, rule: MaxPersonMinutesRule) -> None:
        m = self.model
        g = self.opts.granularity
        for (person, di), items in self._by_person_day.items():
            if rule.people is not None and person not in rule.people:
                continue
            total = sum(task.duration * c.x for task, c in items)
            forced_minutes = sum(
                task.duration
                for task, _ in items
                if self.vars[task.id].forced and self.day_index[self.forced[task.id].date] == di
            )
            cap = max(rule.minutes, forced_minutes)
            if sum(task.duration for task, _ in items) <= cap:
                continue
            if rule.hard:
                m.add(total <= cap)
            else:
                over = m.new_int_var(0, DAY_MINUTES // g + 1, f"over[{rule.id},{person},{di}]")
                m.add(total - cap <= over * g)
                self.penalties.append(rule.weight * SOFT_RULE_UNIT * over)
                v = m.new_bool_var(f"viol[{rule.id},{person},{di}]")
                m.add(over == 0).only_enforce_if(v.Not())
                self.soft_vars.append((v, rule.id, None))

    # ------------------------------------------------------------------ repair
    def _moves(self) -> None:
        if not self.p.previous:
            return
        m = self.model
        mw = self.opts.move_weight * self.opts.granularity
        sw = self.opts.shift_weight * self.opts.granularity
        for pl in self.p.previous:
            tv = self.vars.get(pl.task)
            if tv is None or tv.forced:
                continue
            di = self.day_index.get(pl.date)
            cand = tv.cands.get(di) if di is not None else None
            if cand is None:
                self.penalty_constant += mw + sw
                self.stay[pl.task] = (None, None)
                continue
            same_time = m.new_bool_var(f"same_time[{pl.task}]")
            m.add_implication(same_time, cand.x)
            m.add(cand.start == _abs(cand.day, pl.start)).only_enforce_if(same_time)
            self.penalty_constant += mw + sw
            self.penalties.append(-mw * cand.x)
            self.penalties.append(-sw * same_time)
            self.stay[pl.task] = (cand.x, same_time)
            m.add_hint(cand.x, 1)
            m.add_hint(cand.start, _abs(cand.day, pl.start))

    # ------------------------------------------------------------------ build
    def build(self) -> None:
        self._collect_forced()
        self._build_tasks()
        self._resources()
        self._requires()
        self._rules()
        self._moves()
        # Typed as Any: OR-Tools' expression stubs and numpy's integer stubs disagree across
        # Python/numpy versions, and these are plain linear expressions either way.
        self.coverage: Any = sum(tv.task.weight * tv.present for tv in self.vars.values())
        idle: Any = sum(self.idle_terms) if self.idle_terms else 0
        penalties: Any = sum(self.penalties)
        self.secondary: Any = penalties + self.penalty_constant + self.opts.idle_weight * idle


def _status(code: Any) -> SolveStatus:
    if code == cp_model.OPTIMAL:
        return "optimal"
    if code == cp_model.FEASIBLE:
        return "feasible"
    if code == cp_model.INFEASIBLE:
        return "infeasible"
    if code == cp_model.MODEL_INVALID:
        return "model_invalid"
    return "unknown"


def _solver(problem: Problem, seconds: float) -> cp_model.CpSolver:
    s = cp_model.CpSolver()
    s.parameters.max_time_in_seconds = max(0.05, seconds)
    s.parameters.num_workers = problem.options.workers
    s.parameters.random_seed = problem.options.seed
    return s


def solve(problem: Problem) -> Solution:
    """Solve (or, with ``problem.previous``, repair) a rehearsal schedule."""
    started = time.perf_counter()
    b = _Builder(problem)
    b.build()
    m = b.model
    limit = problem.options.time_limit

    # Phase 1: coverage.
    m.maximize(b.coverage)
    s1 = _solver(problem, limit * 0.4)
    st1 = s1.solve(m)
    status1 = _status(st1)
    if status1 not in ("optimal", "feasible"):
        return _empty(problem, b, status1, time.perf_counter() - started)
    best_cov = round(s1.objective_value)
    values = _snapshot(b, s1)

    # Phase 2: keep coverage, minimise moves, bent rules and idle time.
    m.add(b.coverage >= best_cov)
    m.clear_hints()  # type: ignore[no-untyped-call]
    for var, val in values:
        m.add_hint(var, val)
    m.minimize(b.secondary)
    remaining = max(0.2, limit - (time.perf_counter() - started))
    s2 = _solver(problem, remaining)
    s2.parameters.relative_gap_limit = problem.options.gap_limit
    st2 = s2.solve(m)
    status2 = _status(st2)
    status: SolveStatus = "feasible"
    objective: float | None = None
    bound: float | None = None
    gap: float | None = None
    final = s1
    if status2 in ("optimal", "feasible"):
        final = s2
        objective, bound = s2.objective_value, s2.best_objective_bound
        gap = round(max(0.0, objective - bound) / max(1.0, abs(objective)), 4)
        if status1 == "optimal" and gap <= problem.options.gap_limit:
            status = "optimal"

    solution = _extract(problem, b, final, status, time.perf_counter() - started, objective, bound)
    solution.stats.coverage_optimal = status1 == "optimal"
    solution.stats.gap = gap
    return solution


def _snapshot(b: _Builder, s: cp_model.CpSolver) -> list[tuple[cp_model.IntVar, int]]:
    out: list[tuple[cp_model.IntVar, int]] = []
    for tv in b.vars.values():
        out.append((tv.present, s.value(tv.present)))
        for c in tv.cands.values():
            out.append((c.x, s.value(c.x)))
            out.append((c.start, s.value(c.start)))
    return out


def _assign_spaces(placements: list[Placement], days: dict[dt.date, Day]) -> list[Placement]:
    """Give each placement a room number; cumulative <= spaces guarantees a fit."""
    out: list[Placement] = []
    by_date: dict[dt.date, list[Placement]] = defaultdict(list)
    for p in placements:
        by_date[p.date].append(p)
    for date, items in by_date.items():
        rooms_free_at = [0] * days[date].spaces
        for p in sorted(items, key=lambda p: (p.start, p.end, p.task)):
            room = next((i for i, t in enumerate(rooms_free_at) if t <= p.start), 0)
            rooms_free_at[room] = p.end
            out.append(p.model_copy(update={"space": room}))
    return sorted(out, key=lambda p: (p.date, p.start, p.space, p.task))


def _extract(
    problem: Problem,
    b: _Builder,
    s: cp_model.CpSolver,
    status: SolveStatus,
    wall: float,
    objective: float | None,
    bound: float | None,
) -> Solution:
    placements: list[Placement] = []
    for tv in b.vars.values():
        for di, c in tv.cands.items():
            if s.value(c.x):
                start = s.value(c.start) - di * DAY_MINUTES
                placements.append(
                    Placement(
                        task=tv.task.id,
                        date=b.days[di].date,
                        start=start,
                        end=start + tv.task.duration,
                    )
                )
    placements = _assign_spaces(placements, {d.date: d for d in b.days})
    placed = {p.task for p in placements}
    unscheduled = [t.id for t in problem.tasks if t.id not in placed]

    changes = _changes(problem, placements)
    affected = sorted({person for ch in changes for person in b.tasks[ch.task].people})
    calls = compute_calls(problem, placements)
    soft_violations = sum(1 for v, _, _ in b.soft_vars if s.value(v))
    explanations = b.notes + explain(problem, b.days, b.avail, placements, changes, b.soft_vars, s)

    total_w = sum(t.weight for t in problem.tasks) or 1
    stats = Stats(
        tasks_total=len(problem.tasks),
        tasks_scheduled=len(placed),
        minutes_total=sum(t.duration for t in problem.tasks),
        minutes_scheduled=sum(b.tasks[t].duration for t in placed),
        coverage=round(sum(b.tasks[t].weight for t in placed) / total_w, 4),
        moves=sum(1 for c in changes if c.kind in ("moved", "retimed", "dropped")),
        soft_violations=soft_violations,
        idle_minutes=sum(c.idle for c in calls),
        wall_time=round(wall, 3),
        objective=objective,
        bound=bound,
    )
    return Solution(
        status=status,
        placements=placements,
        unscheduled=unscheduled,
        explanations=explanations,
        changes=changes,
        affected_people=affected,
        calls=calls,
        stats=stats,
        solver_version=_pkg_version,
    )


def _changes(problem: Problem, placements: list[Placement]) -> list[Change]:
    if problem.previous is None:
        return []
    known = {t.id for t in problem.tasks}
    before = {p.task: p for p in problem.previous if p.task in known}
    after = {p.task: p for p in placements}
    out: list[Change] = []
    for tid in sorted(set(before) | set(after)):
        a, z = before.get(tid), after.get(tid)
        if a and z:
            if a.date != z.date:
                out.append(Change(task=tid, before=a, after=z, kind="moved"))
            elif a.start != z.start:
                out.append(Change(task=tid, before=a, after=z, kind="retimed"))
        elif a and not z:
            out.append(Change(task=tid, before=a, after=None, kind="dropped"))
        elif z and not a:
            out.append(Change(task=tid, before=None, after=z, kind="added"))
    return out


def _empty(problem: Problem, b: _Builder, status: SolveStatus, wall: float) -> Solution:
    msg = (
        "Locked or already-rehearsed items contradict a hard rule. "
        "Unlock an item or make the rule soft, then solve again."
        if status == "infeasible"
        else "The solver ran out of time before finding any schedule. Try a longer time limit."
    )
    return Solution(
        status=status,
        placements=[],
        unscheduled=[t.id for t in problem.tasks],
        explanations=[*b.notes, Explanation(kind="dropped", severity="critical", message=msg)],
        stats=Stats(
            tasks_total=len(problem.tasks),
            tasks_scheduled=0,
            minutes_total=sum(t.duration for t in problem.tasks),
            minutes_scheduled=0,
            coverage=0.0,
            wall_time=round(wall, 3),
        ),
        solver_version=_pkg_version,
    )


def _fmt_date(d: dt.date) -> str:
    return f"{d:%a} {d.day} {d:%b}"


def _names(ids: list[str], names: dict[str, str]) -> str:
    items = [names.get(i, i) for i in ids]
    if len(items) <= 1:
        return "".join(items)
    if len(items) <= 3:
        return ", ".join(items[:-1]) + " and " + items[-1]
    return ", ".join(items[:2]) + f" and {len(items) - 2} others"
