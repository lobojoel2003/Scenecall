<p align="center">
  <img src="docs/images/logo.svg" alt="" width="88" height="88">
</p>

<h1 align="center">Scenecall</h1>

<p align="center">
  <strong>Rehearsal schedules that keep the whole cast in the room.</strong><br>
  A rehearsal schedule solver for community theater, built on Google OR-Tools CP-SAT.
</p>

<p align="center">
  <a href="https://github.com/lobojoel2003/Scenecall/actions/workflows/ci.yml"><img alt="CI" src="https://github.com/lobojoel2003/Scenecall/actions/workflows/ci.yml/badge.svg"></a>
  <a href="https://github.com/lobojoel2003/Scenecall/releases/latest"><img alt="Latest release" src="https://img.shields.io/github/v/release/lobojoel2003/Scenecall?sort=semver&color=9b1c31"></a>
  <a href="LICENSE"><img alt="App license: AGPL-3.0" src="https://img.shields.io/badge/app-AGPL--3.0-blue"></a>
  <a href="solver/LICENSE"><img alt="Solver license: Apache-2.0" src="https://img.shields.io/badge/solver-Apache--2.0-green"></a>
  <a href="https://github.com/lobojoel2003/Scenecall/pkgs/container/scenecall-web"><img alt="Docker image" src="https://img.shields.io/badge/docker-ghcr.io-2496ed?logo=docker&logoColor=white"></a>
</p>

<p align="center">
  <img src="docs/images/schedule.png" alt="A solved schedule for A Midsummer Night's Dream: 96% of rehearsal items have their full cast, with the trade-offs listed beside the calendar" width="900">
</p>

Paste the scene breakdown or tick who is in each scene. Actors enter their conflicts on their
phones. Scenecall proposes a full calendar that rehearses the most scenes with everyone present,
follows the director's rules (block Act 1 before Act 2, music before choreography, full-cast
run-throughs on Saturdays) and explains every trade-off, such as *"Act 2, Scene 3 cannot have its
full cast until Thu 4 Mar. Marcus Bell is unavailable before then."* When a conflict changes, it
repairs the schedule with as few moves as possible and sends tomorrow's call only to the actors
affected.

## Why

Stage managers build rehearsal calendars by hand, crossing a scene breakdown with every cast
member's conflicts. With 30 or more actors and conflicts that change weekly, a schedule takes hours
and breaks whenever someone adds a dentist appointment. Directors end up calling actors who sit
idle, or discover too late that a scene never had its full cast.

