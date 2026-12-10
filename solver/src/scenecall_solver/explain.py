"""Plain-language explanations of the trade-offs in a solution.

Stage managers need to know *why* a scene is missing or late, not just that it
is. Everything here is computed after the solve from the availability analysis
and the chosen placements, so explanations never slow the solver down.
"""

from __future__ import annotations

import datetime as dt
import re
from collections import Counter, defaultdict
from typing import Any

from .feasibility import TaskAvailability, overlaps
from .model import (
    Change,
    Day,
    Explanation,
    MaxPersonMinutesRule,
    Placement,
    PrecedenceRule,
    Problem,
    Severity,
    Task,
)

_SEVERITY_ORDER = {"critical": 0, "warning": 1, "info": 2}


def fmt_date(d: dt.date) -> str:
    return f"{d:%a} {d.day} {d:%b}"


def fmt_time(minute: int) -> str:
    h, m = divmod(minute, 60)
    suffix = "am" if h < 12 or h == 24 else "pm"
    h12 = h % 12 or 12
    return f"{h12}:{m:02d} {suffix}" if m else f"{h12} {suffix}"


def join_names(names: list[str], limit: int = 3) -> str:
    if not names:
        return "nobody"
    if len(names) == 1:
        return names[0]
    if len(names) <= limit:
        return ", ".join(names[:-1]) + " and " + names[-1]
    return ", ".join(names[: limit - 1]) + f" and {len(names) - limit + 1} others"


def _verb(n: int) -> str:
    return "is" if n == 1 else "are"


_PASS = re.compile(r"\s*\((\d+) of (\d+)\)$")
_PASS_TAIL = re.compile(r"^(\d+) of (\d+)$")


def group_label(labels: list[str]) -> str:
    """Common head of labels: 'Act 2, Scene 3 · Blocking' + '… · Music' -> 'Act 2, Scene 3 (blocking, music)'.

    Pass numbers collapse: 'Run · 1 of 3' + 'Run · 2 of 3' -> 'Run 1 and 2 of 3'.
    """
    if len(labels) == 1:
        return labels[0]
    heads = {label.split(" · ")[0] for label in labels}
    if len(heads) != 1:
        return ", ".join(labels)
    head = heads.pop()
    tails = [label.split(" · ", 1)[1] for label in labels if " · " in label]
    if not tails:
        return head
    passes = [_PASS_TAIL.match(t) for t in tails]
    if all(passes):
        nums = [m.group(1) for m in passes if m]
        total = passes[0].group(2) if passes[0] else ""
        return f"{head} {join_names(nums, limit=len(nums))} of {total}"
    kinds = list(dict.fromkeys(_PASS.sub("", t).lower() for t in tails))
    return f"{head} ({', '.join(kinds)})"


class _Ctx:
    def __init__(
        self,
        problem: Problem,
        days: list[Day],
        avail: dict[str, TaskAvailability],
        placements: list[Placement],
    ) -> None:
        self.p = problem
        self.days = days
        self.avail = avail
        self.tasks = {t.id: t for t in problem.tasks}
        self.names = {p.id: p.name for p in problem.people}
        self.placed = {pl.task: pl for pl in placements}
        self.freeze = problem.options.freeze_before
        self.day_index = {d.date: i for i, d in enumerate(days)}

    def name_list(self, ids: list[str]) -> str:
        return join_names([self.names.get(i, i) for i in ids])

    def usable(self, task_id: str) -> list[int]:
        """Allowed day indices, excluding the frozen past in repair mode."""
        out = self.avail[task_id].allowed_days
        if self.freeze:
            out = [i for i in out if self.days[i].date >= self.freeze]
        return sorted(out)

    def full_cast(self, task_id: str) -> list[int]:
        out = self.avail[task_id].full_cast_days
        if self.freeze:
            out = [i for i in out if self.days[i].date >= self.freeze]
        return sorted(out)


