# Testing

## Unit and component tests (Vitest)

```bash
bun run test
```

No backend is needed: `src/test/utils.tsx` replaces `fetch` with a small router
that returns documented API shapes, and renders the real route table in a memory
router with the real providers.

| File | Covers |
|---|---|
| `src/lib/format.test.ts` | Money parsing without float errors, formatting, round-trips |
| `src/lib/api.test.ts` | Auth header, query strings, error envelope → `ApiError`, field errors, 401 sign-out (and *not* on a failed login), network errors, 204 |
| `src/pages/pages.test.tsx` | Login validation, server errors and redirect; role-based navigation; redirects without a session, for foreign orgs and for expired tokens; approve with comment; reject requires a reason; budget-refusal message; 404 state; requisition form validation, live total and payload |

Last local run (2026-12-13): **3 files, 39 tests, all passed.**

## End-to-end (Playwright, real backend)

`e2e/procurement.spec.ts` drives the real UI against a running procura-be and
PostgreSQL, with no mocks:

1. An admin registers an organization.
2. The admin adds approver, finance and requester members, creates and activates
   a vendor, and creates a budget, all through the UI.
3. The requester sees no admin navigation. An over-budget requisition is saved
   as a draft but refused on submit, with both amounts shown. A valid
   two-line-item requisition is submitted.
4. The approver sees the pending badge, approves with a comment, and the
   requester sees the result but no Approve button.
5. Finance issues the PO, records the receipt (rating 4) and checks the budget
   (committed and available), vendor performance (100% on time) and the
   dashboard. The admin finds the actions in the audit log.
6. Calling the API directly as the requester returns 403 for the audit log.

```bash
# 1. Start procura-be (its docker compose, or bun run dev) on :8080
# 2. Run:
bunx playwright install chromium     # once; or use an installed browser:
PW_CHANNEL=msedge bun run e2e         # Windows with Edge, no browser download
E2E_SCREENSHOTS=docs/screenshots bun run e2e   # also refresh the README screenshots
```

`E2E_API_URL` overrides the API location (default `http://localhost:8080`).
Each run creates a uniquely named organization, so runs never collide.

Last local run (2026-12-13, Edge, procura-be on Bun, PostgreSQL 17):
**5 passed (20.1 s).**

## CI

`.github/workflows/ci.yml` runs lint, typecheck, unit tests, a production build,
`bun audit`, gitleaks and a Docker smoke test. An `e2e` job checks out
`procura-be` from the same GitHub owner, starts it with Docker Compose, and runs
Playwright with Chromium. It passes on `main` (5 passed in the first green run,
2026-12-13).