- The [American Association of Community Theatre](https://aact.org/node/201) counts well over
  6,000 community theaters in the US, each typically staging four to six productions a year.
- After gathering every actor's dates, one small theater was
  ["shocked we found any time to have full rehearsals"](https://www.reddit.com/r/CommunityTheatre/comments/1ged374/let_me_ease_your_burden_of_working_with_conflict).
- Programmers keep starting their own solvers ([sceneslot](https://github.com/Android-Tipster/sceneslot),
  [rehearsal-scheduler](https://github.com/JMielbrecht/rehearsal-scheduler)), while hosted tools
  such as Cast98 are closed source with paid tiers for larger shows, and many companies still use a
  [printable conflict calendar](https://stageagent.com/resources/templates/rehearsal-conflict-calendar)
  and a spreadsheet.

Scenecall is open source, self-hostable, and its solver is a reusable library.

## What it does

| | |
|---|---|
| **Scene breakdown, your way.** Paste lines like `1.2 Quince's house: Quince, Bottom, Flute`, paste a grid straight from a spreadsheet, or tick a scene-by-character grid. Each scene gets a work plan (blocking, music, choreography, work-throughs) in minutes and sessions. | <img src="docs/images/scene-grid.png" alt="Scene by character tick grid" width="440"> |
| **Conflicts from phones.** Every actor gets a private link. No accounts, no app: tap *Free*, *Part* or *Can't* for each rehearsal, and see your own calls and a calendar feed. | <img src="docs/images/actor-phone.png" alt="An actor entering a partial conflict on a phone" width="220"> |
| **See the problem.** Availability heatmaps show, for every scene and day, whether the whole cast can be there. Usually the answer is "rarely", which is the point. | <img src="docs/images/availability.png" alt="Availability heatmap by scene and day" width="440"> |
| **Director's rules in plain English.** Act order, work order per scene, weekdays, date windows and a daily limit per person. Hard rules never break; soft rules bend only to keep more scenes with their full cast, and every bend is explained. | <img src="docs/images/rules.png" alt="The rules page" width="440"> |
| **Repairs, not rewrites.** When a published call breaks, Scenecall flags it, keeps what already happened, moves as little as possible and highlights each change. | <img src="docs/images/repair.png" alt="A repaired schedule with moved items highlighted" width="440"> |
| **Calls only to the people affected.** The call sheet remembers what each person was last told and messages only those whose call changed, by email, SMS or an outbox. | <img src="docs/images/calls.png" alt="The call sheet with changed calls" width="440"> |

Also included: iCal feeds for each actor and for the whole production, a daily cron endpoint for
tomorrow's calls, slot locks, schedule versions, optional password protection, and a complete demo
production (*A Midsummer Night's Dream*, 26 actors, 3 staff, realistic conflicts).

## Quick start

You need Docker. This runs Postgres, the solver and the web app, and creates the demo production:

```bash
git clone https://github.com/lobojoel2003/Scenecall.git
cd Scenecall
cp .env.example .env        # set ADMIN_PASSWORD and SOLVER_TOKEN before going public
docker compose up -d
```

Open http://localhost:3000, open the demo production, go to **Schedule** and press **Solve
schedule**. To build the images from your checkout instead of pulling released ones, run
`docker compose up -d --build`.

Prefer released images directly?

```bash
docker pull ghcr.io/lobojoel2003/scenecall-web:latest
docker pull ghcr.io/lobojoel2003/scenecall-solver:latest
```

## How it works

```mermaid
flowchart LR
    A["Actors<br/>(phone links)"] -->|conflicts| W
    SM["Stage manager"] -->|breakdown, calendar, rules| W
    W["Web app<br/>SvelteKit + Node"] <-->|SQL| DB[(Postgres)]
    W -->|"problem JSON"| S["Solver service<br/>FastAPI + OR-Tools CP-SAT"]
    S -->|"placements, explanations,<br/>changes, affected people"| W
    W -->|"calls: email / SMS / outbox"| A
    W -->|iCal feeds| CAL["Calendars"]
```

The web app turns a production into a generic scheduling problem: **tasks** (a scene's blocking
session, a music call, a run-through) that need a set of **people** for some minutes, **days** with
opening hours and rooms, **conflicts**, and **rules**. The solver
([`solver/`](solver/README.md)) then:

1. **Works out availability first.** For each task and day it computes the start times at which the
   whole cast is free. Those become the start variable's domain, so a task can only ever be placed
   with everyone present, and conflicts never appear as constraints.
2. **Models the day.** Each task gets one optional interval per feasible day; rooms are a cumulative
   resource and each person a no-overlap resource. Rules become precedence (with a max-end
   aggregate per group), domain filters or penalties, and linear daily caps.
3. **Solves in two phases.** Phase 1 maximises the weighted number of items rehearsed with their full
   cast. Phase 2 holds that coverage and minimises moves from the published schedule, bent soft
   rules, time people sit idle between their scenes, and lateness.
4. **Explains itself.** Afterwards it reads the availability analysis against the result to say what
   is missing, what is late and who is holding it back, which rule delayed what, and why each
   repair move happened.

The demo solves 43 items for 29 people over 28 rehearsal days in about 5 to 10 seconds, with the
full-cast coverage proven optimal.

## Configuration

The web app reads environment variables (see [`.env.example`](.env.example)):

| Variable | Purpose |
|---|---|
| `DATABASE_URL` | Postgres connection string. Migrations run on start (`MIGRATE_ON_START=false` to skip). |
| `SOLVER_URL`, `SOLVER_TOKEN` | Where the solver listens, and its bearer token. |
| `SOLVER_TIME_LIMIT` | Seconds per solve (default 10). |
| `ORIGIN` | Public URL, e.g. `https://calls.example.org`. Required behind a proxy for form posts. |
| `PUBLIC_BASE_URL` | Base for links in messages and feeds (defaults to the request origin). |
| `ADMIN_PASSWORD` | Protects stage-management pages. Actor links and feeds stay token-based. |
| `SMTP_URL`, `MAIL_FROM` | Send calls by email, e.g. `smtps://user:pass@smtp.example.org:465`. |
| `TWILIO_ACCOUNT_SID`, `TWILIO_AUTH_TOKEN`, `TWILIO_FROM` | Send calls by SMS. |
| `CRON_SECRET` | Enables `POST /api/cron/calls` (bearer token) to send tomorrow's calls daily. |
| `SCENECALL_DEMO` | `1` creates the demo production when the database is empty. |

The solver service reads `PORT`, `SCENECALL_SOLVER_TOKEN` and `SCENECALL_MAX_TIME_LIMIT`.

Send tomorrow's calls every evening with any scheduler:

```bash
curl -X POST -H "Authorization: Bearer $CRON_SECRET" https://calls.example.org/api/cron/calls
```

## Using the solver on its own

The solver is a separate Apache-2.0 Python package, so choirs, dance studios and other tools can
reuse it without the web app:

```bash
pip install "scenecall-solver[server] @ https://github.com/lobojoel2003/Scenecall/releases/download/v0.1.0/scenecall_solver-0.1.0-py3-none-any.whl"
scenecall-solve solver/examples/midsummer.json
```

See [`solver/README.md`](solver/README.md) for the Python API, the JSON schema and the HTTP
service. Every production in the web app also offers its exact solver input at
`/p/<production>/problem.json`.

## Development

You need Node.js 22, Python 3.11+, [uv](https://docs.astral.sh/uv/) and PostgreSQL 16.
[CONTRIBUTING.md](CONTRIBUTING.md) has the full set-up; in short:

```bash
(cd solver && uv venv && uv pip install -e ".[server,dev]" && uv run scenecall-solver-server) &
cd apps/web && cp .env.example .env && npm install && npm run dev
```

| Check | Solver (`solver/`) | Web app (`apps/web/`) |
|---|---|---|
| Lint and format | `uv run ruff check . && uv run ruff format --check .` | `npm run lint` |
| Types | `uv run mypy` (strict) | `npm run check` |
| Unit tests | `uv run pytest --cov` | `npm test` |
| End-to-end | | `npx playwright test` (Postgres, real solver, built app) |

The README screenshots are generated by `SCREENSHOTS=1 npx playwright test screenshots`.

```
.
├── apps/web/            SvelteKit app (AGPL-3.0): routes, Postgres migrations, tests
├── solver/              scenecall-solver (Apache-2.0): CP-SAT model, CLI, FastAPI service
├── docs/images/         README screenshots
├── scripts/version.sh   version checks and bumps
├── docker-compose.yml   Postgres + solver + web
└── .github/workflows/   CI and releases
```

## Versions, builds and releases

- **One version for everything.** [`VERSION`](VERSION) is the source of truth;
  `scripts/version.sh check` verifies that `apps/web/package.json` and the solver package agree,
  and `scripts/version.sh bump patch|minor|major` updates all three.
- **Build numbers.** CI stamps every image with the GitHub Actions run number and commit, shown as
  `0.1.0+build.42.abc1234` in the app footer, at `/api/version` and at the solver's `/version`.
- **Tags drive releases.** Pushing a tag `vX.Y.Z` runs the full test suite, publishes multi-arch
  images (`X.Y.Z`, `X.Y`, `latest`, `X.Y.Z-build.N`) to GHCR, and creates a GitHub release with
  notes from [CHANGELOG.md](CHANGELOG.md), the solver wheel and sdist, and checksums.
- **Main is always deployable.** Every push to `main` publishes `edge` and `sha-…` images.

## License

- The web app is licensed under the [GNU Affero General Public License v3.0](LICENSE): if you run a
  modified version as a service, share your changes.
- The solver library in [`solver/`](solver/) is licensed under the
  [Apache License 2.0](solver/LICENSE), so other tools can embed it.

Built with [Google OR-Tools](https://developers.google.com/optimization), [SvelteKit](https://svelte.dev),
[FastAPI](https://fastapi.tiangolo.com) and [PostgreSQL](https://www.postgresql.org).