def explain(
    problem: Problem,
    days: list[Day],
    avail: dict[str, TaskAvailability],
    placements: list[Placement],
    changes: list[Change],
    soft_vars: list[tuple[Any, str, str | None]],
    solver: Any,
) -> list[Explanation]:
    ctx = _Ctx(problem, days, avail, placements)
    out: list[Explanation] = []
    out += _unscheduled(ctx)
    out += _late(ctx)
    out += _rule_delays(ctx)
    out += _bent(ctx, soft_vars, solver)
    out += _moves(ctx, changes)
    out.sort(key=lambda e: (_SEVERITY_ORDER[e.severity], e.date or dt.date.max, e.message))
    return out


# --------------------------------------------------------------------------- unscheduled


def _unscheduled(ctx: _Ctx) -> list[Explanation]:
    out: list[Explanation] = []
    for task in ctx.p.tasks:
        if task.id in ctx.placed:
            continue
        waiting = [r for r in task.requires if r not in ctx.placed]
        if waiting:
            out.append(
                Explanation(
                    kind="dropped",
                    severity="warning",
                    task=task.id,
                    message=f"{task.label} waits for {group_label([ctx.tasks[r].label for r in waiting])}, "
                    f"which could not be scheduled.",
                )
            )
            continue
        usable = ctx.usable(task.id)
        if not usable:
            out.append(
                Explanation(
                    kind="dropped",
                    severity="critical",
                    task=task.id,
                    message=f"{task.label} has no possible rehearsal day: no remaining day is "
                    f"long enough or allowed by the rules.",
                )
            )
            continue
        full = ctx.full_cast(task.id)
        if not full:
            out.append(_no_full_cast(ctx, task, usable))
            continue
        out.append(_dropped(ctx, task, full))
    return out


def _no_full_cast(ctx: _Ctx, task: Task, usable: list[int]) -> Explanation:
    checks = ctx.avail[task.id].by_day
    closest = min(usable, key=lambda i: (len(checks[i].missing), i))
    missing = checks[closest].missing
    always = [p for p in task.people if all(p in checks[i].missing for i in usable)]
    tail = ""
    if always:
        tail = f" {ctx.name_list(always)} {_verb(len(always))} unavailable on every possible day."
    return Explanation(
        kind="no_full_cast",
        severity="critical",
        task=task.id,
        date=ctx.days[closest].date,
        people=missing,
        message=f"{task.label} never has its full cast on an available day. Closest: "
        f"{fmt_date(ctx.days[closest].date)}, missing {ctx.name_list(missing)}.{tail}",
    )


def _dropped(ctx: _Ctx, task: Task, full: list[int]) -> Explanation:
    blocking_rules: set[str] = set()
    for di in full:
        for rule in _rules_blocking(ctx, task, di):
            blocking_rules.add(rule)
    dates = [fmt_date(ctx.days[i].date) for i in full]
    shown = (
        join_names(dates)
        if len(dates) <= 3
        else ", ".join(dates[:3]) + f" and {len(dates) - 3} more"
    )
    if blocking_rules:
        reason = "scheduling it then would break " + ", ".join(
            f"“{r}”" for r in sorted(blocking_rules)
        )
    else:
        reason = "those slots are needed for scenes that need the same people or room"
    return Explanation(
        kind="dropped",
        severity="warning",
        task=task.id,
        date=ctx.days[full[0]].date,
        message=f"{task.label} did not fit. Its full cast is only together on {shown}, "
        f"and {reason}.",
    )


def _rules_blocking(ctx: _Ctx, task: Task, di: int) -> list[str]:
    """Hard ordering and daily-limit rules that placing ``task`` on day ``di`` would break."""
    labels: list[str] = []
    for rule in ctx.p.rules:
        if isinstance(rule, MaxPersonMinutesRule) and rule.hard:
            date = ctx.days[di].date
            for person in task.people:
                if rule.people is not None and person not in rule.people:
                    continue
                busy = sum(
                    pl.end - pl.start
                    for tid, pl in ctx.placed.items()
                    if pl.date == date and person in ctx.tasks[tid].people
                )
                if busy + task.duration > rule.minutes:
                    labels.append(rule.label)
                    break
            continue
        if not isinstance(rule, PrecedenceRule) or not rule.hard:
            continue
        key = _key(task, rule.same)
        if key is None:
            continue
        for other_id, pl in ctx.placed.items():
            other = ctx.tasks[other_id]
            if _key(other, rule.same) != key:
                continue
            odi = ctx.day_index[pl.date]
            if rule.after.matches(task) and rule.before.matches(other) and odi >= di:
                labels.append(rule.label)
                break
            if rule.before.matches(task) and rule.after.matches(other) and odi <= di:
                labels.append(rule.label)
                break
    return labels


