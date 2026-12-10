# scenecall-solver

Rehearsal schedule solver built on [Google OR-Tools CP-SAT](https://developers.google.com/optimization/cp/cp_solver).
It is the engine behind [Scenecall](https://github.com/lobojoel2003/Scenecall), released separately under
the **Apache License 2.0** so choirs, dance studios, orchestras and other scheduling tools can reuse it.

Give it a calendar, a cast, everyone's conflicts and a list of work that needs specific people in the
room. It returns a schedule that:

- **rehearses as much work as possible with everyone present** (the primary objective);
- **respects director rules**: ordering (block Act 1 before Act 2, music before choreography),
  weekdays (full-cast runs on Saturdays), date windows and a daily cap per person;
- **keeps people from sitting idle** between their scenes;
- **explains the trade-offs** in plain language, e.g. *“Act 2, Scene 3 cannot have its full cast until
  Thu 4 Mar. Marcus Bell is unavailable before then.”*;
- **repairs** an existing schedule with as few moves as possible when conflicts change, and lists the
  people whose calls changed.

## Install

Each [GitHub release](https://github.com/lobojoel2003/Scenecall/releases) ships a wheel:

```bash
pip install "scenecall-solver @ https://github.com/lobojoel2003/Scenecall/releases/download/v0.1.0/scenecall_solver-0.1.0-py3-none-any.whl"
# with the HTTP service:
pip install "scenecall-solver[server] @ https://github.com/lobojoel2003/Scenecall/releases/download/v0.1.0/scenecall_solver-0.1.0-py3-none-any.whl"
# or from a checkout:
pip install "./solver[server]"
```

The release workflow can also publish to PyPI once trusted publishing is set up for the
repository (set the `PUBLISH_PYPI` repository variable to `true`).

## Use it from Python

```python
from scenecall_solver import Problem, solve

problem = Problem.model_validate(
    {
        "days": [
            {"date": "2027-01-12", "start": 1140, "end": 1320},  # 7pm – 10pm
            {"date": "2027-01-16", "start": 600, "end": 960},  # Saturday 10am – 4pm
        ],
        "people": [{"id": "ana", "name": "Ana"}, {"id": "ben", "name": "Ben"}],
        "conflicts": [{"person": "ben", "date": "2027-01-12", "start": 1140, "end": 1230}],
        "tasks": [
            {
                "id": "1.1-block",
                "label": "Act 1, Scene 1 · Blocking",
                "duration": 60,
                "people": ["ana", "ben"],
                "attrs": {"act": 1, "scene": "1.1", "kind": "blocking"},
            },
            {
                "id": "run",
                "label": "Full run",
                "duration": 180,
                "people": ["ana", "ben"],
                "attrs": {"kind": "run"},
            },
        ],
        "rules": [
            {
                "kind": "weekdays",
                "id": "sat-runs",
                "label": "Runs on Saturdays",
                "tasks": {"attrs": {"kind": "run"}},
                "weekdays": [5],
            },
            {
                "kind": "precedence",
                "id": "block-first",
                "label": "Block before running",
                "before": {"attrs": {"kind": "blocking"}},
                "after": {"attrs": {"kind": "run"}},
            },
        ],
    }
)

solution = solve(problem)
for p in solution.placements:
    print(p.date, p.start, p.end, p.task)
for e in solution.explanations:
    print(e.severity, e.message)
```

Times are minutes after midnight. Every field is documented in the JSON schema
(`scenecall-solve --schema`).

### Repair mode

Pass the published schedule as `previous` and set `options.freeze_before` to today. Past
placements stay put, nothing new lands in the past, and the solver first keeps coverage as high as
possible, then minimises moves. `solution.changes` and `solution.affected_people` tell you who
needs a new call.

## Command line

```bash
scenecall-solve examples/midsummer.json            # human-readable schedule + trade-offs
scenecall-solve examples/midsummer.json --json     # full solution JSON
scenecall-solve --schema > problem.schema.json     # JSON schema for the input
```

## HTTP service

```bash
scenecall-solver-server                            # listens on :8000
curl -s localhost:8000/version
curl -s -X POST localhost:8000/v1/solve -H 'content-type: application/json' -d @examples/midsummer.json
```

Set `SCENECALL_SOLVER_TOKEN` to require a bearer token, and `SCENECALL_MAX_TIME_LIMIT` (seconds) to cap
solve time per request. The Docker image `ghcr.io/lobojoel2003/scenecall-solver` runs this service.

## How the model works

1. **Availability first.** For each task and day the solver works out the start times at which the
   whole cast is free. Those become the start variable's domain, so conflicts never appear as
   constraints and a task can only ever be scheduled with everyone present.
2. **Optional intervals.** Each task has one optional interval per feasible day. Rooms are a
   cumulative resource per day; each person is a no-overlap resource.
3. **Rules.** Precedence rules use a max-end aggregate per group, weekday and window rules prune
   domains (hard) or add penalties (soft), and the daily cap is a linear constraint per person per day.
4. **Two phases.** Phase 1 maximises weighted coverage. Phase 2 holds that coverage and minimises
   moves from the previous schedule, soft-rule violations and idle time.
5. **Explanations** are computed afterwards from the availability analysis, so they cost nothing
   at solve time.

## Development

```bash
uv venv && uv pip install -e ".[server,dev]"
pytest --cov
ruff check . && ruff format --check . && mypy
```

## License

Apache License 2.0. See [LICENSE](LICENSE). The Scenecall web application is licensed separately
under the AGPL-3.0.
