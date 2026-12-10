from __future__ import annotations

import json
from pathlib import Path

import pytest
from fastapi.testclient import TestClient

from scenecall_solver import __version__
from scenecall_solver.cli import main
from scenecall_solver.explain import fmt_time, group_label, join_names
from scenecall_solver.server import create_app

from .conftest import day, people, task

PROBLEM = {
    "days": [day("2027-01-11"), day("2027-01-16", (600, 960))],
    "people": people("ana", "ben"),
    "conflicts": [{"person": "ben", "date": "2027-01-11", "start": 1140, "end": 1200}],
    "tasks": [
        task("a", ["ana", "ben"], label="Act 1, Scene 1 · Blocking"),
        task("run", ["ana", "ben"], 180, kind="run", label="Full run"),
    ],
    "rules": [
        {
            "kind": "weekdays",
            "id": "sat",
            "label": "Runs on Saturdays",
            "tasks": {"attrs": {"kind": "run"}},
            "weekdays": [5],
        }
    ],
    "options": {"time_limit": 3, "workers": 2},
}


def test_http_service_solves_and_reports_version(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SCENECALL_BUILD_NUMBER", "42")
    monkeypatch.setenv("SCENECALL_COMMIT", "abcdef1234567")
    client = TestClient(create_app())
    assert client.get("/healthz").json() == {"status": "ok"}
    v = client.get("/version").json()
    assert v["version"] == __version__
    assert v["full_version"] == f"{__version__}+build.42.abcdef1"
    r = client.post("/v1/solve", json=PROBLEM)
    assert r.status_code == 200, r.text
    body = r.json()
    assert body["status"] == "optimal"
    assert body["stats"]["tasks_scheduled"] == 2
    assert {c["person"] for c in body["calls"]} == {"ana", "ben"}


def test_http_service_validates_input() -> None:
    client = TestClient(create_app())
    bad = {**PROBLEM, "tasks": [task("a", ["nobody"])]}
    r = client.post("/v1/solve", json=bad)
    assert r.status_code == 422
    assert "unknown people" in r.text


def test_http_service_token(monkeypatch: pytest.MonkeyPatch) -> None:
    monkeypatch.setenv("SCENECALL_SOLVER_TOKEN", "s3cret")
    client = TestClient(create_app())
    assert client.post("/v1/solve", json=PROBLEM).status_code == 401
    ok = client.post("/v1/solve", json=PROBLEM, headers={"Authorization": "Bearer s3cret"})
    assert ok.status_code == 200


def test_cli_summary_json_schema_and_version(
    tmp_path: Path, capsys: pytest.CaptureFixture[str]
) -> None:
    src = tmp_path / "problem.json"
    src.write_text(json.dumps(PROBLEM))
    out = tmp_path / "solution.json"
    assert main([str(src), "-o", str(out)]) == 0
    text = capsys.readouterr().out
    assert "2/2 items with full cast (100%)" in text
    assert "Sat 16 Jan" in text and "Full run" in text
    assert json.loads(out.read_text())["status"] == "optimal"

    assert main([str(src), "--json"]) == 0
    assert json.loads(capsys.readouterr().out)["stats"]["coverage"] == 1.0

    assert main(["--schema"]) == 0
    assert "Problem" in json.loads(capsys.readouterr().out)["title"]

    assert main(["--version"]) == 0
    assert __version__ in capsys.readouterr().out


def test_formatting_helpers() -> None:
    assert fmt_time(19 * 60) == "7 pm"
    assert fmt_time(19 * 60 + 30) == "7:30 pm"
    assert fmt_time(10 * 60) == "10 am"
    assert fmt_time(12 * 60) == "12 pm"
    assert join_names(["A"]) == "A"
    assert join_names(["A", "B"]) == "A and B"
    assert join_names(["A", "B", "C"]) == "A, B and C"
    assert join_names(["A", "B", "C", "D"]) == "A, B and 2 others"
    assert group_label(["Act 1 · Blocking", "Act 1 · Music"]) == "Act 1 (blocking, music)"
    assert group_label(["Full run"]) == "Full run"
    assert (
        group_label(["Sc 2 · Choreography (1 of 2)", "Sc 2 · Choreography (2 of 2)"])
        == "Sc 2 (choreography)"
    )
    assert group_label(["Full run · 1 of 3", "Full run · 2 of 3"]) == "Full run 1 and 2 of 3"
