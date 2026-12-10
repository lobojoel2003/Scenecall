"""HTTP service around the solver (install with ``pip install scenecall-solver[server]``).

Endpoints
---------
``POST /v1/solve``  Problem JSON in, Solution JSON out (repairs when ``previous`` is set).
``GET  /healthz``   Liveness probe.
``GET  /version``   Version, build number and commit.

Set ``SCENECALL_SOLVER_TOKEN`` to require ``Authorization: Bearer <token>``.
"""

from __future__ import annotations

import hmac
import logging
import os
from typing import Annotated, Any

from fastapi import Depends, FastAPI, Header, HTTPException
from fastapi.concurrency import run_in_threadpool

from .buildinfo import build_info
from .model import Problem, Solution
from .solve import solve

log = logging.getLogger("scenecall.solver")

MAX_TIME_LIMIT = float(os.environ.get("SCENECALL_MAX_TIME_LIMIT", "60"))


def _auth(authorization: Annotated[str | None, Header()] = None) -> None:
    token = os.environ.get("SCENECALL_SOLVER_TOKEN")
    if not token:
        return
    expected = f"Bearer {token}"
    if not authorization or not hmac.compare_digest(authorization, expected):
        raise HTTPException(status_code=401, detail="invalid or missing bearer token")


def create_app() -> FastAPI:
    info = build_info()
    app = FastAPI(
        title="Scenecall solver",
        version=info["version"],
        description="Rehearsal schedule solver built on OR-Tools CP-SAT.",
    )

    @app.get("/healthz")
    def healthz() -> dict[str, str]:
        return {"status": "ok"}

    @app.get("/version")
    def version() -> dict[str, Any]:
        return build_info()

    @app.post("/v1/solve", response_model=Solution, dependencies=[Depends(_auth)])
    async def solve_endpoint(problem: Problem) -> Solution:
        problem.options.time_limit = min(problem.options.time_limit, MAX_TIME_LIMIT)
        log.info(
            "solve: %d tasks, %d days, %d people, %d conflicts, repair=%s",
            len(problem.tasks),
            len(problem.days),
            len(problem.people),
            len(problem.conflicts),
            problem.previous is not None,
        )
        return await run_in_threadpool(solve, problem)

    return app


app = create_app()


def run() -> None:  # pragma: no cover - thin wrapper
    import uvicorn

    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s %(message)s")
    uvicorn.run(
        "scenecall_solver.server:app",
        host=os.environ.get("HOST", "0.0.0.0"),
        port=int(os.environ.get("PORT", "8000")),
        workers=int(os.environ.get("WEB_CONCURRENCY", "1")),
    )
