# Security policy

## Supported versions

Security fixes go into the latest release. Please upgrade to the newest `0.x` version.

## Reporting a vulnerability

Please report vulnerabilities privately through
[GitHub security advisories](https://github.com/lobojoel2003/Scenecall/security/advisories/new)
rather than in a public issue. Include steps to reproduce and the version you tested
(`/api/version` shows it). You will get an answer within a week.

## Deployment notes

- Set `ADMIN_PASSWORD` unless Scenecall runs on a private network. Actor links and calendar feeds
  stay reachable without it by design; they carry long random tokens, so treat them like
  passwords. If one leaks, use **New private link** for that person on the Cast page: the old
  link and calendar feed stop working at once and their conflicts are kept.
- Set `SOLVER_TOKEN` (web) and `SCENECALL_SOLVER_TOKEN` (solver) to the same secret, and do not
  expose the solver port publicly.
- Set `ORIGIN` to the public URL so form submissions pass SvelteKit's CSRF check, and serve it
  over HTTPS.
