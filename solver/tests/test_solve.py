from __future__ import annotations

import datetime as dt
from typing import Any

import pytest
from pydantic import ValidationError

from scenecall_solver import solve

from .conftest import SATURDAY, assert_valid, day, make, people, placed, task

D = dt.date.fromisoformat


def test_everything_fits(evenings: list[dict[str, Any]]) -> None:
    p = make(
        days=evenings,
        people=people("ana", "ben", "cy"),
        tasks=[
            task("a", ["ana", "ben"]),
            task("b", ["ben", "cy"]),
            task("c", ["ana", "cy"], duration=90),
        ],
    )
    s = solve(p)
    assert s.status == "optimal"
    assert s.unscheduled == []
    assert s.stats.coverage == 1.0
    assert_valid(p, s)


def test_all_day_conflict_is_respected(evenings: list[dict[str, Any]]) -> None:
    conflicts = [{"person": "ana", "date": d["date"]} for d in evenings[:5]]
    p = make(
        days=evenings,
        people=people("ana", "ben"),
        conflicts=conflicts,
        tasks=[task("a", ["ana", "ben"])],
    )
    s = solve(p)
    assert placed(s)["a"].date >= D(evenings[5]["date"])
    assert_valid(p, s)


def test_partial_conflict_shifts_start_time() -> None:
    p = make(
        days=[day("2027-01-11")],
        people=people("ana"),
        conflicts=[{"person": "ana", "date": "2027-01-11", "start": 19 * 60, "end": 20 * 60 + 10}],
        tasks=[task("a", ["ana"], duration=60)],
    )
    s = solve(p)
    pl = placed(s)["a"]
    assert pl.start >= 20 * 60 + 15  # snapped to the 15-minute grid
    assert pl.end <= 22 * 60
    assert_valid(p, s)


def test_never_full_cast_is_explained_with_closest_day() -> None:
    p = make(
        days=[day("2027-01-11"), day("2027-01-12"), day("2027-01-14")],
        people=people("ana", "ben", "cy"),
        conflicts=[
            {"person": "ana", "date": "2027-01-11"},
            {"person": "ben", "date": "2027-01-11"},
            {"person": "ana", "date": "2027-01-12"},
            {"person": "cy", "date": "2027-01-14"},
        ],
        tasks=[task("run", ["ana", "ben", "cy"], label="Full run")],
    )
    s = solve(p)
    assert s.unscheduled == ["run"]
    (e,) = [e for e in s.explanations if e.task == "run"]
    assert e.kind == "no_full_cast"
    assert e.severity == "critical"
    assert e.date == D("2027-01-12")  # one person missing, earliest such day
    assert e.people == ["ana"]
    assert "Closest: Tue 12 Jan, missing Ana" in e.message


def test_late_full_cast_explains_who_and_until_when(evenings: list[dict[str, Any]]) -> None:
    # Marcus is away for the first week and a half.
    away = [{"person": "marcus", "date": d["date"]} for d in evenings if d["date"] < "2027-01-21"]
    p = make(
        days=evenings,
        people=[{"id": "marcus", "name": "Marcus Bell"}, {"id": "ana", "name": "Ana"}],
        conflicts=away,
        tasks=[
            task("2.3-block", ["marcus", "ana"], label="Act 2, Scene 3 · Blocking"),
            task("2.3-work", ["marcus", "ana"], label="Act 2, Scene 3 · Work"),
        ],
    )
    s = solve(p)
    assert s.unscheduled == []
    late = [e for e in s.explanations if e.kind == "late_full_cast"]
    assert len(late) == 1, "tasks with the same cast are grouped"
    assert late[0].message == (
        "Act 2, Scene 3 (blocking, work) cannot have its full cast until Thu 21 Jan. "
        "Marcus Bell is unavailable before then."
    )
    assert late[0].people == ["marcus"]


