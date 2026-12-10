# Contributing to Scenecall

Thanks for helping stage managers get their evenings back. Bug reports, ideas from people who run
rehearsals, and pull requests are all welcome.

## Set up

You need Node.js 22, Python 3.11+, [uv](https://docs.astral.sh/uv/) and PostgreSQL 16 (or Docker).

```bash
# Database
docker run -d --name scenecall-db -p 5432:5432 \
  -e POSTGRES_USER=scenecall -e POSTGRES_PASSWORD=scenecall -e POSTGRES_DB=scenecall postgres:16-alpine

# Solver service on :8000
cd solver
uv venv && uv pip install -e ".[server,dev]"
uv run scenecall-solver-server

# Web app on :5173 (in another terminal)
cd apps/web
cp .env.example .env
npm install
npm run dev
```

Open http://localhost:5173 and press **Try the demo production**.

## Checks

Run what CI runs before opening a pull request:

```bash
# Solver
cd solver
uv run ruff check . && uv run ruff format --check . && uv run mypy && uv run pytest --cov

# Web app
cd apps/web
npm run check && npm run lint && npm test
npx playwright test          # end-to-end: needs Postgres; starts the solver and the app itself
```

## Pull requests

- Keep each pull request to one change, with tests for behaviour you add or fix.
- Explanations shown to stage managers are product copy: keep them short, concrete and kind.
- Solver changes should keep the schedule checker in `solver/tests/conftest.py` passing; it
  verifies every placement independently of the model.
- Use [Conventional Commits](https://www.conventionalcommits.org/) for commit messages
  (`feat(solver): ...`, `fix(web): ...`).

## Releases

Maintainers release from `main`:

```bash
scripts/version.sh bump minor        # updates VERSION, package.json and the solver version
# add a "## [x.y.z]" section to CHANGELOG.md
git commit -am "chore(release): vX.Y.Z"
git tag -a vX.Y.Z -m "Scenecall vX.Y.Z"
git push origin main vX.Y.Z          # the Release workflow does the rest
```

## Licensing of contributions

The web app (`apps/web`) is AGPL-3.0 and the solver (`solver`) is Apache-2.0. By contributing you
agree that your contribution is licensed under the license of the part of the project it changes.