def _key(task: Task, same: list[str]) -> tuple[str, ...] | None:
    if any(k not in task.attrs for k in same):
        return None
    return tuple(str(task.attrs[k]) for k in same)


# --------------------------------------------------------------------------- late cast


def _blockers(ctx: _Ctx, task: Task, day_ids: list[int]) -> list[str]:
    checks = ctx.avail[task.id].by_day
    counts: Counter[str] = Counter()
    for i in day_ids:
        counts.update(checks[i].missing)
    if not counts:
        return []
    threshold = max(1, len(day_ids) // 2)
    top = [p for p, n in counts.most_common() if n >= threshold][:3]
    return top or [counts.most_common(1)[0][0]]


def _late(ctx: _Ctx) -> list[Explanation]:
    """Scheduled work whose full cast only comes together well after rehearsals start.

    Tasks held back by the same people until the same day are reported together, so one
    actor's three-week trip produces one sentence, not one per scene.
    """
    threshold = ctx.p.options.late_threshold_days
    grouped: dict[tuple[int, tuple[str, ...]], list[Task]] = defaultdict(list)
    blockers_of: dict[tuple[int, tuple[str, ...]], list[str]] = {}
    for task in ctx.p.tasks:
        if task.id not in ctx.placed:
            continue
        usable, full = ctx.usable(task.id), ctx.full_cast(task.id)
        if not usable or not full:
            continue
        first, first_full = usable[0], full[0]
        gap = (ctx.days[first_full].date - ctx.days[first].date).days
        if first_full <= first or gap < threshold:
            continue
        blockers = _blockers(ctx, task, [i for i in usable if i < first_full])
        key = (first_full, tuple(sorted(blockers)) if blockers else tuple(sorted(task.people)))
        grouped[key].append(task)
        blockers_of[key] = blockers
    # Merge groups that name the same scenes on the same day (e.g. blocking held back by one
    # person and choreography by that person plus the choreographer).
    merged: dict[tuple[int, frozenset[str]], tuple[list[Task], list[str]]] = {}
    for key, tasks in grouped.items():
        heads_key = frozenset(t.label.split(" · ")[0] for t in tasks)
        mk = (key[0], heads_key)
        if mk in merged:
            prev_tasks, prev_blockers = merged[mk]
            prev_tasks.extend(tasks)
            prev_blockers.extend(b for b in blockers_of[key] if b not in prev_blockers)
        else:
            merged[mk] = (list(tasks), list(blockers_of[key]))
    out: list[Explanation] = []
    for (first_full, _heads), (tasks, blockers) in merged.items():
        heads = list(dict.fromkeys(t.label.split(" · ")[0] for t in tasks))
        if len(heads) == 1:
            label, verb = group_label([t.label for t in tasks]), "its"
        else:
            shown = heads[:4] if len(heads) <= 4 else [*heads[:3], f"{len(heads) - 3} more"]
            label, verb = "; ".join(shown[:-1]) + " and " + shown[-1], "their"
        date = ctx.days[first_full].date
        why = (
            f" {ctx.name_list(blockers)} {_verb(len(blockers))} unavailable before then."
            if blockers
            else ""
        )
        out.append(
            Explanation(
                kind="late_full_cast",
                severity="warning",
                task=tasks[0].id,
                date=date,
                people=blockers,
                message=f"{label} cannot have {verb} full cast until {fmt_date(date)}.{why}",
            )
        )
    return out


# --------------------------------------------------------------------------- rules


def _rule_delays(ctx: _Ctx) -> list[Explanation]:
    out: list[Explanation] = []
    for rule in ctx.p.rules:
        if not isinstance(rule, PrecedenceRule) or not rule.hard:
            continue
        groups: dict[tuple[str, ...], tuple[list[str], list[str]]] = defaultdict(lambda: ([], []))
        for tid in ctx.placed:
            t = ctx.tasks[tid]
            key = _key(t, rule.same)
            if key is None:
                continue
            if rule.before.matches(t):
                groups[key][0].append(tid)
            if rule.after.matches(t):
                groups[key][1].append(tid)
        for before, after in groups.values():
            if not before or not after:
                continue
            last = max(before, key=lambda t: (ctx.placed[t].date, ctx.placed[t].end))
            last_pl = ctx.placed[last]
            last_di = ctx.day_index[last_pl.date]
            full = ctx.full_cast(last)
            if not full or full[0] != last_di:
                continue  # the binding task was not held back by its cast
            held = [t for t in after if (fc := ctx.full_cast(t)) and fc[0] < last_di]
            if not held:
                continue
            first_after = min(ctx.placed[t].date for t in after)
            out.append(
                Explanation(
                    kind="delayed_by_rule",
                    severity="info",
                    task=last,
                    rule=rule.id,
                    date=first_after,
                    message=f"“{rule.label}” holds {len(held)} "
                    f"{'item' if len(held) == 1 else 'items'} until {fmt_date(first_after)}: "
                    f"it waits for {ctx.tasks[last].label}, whose full cast is not together "
                    f"until {fmt_date(last_pl.date)}.",
                )
            )
    return out


def _bent(
    ctx: _Ctx, soft_vars: list[tuple[Any, str, str | None]], solver: Any
) -> list[Explanation]:
    rules = {r.id: r for r in ctx.p.rules}
    by_rule: dict[str, list[str | None]] = defaultdict(list)
    for var, rule_id, task_id in soft_vars:
        if solver.value(var):
            by_rule[rule_id].append(task_id)
    out: list[Explanation] = []
    for rule_id, task_ids in by_rule.items():
        rule = rules[rule_id]
        tids = sorted({t for t in task_ids if t is not None and t in ctx.placed})
        if isinstance(rule, MaxPersonMinutesRule) or not tids:
            msg = f"Bent “{rule.label}” {len(task_ids)} {'time' if len(task_ids) == 1 else 'times'} to fit more scenes."
            out.append(Explanation(kind="rule_bent", severity="info", rule=rule_id, message=msg))
            continue
        for tid in tids:
            pl = ctx.placed[tid]
            out.append(
                Explanation(
                    kind="rule_bent",
                    severity="info",
                    rule=rule_id,
                    task=tid,
                    date=pl.date,
                    message=f"Bent “{rule.label}” for {ctx.tasks[tid].label} "
                    f"({fmt_date(pl.date)}) to keep everyone present.",
                )
            )
    return out


# --------------------------------------------------------------------------- repair


def _moves(ctx: _Ctx, changes: list[Change]) -> list[Explanation]:
    out: list[Explanation] = []
    for ch in changes:
        task = ctx.tasks[ch.task]
        cause = ""
        if ch.before is not None:
            window = (ch.before.start, ch.before.end)
            now_busy = [
                p
                for p in task.people
                if any(
                    c.person == p
                    and c.date == ch.before.date
                    and (c.start is None or c.end is None or overlaps(window, (c.start, c.end)))
                    for c in ctx.p.conflicts
                )
            ]
            if now_busy:
                cause = f": {ctx.name_list(now_busy)} can no longer make the old slot"
        when_old = f"{fmt_date(ch.before.date)} {fmt_time(ch.before.start)}" if ch.before else ""
        when_new = f"{fmt_date(ch.after.date)} {fmt_time(ch.after.start)}" if ch.after else ""
        sev: Severity = "info"
        if ch.kind in ("moved", "retimed"):
            msg = f"Moved {task.label} from {when_old} to {when_new}{cause}."
        elif ch.kind == "dropped":
            msg = f"Dropped {task.label} (was {when_old}){cause}."
            sev = "warning"
        else:
            msg = f"Added {task.label} on {when_new}."
        out.append(
            Explanation(
                kind="moved",
                severity=sev,
                task=task.id,
                date=when.date if (when := ch.after or ch.before) else None,
                people=list(task.people),
                message=msg,
            )
        )
    return out