def test_act_order_precedence_and_rule_delay_explanation(evenings: list[dict[str, Any]]) -> None:
    # Act 1 scene 2 needs Bea, who is away until Thu 14 Jan.
    away = [{"person": "bea", "date": d} for d in ("2027-01-11", "2027-01-12")]
    tasks = [
        task("1.1", ["al"], act=1, scene="1.1", kind="blocking"),
        task(
            "1.2",
            ["al", "bea"],
            act=1,
            scene="1.2",
            kind="blocking",
            label="Act 1, Scene 2 · Blocking",
        ),
        task("2.1", ["cy"], act=2, scene="2.1", kind="blocking"),
        task("2.2", ["cy", "al"], act=2, scene="2.2", kind="blocking"),
    ]
    rule = {
        "kind": "precedence",
        "id": "acts",
        "label": "Block Act 1 before Act 2",
        "before": {"attrs": {"act": 1, "kind": "blocking"}},
        "after": {"attrs": {"act": 2, "kind": "blocking"}},
    }
    p = make(
        days=evenings, people=people("al", "bea", "cy"), conflicts=away, tasks=tasks, rules=[rule]
    )
    s = solve(p)
    pl = placed(s)
    assert s.unscheduled == []
    act1_end = max((pl["1.1"].date, pl["1.1"].end), (pl["1.2"].date, pl["1.2"].end))
    for t in ("2.1", "2.2"):
        assert (pl[t].date, pl[t].start) >= act1_end
    delay = [e for e in s.explanations if e.kind == "delayed_by_rule"]
    assert delay and delay[0].rule == "acts"
    assert "waits for Act 1, Scene 2 · Blocking" in delay[0].message
    assert_valid(p, s)


def test_music_before_choreography_within_each_scene(evenings: list[dict[str, Any]]) -> None:
    tasks = []
    for sc in ("1.1", "1.2", "2.1"):
        tasks.append(task(f"{sc}-m", ["ana", "ben"], scene=sc, kind="music"))
        tasks.append(task(f"{sc}-c", ["ana", "ben"], scene=sc, kind="choreography"))
    rule = {
        "kind": "precedence",
        "id": "mbc",
        "label": "Music before choreography",
        "before": {"attrs": {"kind": "music"}},
        "after": {"attrs": {"kind": "choreography"}},
        "same": ["scene"],
    }
    p = make(days=evenings, people=people("ana", "ben"), tasks=tasks, rules=[rule])
    s = solve(p)
    pl = placed(s)
    assert len(pl) == 6
    for sc in ("1.1", "1.2", "2.1"):
        m, c = pl[f"{sc}-m"], pl[f"{sc}-c"]
        assert (m.date, m.end) <= (c.date, c.start)


def test_runs_only_on_saturdays(evenings: list[dict[str, Any]]) -> None:
    rule = {
        "kind": "weekdays",
        "id": "sat",
        "label": "Run-throughs on Saturdays",
        "tasks": {"attrs": {"kind": "run"}},
        "weekdays": [5],
    }
    p = make(
        days=evenings,
        people=people("ana", "ben"),
        tasks=[
            task("run1", ["ana", "ben"], 180, kind="run"),
            task("run2", ["ana", "ben"], 180, kind="run"),
        ],
        rules=[rule],
    )
    s = solve(p)
    assert {pl.date.weekday() for pl in s.placements} == {5}
    assert len(s.placements) == 2


def test_soft_weekday_rule_bends_and_says_so(evenings: list[dict[str, Any]]) -> None:
    saturdays = [d["date"] for d in evenings if D(d["date"]).weekday() == 5]
    rule = {
        "kind": "weekdays",
        "id": "sat",
        "label": "Run-throughs on Saturdays",
        "tasks": {"attrs": {"kind": "run"}},
        "weekdays": [5],
        "hard": False,
    }
    p = make(
        days=evenings,
        people=people("ana", "ben"),
        conflicts=[{"person": "ben", "date": d} for d in saturdays],
        tasks=[task("run", ["ana", "ben"], 120, kind="run", label="Full run")],
        rules=[rule],
    )
    s = solve(p)
    assert s.unscheduled == []
    assert s.stats.soft_violations == 1
    bent = [e for e in s.explanations if e.kind == "rule_bent"]
    assert bent and "Bent “Run-throughs on Saturdays” for Full run" in bent[0].message

    rule["hard"] = True
    hard = solve(
        make(
            days=evenings,
            people=people("ana", "ben"),
            conflicts=p.model_dump()["conflicts"],
            tasks=[task("run", ["ana", "ben"], 120, kind="run")],
            rules=[rule],
        )
    )
    assert hard.unscheduled == ["run"]


def test_window_rule(evenings: list[dict[str, Any]]) -> None:
    rule = {
        "kind": "window",
        "id": "w",
        "label": "Choreography from 18 Jan",
        "tasks": {"attrs": {"kind": "choreography"}},
        "not_before": "2027-01-18",
    }
    p = make(
        days=evenings,
        people=people("ana"),
        tasks=[task("c", ["ana"], kind="choreography")],
        rules=[rule],
    )
    s = solve(p)
    assert placed(s)["c"].date >= D("2027-01-18")


