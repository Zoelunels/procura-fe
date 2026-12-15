# procura-fe

[![CI](https://github.com/Zoelunels/procura-fe/actions/workflows/ci.yml/badge.svg)](https://github.com/Zoelunels/procura-fe/actions/workflows/ci.yml)

The web app for **Procura**, a multi-tenant procurement platform: requisitions,
approval chains, budgets, purchase orders, vendor performance and an audit log.

This repository is the frontend only. It talks to
`procura-be` (a private repository) exclusively through the REST API documented in
[docs/api/API.md](docs/api/API.md), and builds and deploys on its own.

![Requisition approved](docs/screenshots/requisition-approved.png)

## Features

| Area | What you can do |
|---|---|
| Auth | Register an organization, sign in, switch organizations, sign out (synced across tabs) |
| Dashboard | Spend, open POs, average approval time, budget utilization, recent requisitions |
| Requisitions | Filter and search, create and edit drafts with line items and a live total in exact cents, submit, cancel |
| Approvals | Inbox of steps waiting for your role; approve with a comment or reject with a reason |
| Purchase orders | Issue from approved requisitions, record receipt with a quality rating, cancel |
| Vendors | Create, activate or suspend, view performance (on-time rate, quality, lead time, spend) |
| Budgets | Create, adjust (cannot drop below funds in use), see reserved, committed and available |
| Reports | Spend by vendor for a date range, budget utilization |
| Audit log | Filterable, append-only history (admin and auditor) |
| Members and rules | Admins manage roles and the approval chain |

Navigation and buttons follow the user's role and the `actions` flags the backend
returns. The backend enforces every rule again; the UI only reflects it.

| | |
|---|---|
| ![Dashboard](docs/screenshots/dashboard.png) | ![Requisition form](docs/screenshots/requisition-form.png) |
| ![Approvals](docs/screenshots/approvals-inbox.png) | ![Purchase order](docs/screenshots/purchase-order.png) |
| ![Budgets](docs/screenshots/budgets.png) | ![Audit log](docs/screenshots/audit-log.png) |

The screenshots were captured automatically by the Playwright E2E run against
the real API.

## Stack

React 19 · TypeScript · Vite 8 · React Router 8 · TanStack Query 5 ·
react-hook-form + zod 4 · Tailwind CSS 4 · Vitest + Testing Library · Playwright.

## Quick start

You need a running procura-be; see its README (`docker compose up` there gives
you one on port 8080).

```bash
bun install
cp .env.example .env     # VITE_API_URL=http://localhost:8080
bun run dev              # http://localhost:5173
```

Sign in with a seeded user such as `requester@northwind.test` (password:
procura-be's `SEED_PASSWORD`, default `Procura-demo-2026`), or register a new
organization. The backend must list `http://localhost:5173` in `CORS_ORIGINS`
(the default does).

| Script | What it does |
|---|---|
| `bun run dev` | Vite dev server on port 5173 |
| `bun run build` | Typecheck and production build to `dist/` |
| `bun run preview` | Serve the production build on port 4173 |
| `bun run lint` | oxlint |
| `bun run typecheck` | `tsc -b` |
| `bun run test` | Vitest unit and component tests (no backend needed) |
| `bun run e2e` | Playwright against a running procura-be |

## Verified state

These are the results as last run locally on 2026-12-13:

- `bun run test`: **39 tests passed** in 3 files.
- `bun run e2e`: **5 of 5 passed** against a real procura-be and PostgreSQL
  (Microsoft Edge via `PW_CHANNEL=msedge`).
- `bun run build`: succeeds; the largest chunk is 99 kB gzipped.
- `bun run typecheck`: clean. `bun run lint`: 0 errors, 4 fast-refresh warnings.
- `bun audit`: no known vulnerabilities (204 packages).
- `docker build` + run: serves the SPA with deep-link fallback, security headers
  and `/healthz`.

GitHub Actions (`.github/workflows/ci.yml`) passes on `main`, including the E2E
job that starts procura-be from its own private repository (read-only deploy key) and runs Playwright against it.

## Documentation

[ARCHITECTURE.md](ARCHITECTURE.md) · [API.md](API.md) · [DATABASE.md](DATABASE.md) ·
[SECURITY.md](SECURITY.md) · [TESTING.md](TESTING.md) · [DEPLOYMENT.md](DEPLOYMENT.md) ·
[CONTRIBUTING.md](CONTRIBUTING.md)

## Known limitations

- `VITE_API_URL` is baked in at build time, so one image targets one API.
- The session token is kept in `localStorage` (see SECURITY.md for the trade-off).
- No offline support or optimistic updates; lists refetch after each action.
- English only; no i18n framework.
- Charts are simple CSS bars, not a charting library.

## License

MIT. See [LICENSE](LICENSE).
