# Changelog

All notable changes to Scenecall are documented here. The format follows
[Keep a Changelog](https://keepachangelog.com/en/1.1.0/) and the project uses
[Semantic Versioning](https://semver.org/). The web app and the solver share one version number.

## [Unreleased]

## [0.1.0] - 2026-12-10

First public release.

### Solver (`scenecall-solver`, Apache-2.0)

- CP-SAT model that schedules rehearsal items only when everyone they need is free, using
  per-day availability as the start-time domain.
- Two-phase objective: rehearse the most items with their full cast (proven optimal when time
  allows), then minimise moves, bent soft rules, idle time between calls and lateness.
- Director rules: ordering (globally or per scene), weekdays, date windows and a daily limit per
  person, each hard or soft.
- Rooms as a shared resource, so music and choreography can run in parallel on busy days.
- Repair mode: keeps what already happened, moves as little as possible, reports changes and the
  people affected.
- Plain-language explanations, such as "Act 2, Scene 3 cannot have its full cast until Thu 4 Mar.
  Marcus Bell is unavailable before then."
- `scenecall-solve` command line tool and a FastAPI service with optional bearer-token auth.

### Web app (AGPL-3.0)

- Scene breakdown by pasting text or a spreadsheet grid, or by ticking a scene-by-character grid.
- Cast and crew with private links: actors enter conflicts on their phones, no accounts needed.
- Rehearsal calendar from a weekly pattern, with availability heatmaps by scene and by person.
- Draft schedules with coverage, trade-offs, change highlighting, slot locks and publishing.
- Automatic "needs repair" flag when a new conflict breaks a published call.
- Call sheets that message only the people whose call changed, by email (SMTP), SMS (Twilio) or
  an outbox when neither is configured.
- iCal feeds for every actor and for the whole production; cron endpoint for daily calls.
- Optional single-password protection for stage-management pages.
- Demo production: *A Midsummer Night's Dream* with 26 actors, 3 staff and realistic conflicts.

### Delivery

- Docker images for both services on GHCR (`linux/amd64`, `linux/arm64`), `docker compose`
  quick start, CI for tests, lint, type checks and end-to-end tests, and tag-driven releases with
  build numbers.

[Unreleased]: https://github.com/lobojoel2003/Scenecall/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/lobojoel2003/Scenecall/releases/tag/v0.1.0