def test_max_person_minutes_per_day() -> None:
    rule = {"kind": "max_person_minutes", "id": "cap", "label": "Max 1 hour a day", "minutes": 60}
    p = make(
        days=[day("2027-01-11"), day("2027-01-12")],
        people=people("ana"),
        tasks=[task("a", ["ana"]), task("b", ["ana"])],
        rules=[rule],
    )
    s = solve(p)
    pl = placed(s)
    assert len(pl) == 2
    assert pl["a"].date != pl["b"].date


def test_spaces_allow_parallel_rehearsal() -> None:
    tasks = [task("a", ["ana"], 180), task("b", ["ben"], 180)]
    one_room = solve(make(days=[day("2027-01-11")], people=people("ana", "ben"), tasks=tasks))
    assert one_room.stats.tasks_scheduled == 1
    two_rooms = solve(
        make(days=[day("2027-01-11", spaces=2)], people=people("ana", "ben"), tasks=tasks)
    )
    assert two_rooms.stats.tasks_scheduled == 2
    assert {p.space for p in two_rooms.placements} == {0, 1}


def test_shared_cast_never_double_booked_even_with_rooms() -> None:
    p = make(
        days=[day("2027-01-11", spaces=3)],
        people=people("ana", "ben"),
        tasks=[task("a", ["ana", "ben"], 90), task("b", ["ana"], 90), task("c", ["ben"], 90)],
    )
    s = solve(p)
    assert s.stats.tasks_scheduled == 3
    assert_valid(p, s)


def test_idle_time_is_minimised() -> None:
    # Ana is in a and c; b is someone else's scene. Ana should not wait through b.
    p = make(
        days=[day("2027-01-11")],
        people=people("ana", "ben"),
        tasks=[task("a", ["ana"]), task("b", ["ben"]), task("c", ["ana"])],
    )
    s = solve(p)
    ana = next(c for c in s.calls if c.person == "ana")
    assert ana.idle == 0
    assert ana.release - ana.call == 120


def test_coverage_is_maximised_under_capacity() -> None:
    # Three 90-minute scenes, one 3-hour evening: at most two fit.
    p = make(
        days=[day("2027-01-11")],
        people=people("a", "b", "c"),
        tasks=[task("x", ["a"], 90), task("y", ["b"], 90), task("z", ["c"], 90, label="Scene Z")],
    )
    s = solve(p)
    assert s.stats.tasks_scheduled == 2
    assert len(s.unscheduled) == 1
    (e,) = [e for e in s.explanations if e.task == s.unscheduled[0]]
    assert e.kind == "dropped" and "did not fit" in e.message


def test_weights_prefer_heavier_tasks() -> None:
    p = make(
        days=[day("2027-01-11")],
        people=people("a", "b"),
        tasks=[
            {**task("light", ["a"], 180), "weight": 1},
            {**task("heavy", ["b"], 180), "weight": 3},
        ],
    )
    s = solve(p)
    assert s.unscheduled == ["light"]


def test_requires_chains_passes_in_order(evenings: list[dict[str, Any]]) -> None:
    p = make(
        days=evenings,
        people=people("ana"),
        tasks=[
            {**task("pass2", ["ana"]), "requires": ["pass1"]},
            task("pass1", ["ana"]),
        ],
    )
    s = solve(p)
    pl = placed(s)
    assert (pl["pass1"].date, pl["pass1"].end) <= (pl["pass2"].date, pl["pass2"].start)


def test_required_predecessor_missing_drops_dependant() -> None:
    p = make(
        days=[day("2027-01-11")],
        people=people("ana", "ben"),
        conflicts=[{"person": "ben", "date": "2027-01-11"}],
        tasks=[task("pass1", ["ana", "ben"]), {**task("pass2", ["ana"]), "requires": ["pass1"]}],
    )
    s = solve(p)
    assert set(s.unscheduled) == {"pass1", "pass2"}


