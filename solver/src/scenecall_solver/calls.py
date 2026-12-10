"""Turn placements into per-person daily calls (call time, release time, idle time)."""

from __future__ import annotations

import datetime as dt
from collections import defaultdict

from .model import Call, Placement, Problem


def compute_calls(problem: Problem, placements: list[Placement]) -> list[Call]:
    tasks = {t.id: t for t in problem.tasks}
    grouped: dict[tuple[str, dt.date], list[Placement]] = defaultdict(list)
    for pl in placements:
        task = tasks.get(pl.task)
        if task is None:
            continue
        for person in task.people:
            grouped[(person, pl.date)].append(pl)
    calls: list[Call] = []
    for (person, date), items in grouped.items():
        items.sort(key=lambda p: (p.start, p.end))
        call, release = items[0].start, max(p.end for p in items)
        work = sum(p.end - p.start for p in items)
        calls.append(
            Call(
                person=person,
                date=date,
                call=call,
                release=release,
                tasks=[p.task for p in items],
                idle=max(0, release - call - work),
            )
        )
    calls.sort(key=lambda c: (c.date, c.call, c.person))
    return calls
