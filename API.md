# API integration

The authoritative contract is **procura-be `API.md` (v1)**. This frontend
depends only on that document, never on backend source.

## Base URL

`VITE_API_URL` (build time), default `http://localhost:8080`. All calls go to
`${VITE_API_URL}/api/v1/...`.

## Typed client

`src/lib/api.ts` exposes one function per backend endpoint, and `src/lib/types.ts`
mirrors the response shapes.

| Client function | Endpoint |
|---|---|
| `api.auth.register / login / me` | `POST /auth/register`, `POST /auth/login`, `GET /auth/me` |
| `api.members.list / add / setRole / remove` | `GET/POST /orgs/:orgId/members`, `PATCH/DELETE /orgs/:orgId/members/:userId` |
| `api.vendors.list / get / create / update / performance` | `/orgs/:orgId/vendors[/:id[/performance]]` |
| `api.budgets.list / get / create / update` | `/orgs/:orgId/budgets[/:id]` |
| `api.rules.list / replace` | `GET/PUT /orgs/:orgId/approval-rules` |
| `api.requisitions.list / get / create / update` | `/orgs/:orgId/requisitions[/:id]` |
| `api.requisitions.submit / approve / reject / cancel` | `POST /orgs/:orgId/requisitions/:id/{submit,approve,reject,cancel}` |
| `api.approvals.pending` | `GET /orgs/:orgId/approvals/pending` |
| `api.purchaseOrders.list / get / create / receive / cancel` | `/orgs/:orgId/purchase-orders[/:id[/receive,/cancel]]` |
| `api.audit.list` | `GET /orgs/:orgId/audit-logs` |
| `api.reports.summary / spendByVendor / budgetUtilization` | `GET /orgs/:orgId/reports/*` |
| `api.health` | `GET /health/ready` |

## Conventions relied on

- **Auth:** `Authorization: Bearer <token>` from login or register. The client
  reads `exp` from the JWT only to drop expired sessions early; it never trusts
  claims for authorization.
- **Errors:** `{ error: { code, message, details?, requestId } }`, turned into
  `ApiError`. Codes handled specifically: `VALIDATION_ERROR` (field errors),
  `UNAUTHENTICATED` (sign out), `BUDGET_EXCEEDED` (available vs. requested
  message), `CONFLICT` (duplicate messages), `RATE_LIMITED` (login message).
- **Lists:** `{ data, page: { limit, offset, total } }` drive `Pagination`.
- **Money:** integer `…Cents` fields; formatting uses the membership `currency`.
- **CORS:** the backend must allow this app's origin. No cookies or credentials
  mode are used.

## Keeping the contract in sync

- Types are maintained by hand against API.md. When the backend contract
  changes, update `types.ts` and `api.ts` in the same release.
- Component tests mock `fetch` with the documented shapes. The Playwright suite
  runs against the real backend and catches shape drift that mocks would hide.