def test_pins_are_honoured_and_bad_pins_released() -> None:
    p = make(
        days=[day("2027-01-11"), day("2027-01-12")],
        people=people("ana", "ben"),
        conflicts=[{"person": "ben", "date": "2027-01-12"}],
        tasks=[
            {
                **task("a", ["ana"]),
                "pinned": {"task": "a", "date": "2027-01-12", "start": 1200, "end": 1260},
            },
            {
                **task("b", ["ana", "ben"], label="Scene B"),
                "pinned": {"task": "b", "date": "2027-01-12", "start": 1200, "end": 1260},
            },
            {
                **task("c", ["ana"], label="Scene C"),
                "pinned": {"task": "c", "date": "2027-01-20", "start": 1200, "end": 1260},
            },
        ],
    )
    s = solve(p)
    pl = placed(s)
    assert (pl["a"].date, pl["a"].start) == (D("2027-01-12"), 1200)
    kinds = {(e.kind, e.task) for e in s.explanations}
    assert ("pin_released", "b") in kinds  # overlaps a, shares Ana
    assert ("pin_released", "c") in kinds  # not a rehearsal day
    assert pl["b"].date == D("2027-01-11")  # rescheduled with full cast


def test_pin_onto_conflict_is_kept_but_flagged() -> None:
    p = make(
        days=[day("2027-01-11")],
        people=people("ana"),
        conflicts=[{"person": "ana", "date": "2027-01-11"}],
        tasks=[
            {
                **task("a", ["ana"], label="Scene A"),
                "pinned": {"task": "a", "date": "2027-01-11", "start": 1140, "end": 1200},
            }
        ],
    )
    s = solve(p)
    assert placed(s)["a"].start == 1140
    assert any(e.kind == "pin_conflict" and e.people == ["ana"] for e in s.explanations)


def test_validation_rejects_bad_references() -> None:
    with pytest.raises(ValidationError, match="unknown people"):
        make(days=[day("2027-01-11")], people=people("ana"), tasks=[task("a", ["zoe"])])
    with pytest.raises(ValidationError, match="end must be after start"):
        make(days=[{"date": "2027-01-11", "start": 600, "end": 500}], people=[], tasks=[])
    with pytest.raises(ValidationError, match="both start and end"):
        make(
            days=[day("2027-01-11")],
            people=people("ana"),
            conflicts=[{"person": "ana", "date": "2027-01-11", "start": 600}],
            tasks=[],
        )
    with pytest.raises(ValidationError, match="unique"):
        make(days=[day("2027-01-11")], people=people("ana", "ana"), tasks=[])


def test_empty_problem() -> None:
    s = solve(make(days=[day("2027-01-11")], people=[], tasks=[]))
    assert s.status == "optimal"
    assert s.placements == []
    assert s.stats.coverage == 0


def test_task_longer_than_any_day_is_explained() -> None:
    s = solve(
        make(
            days=[day("2027-01-11", SATURDAY)], people=people("a"), tasks=[task("epic", ["a"], 600)]
        )
    )
    assert s.unscheduled == ["epic"]
    assert "no possible rehearsal day" in s.explanations[0].message


def test_late_full_cast_groups_scenes_held_back_by_the_same_person(
    evenings: list[dict[str, Any]],
) -> None:
    away = [{"person": "marcus", "date": d["date"]} for d in evenings if d["date"] < "2027-01-21"]
    p = make(
        days=evenings,
        people=[{"id": "marcus", "name": "Marcus Bell"}, *people("ana", "ben")],
        conflicts=away,
        tasks=[
            task("1.2", ["marcus", "ana"], label="Act 1, Scene 2 · Blocking"),
            task("3.1", ["marcus", "ben"], label="Act 3, Scene 1 · Blocking"),
            task("2.1", ["ana", "ben"], label="Act 2, Scene 1 · Blocking"),
        ],
    )
    s = solve(p)
    late = [e for e in s.explanations if e.kind == "late_full_cast"]
    assert [e.message for e in late] == [
        "Act 1, Scene 2 and Act 3, Scene 1 cannot have their full cast until Thu 21 Jan. "
        "Marcus Bell is unavailable before then."
    ]


def test_daily_cap_is_named_when_it_blocks_a_task() -> None:
    rule = {"kind": "max_person_minutes", "id": "cap", "label": "Max 3 hours a day", "minutes": 180}
    p = make(
        days=[day("2027-01-16", SATURDAY)],
        people=people("ana"),
        tasks=[
            task("run1", ["ana"], 180, label="Run 1"),
            task("run2", ["ana"], 180, label="Run 2"),
        ],
        rules=[rule],
    )
    s = solve(p)
    assert len(s.unscheduled) == 1
    msg = next(e.message for e in s.explanations if e.task == s.unscheduled[0])
    assert "would break “Max 3 hours a day”" in msg
