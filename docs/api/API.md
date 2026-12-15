# Procura API

Base URL: `http://localhost:8080/api/v1` (health checks live at the root).
Version: 1.0.0. Breaking changes will ship under `/api/v2`.

`tests/integration/contract.test.ts` checks that every `### METHOD /path` heading
below matches a route registered in the app, and the reverse. CI fails if they
drift apart.

## Conventions

**Authentication.** Send `Authorization: Bearer <token>`. You get a token from
`/auth/register` or `/auth/login`. Tokens are HS256 JWTs that expire after
`JWT_TTL_SECONDS` (8 hours by default). A token identifies a *user*, not an
organization. Tenant routes look like `/orgs/:orgId/...`, and membership is checked
on every request. Non-members get **404** rather than 403, so callers cannot probe
whether an organization exists.

**Money.** Every amount is an integer number of minor units (`…Cents`), in the
organization's currency (`currency` on the membership). Amounts are never floats.

**Dates.** Timestamps are ISO-8601 UTC strings. Calendar dates such as `neededBy`
and `expectedDeliveryDate` are `YYYY-MM-DD`.

**Lists** return:
```json
{ "data": [ ... ], "page": { "limit": 20, "offset": 0, "total": 57 } }
```
`limit` must be between 1 and 100 (default 20). `offset` must be ≥ 0.

**Errors** all use one shape:
```json
{ "error": { "code": "BUDGET_EXCEEDED", "message": "Budget does not have enough available funds",
             "details": { "availableCents": 1000, "requestedCents": 1001 }, "requestId": "…" } }
```

| HTTP | code | When |
|---|---|---|
| 400 | `VALIDATION_ERROR` | Body, query or path failed validation (`details` lists `{path, message}`); malformed JSON; a referenced record that is not in this org |
| 401 | `UNAUTHENTICATED` | Missing, invalid or expired token; bad credentials |
| 403 | `FORBIDDEN` | Role lacks the permission; separation-of-duties rule (`details.reason`: `SELF_APPROVAL`, `ROLE_MISMATCH`, `ALREADY_DECIDED_STEP`) |
| 404 | `NOT_FOUND` | Record not found **in this org**, or the caller is not a member |
| 409 | `INVALID_STATE` | Action not allowed in the current status (e.g. editing a submitted requisition) |
| 409 | `BUDGET_EXCEEDED` | Not enough available budget |
| 409 | `CONFLICT` | Unique value already taken; a PO already exists |
| 422 | `BUSINESS_RULE` | Request is valid but breaks a rule (inactive vendor, last admin, zero total, …) |
| 429 | `RATE_LIMITED` | Too many login or registration attempts; see `Retry-After` |
| 500 | `INTERNAL` | Unexpected error. Details are logged, never returned |

Every response carries `X-Request-Id`. A well-formed incoming `X-Request-Id`
(1–64 characters, `[A-Za-z0-9._-]`) is reused; otherwise the server generates one.

**CORS.** Only origins listed in `CORS_ORIGINS` are allowed. Methods: GET, POST,
PUT, PATCH, DELETE. Request headers: `Authorization`, `Content-Type`,
`X-Request-Id`. `X-Request-Id` is exposed to the browser. Credentials (cookies)
are not used.

**Roles.** `admin`, `finance`, `approver`, `requester`, `auditor`. Each endpoint
lists who may call it; "member" means any role.

---

## Health

### GET /health
Liveness. `200 {"status":"ok","version":"1.0.0"}`.

### GET /health/ready
Readiness, including the database. `200 {"status":"ready","database":"ok"}` or
`503 {"status":"unavailable","database":"unreachable"}`.

## Auth

### POST /auth/register
Creates a user and a new organization in one transaction; the caller becomes its
admin. It also installs the default approval rules (level 1: approver for any amount;
level 2: finance from 1,000,000 cents). Rate-limited per client IP.

Request:
```json
{ "email": "ana@example.com", "password": "at-least-10-chars-1", "fullName": "Ana Diaz",
  "organizationName": "Acme Ltd", "organizationSlug": "acme", "currency": "USD" }
```
- `password`: 10–200 characters, containing at least one letter and one digit
- `organizationSlug`: `^[a-z0-9][a-z0-9-]{1,62}$`, unique
- `currency`: ISO-4217 code (optional, default `USD`)

`201`:
```json
{ "token": "eyJ…", "user": { "id": "uuid", "email": "ana@example.com", "fullName": "Ana Diaz" },
  "memberships": [ { "orgId": "uuid", "orgName": "Acme Ltd", "slug": "acme", "role": "admin", "currency": "USD" } ] }
```
Errors: `400`, `409` (email or slug taken), `429`.

### POST /auth/login
`{ "email": "…", "password": "…" }` returns `200` with the same shape as register.
An unknown email and a wrong password both return the same `401`, and take the same
time. Rate-limited per IP + email (`LOGIN_RATE_LIMIT` attempts per
`LOGIN_RATE_WINDOW_SECONDS`).

### GET /auth/me
`200 { "user": {…}, "memberships": [ … ] }`.

### GET /orgs
The caller's memberships: `200 { "data": [ { "orgId", "orgName", "slug", "role", "currency" } ] }`.

## Members

### GET /orgs/:orgId/members
Roles: admin, auditor. Query: `role`, `q` (name or email), `limit`, `offset`.
Items: `{ userId, email, fullName, role, joinedAt }`.

### POST /orgs/:orgId/members
Role: admin. `{ "email", "fullName", "role", "password"? }`. If the email has no
account yet, one is created and `password` is required. `201 { userId, email,
fullName, role }`. Returns `409` if the user is already a member.

### PATCH /orgs/:orgId/members/:userId
Role: admin. `{ "role": "finance" }`. Returns `422` if this would leave the org
with no admin.

### DELETE /orgs/:orgId/members/:userId
Role: admin. Returns `204`, or `422` if this would remove the last admin.

## Vendors

Vendor: `{ id, name, taxId, email, phone, category, status, createdAt, updatedAt }`.
`status` is one of `pending`, `active`, `suspended`. New vendors start as `pending`;
only `active` vendors can be used on requisitions and POs.

### GET /orgs/:orgId/vendors
Role: member. Query: `status`, `category`, `q` (name or tax id), `limit`, `offset`.
Requesters only ever see `active` vendors.

### POST /orgs/:orgId/vendors
Roles: admin, finance. `{ "name", "taxId"?, "email"?, "phone"?, "category"? }` returns
`201`. Name and tax id are unique per org (`409`).

### GET /orgs/:orgId/vendors/:id
Role: member. Requesters get `404` for vendors that are not active.

### PATCH /orgs/:orgId/vendors/:id
Roles: admin, finance. Any subset of the create fields plus `status`. Status
changes are audited as `vendor.active` / `vendor.suspended` / `vendor.pending`.

### GET /orgs/:orgId/vendors/:id/performance
Roles: admin, finance, approver, auditor.
```json
{ "vendorId": "uuid", "purchaseOrders": 4, "received": 3, "open": 1, "cancelled": 0,
  "totalSpendCents": 1250000, "onTime": 2, "onTimeRate": 0.667,
  "averageQuality": 4.33, "averageLeadTimeDays": 6.5 }
```
A delivery counts as on time when it was received (UTC date) on or before
`expectedDeliveryDate`. Rates are `null` until something has been received.

## Budgets

Budget: `{ id, code, name, department, fiscalYear, amountCents, reservedCents,
committedCents, availableCents, createdAt, updatedAt }`.
`availableCents = amountCents - reservedCents - committedCents`, and it can never be
negative (database CHECK constraint).

### GET /orgs/:orgId/budgets
Role: member. Query: `fiscalYear`, `department`, `limit`, `offset`.

### POST /orgs/:orgId/budgets
Roles: admin, finance.
`{ "code": "IT-OPS", "name", "department", "fiscalYear": 2026, "amountCents": 5000000 }`.
`code` matches `^[A-Z0-9][A-Z0-9_-]{1,31}$` (input is upper-cased) and is unique
per org and fiscal year. `amountCents` must be between 0 and 1,000,000,000,000.

### GET /orgs/:orgId/budgets/:id
Role: member.

### PATCH /orgs/:orgId/budgets/:id
Roles: admin, finance. `{ name?, department?, amountCents? }`. Returns `422` if
`amountCents` would drop below `reserved + committed`. The row is locked, so a
concurrent reservation cannot slip in between the check and the update.

## Approval rules

Rule: `{ level: 1..10, minAmountCents, approverRole: "approver" | "finance" | "admin" }`.
On submit, every rule with `minAmountCents <= total` becomes an approval step,
ordered by level. If no rule matches, the requisition is approved on submit
(`requisition.auto_approved` in the audit log).

### GET /orgs/:orgId/approval-rules
Role: member. `200 { "data": [rule, …] }`.

### PUT /orgs/:orgId/approval-rules
Role: admin. `{ "rules": [rule, …] }` (at most 10) replaces the whole set atomically.
Levels must be unique, and thresholds must not decrease as the level rises
(`400`). Requisitions already submitted keep the steps they were given.

## Requisitions

Statuses and transitions:

| From | Action | To | Budget effect |
|---|---|---|---|
| draft | submit | submitted / approved (no rule) | reserved += total |
| draft | cancel | cancelled | – |
| submitted | approve (not last step) | submitted | – |
| submitted | approve (last step) | approved | – |
| submitted | reject | rejected | reserved −= total |
| submitted / approved | cancel | cancelled | reserved −= total |
| approved | issue PO | ordered | reserved −= total, committed += total |
| ordered | cancel PO | cancelled | committed −= total |

Detail object:
```json
{ "id": "uuid", "number": "REQ-000012", "title": "…", "justification": "…", "status": "submitted",
  "totalCents": 1200000, "neededBy": "2026-12-31", "createdAt": "…", "updatedAt": "…",
  "submittedAt": "…", "decidedAt": null,
  "requesterId": "uuid", "requesterName": "…", "budgetId": "uuid", "budgetCode": "IT-OPS", "budgetName": "…",
  "vendorId": "uuid", "vendorName": "…", "purchaseOrderId": null, "purchaseOrderNumber": null,
  "items": [ { "id", "position": 1, "description", "quantity": 2, "unitPriceCents": 500000, "lineTotalCents": 1000000 } ],
  "steps": [ { "stepNo": 1, "requiredRole": "approver", "status": "approved", "decidedBy": "uuid",
               "decidedByName": "…", "decidedAt": "…", "comment": "…" } ],
  "actions": { "canEdit": false, "canSubmit": false, "canCancel": true, "canDecide": false, "canIssuePurchaseOrder": false } }
```
The server computes `actions` for the calling user. The frontend uses it to show
or hide buttons, but the server enforces every rule again on the action itself.

### GET /orgs/:orgId/requisitions
Role: member. Query: `status`, `mine=true|false`, `q` (title or number), `budgetId`,
`vendorId`, `limit`, `offset`. Requesters only ever see their own requisitions.
Items: `{ id, number, title, status, totalCents, createdAt, submittedAt, requesterId,
requesterName, budgetCode, vendorName }`.

### POST /orgs/:orgId/requisitions
Roles: admin, finance, approver, requester (not auditor). Creates a **draft**.
```json
{ "title": "Lab servers", "justification": "…", "budgetId": "uuid", "vendorId": "uuid",
  "neededBy": "2026-12-31",
  "items": [ { "description": "Server", "quantity": 2, "unitPriceCents": 500000 } ] }
```
- 1–50 items; `quantity` from 1 to 1,000,000; `unitPriceCents` ≥ 0
- The total is computed exactly on the server and capped at 1,000,000,000,000
- `vendorId` is optional on a draft but, if given, must be an active vendor (`422`)

Returns `201` with the detail object.

### GET /orgs/:orgId/requisitions/:id
Role: member. Requesters get `404` for other people's requisitions.

### PATCH /orgs/:orgId/requisitions/:id
Requester only, and only while in draft (otherwise `409 INVALID_STATE`). Takes any
subset of the create fields; `items`, when present, replaces all line items.

### POST /orgs/:orgId/requisitions/:id/submit
Requester only. Builds the approval steps and reserves the total against the
budget, atomically. Returns `409 BUDGET_EXCEEDED` with `{ availableCents,
requestedCents }` when the budget cannot cover it, `422` for a zero total or an
inactive vendor, and `409` if the requisition is not a draft.

### POST /orgs/:orgId/requisitions/:id/approve
Roles: admin, finance, approver. `{ "comment"? }`. Approves the lowest pending
step. Returns `403` with `details.reason`:
- `SELF_APPROVAL`: you are the requester
- `ROLE_MISMATCH`: the step needs another role (admins may decide any step)
- `ALREADY_DECIDED_STEP`: you already decided an earlier step of this requisition

Returns `409` if the requisition is not `submitted`.

### POST /orgs/:orgId/requisitions/:id/reject
Same rules as approve. `{ "comment": "reason" }` (required, at least 3 characters).
Remaining steps become `skipped`, and the reservation is released.

### POST /orgs/:orgId/requisitions/:id/cancel
The requester, or an admin. `{ "comment"? }`. Allowed from draft, submitted or
approved. Any reservation is released.

## Approvals

### GET /orgs/:orgId/approvals/pending
Roles: admin, finance, approver. Requisitions whose current step the caller can
decide. Their own requisitions, and any they already decided a step of, are left
out. Items: `{ id, number, title, totalCents, submittedAt, requesterName,
budgetCode, stepNo, requiredRole, totalSteps }`.

## Purchase orders

PO detail: `{ id, number: "PO-000004", status: "issued" | "received" | "cancelled",
totalCents, issuedAt, expectedDeliveryDate, receivedAt, qualityRating, receiptNotes,
cancelledAt, requisitionId, requisitionNumber, requisitionTitle, vendorId, vendorName,
issuedByName, items: [ { position, description, quantity, unitPriceCents,
lineTotalCents } ] }`.

### GET /orgs/:orgId/purchase-orders
Roles: admin, finance, approver, auditor. Query: `status`, `vendorId`, `q` (number or
vendor), `limit`, `offset`.

### GET /orgs/:orgId/purchase-orders/:id
Roles: admin, finance, approver, auditor.

### POST /orgs/:orgId/purchase-orders
Roles: admin, finance.
`{ "requisitionId": "uuid", "expectedDeliveryDate": "2026-12-20", "vendorId"? }`.
The requisition must be `approved`; the vendor (from the body or the requisition)
must be active. Copies the line items and moves the funds from reserved to
committed. At most one PO per requisition: a second attempt, including concurrent
ones, gets `409`.

### POST /orgs/:orgId/purchase-orders/:id/receive
Roles: admin, finance. `{ "qualityRating": 1..5, "receivedAt"?: ISO datetime,
"notes"? }`. Only `issued` POs can be received. `receivedAt` cannot be in the future
or before the PO was issued (`422`).

### POST /orgs/:orgId/purchase-orders/:id/cancel
Roles: admin, finance. `{ "reason": "…" }`. Only `issued` POs can be cancelled.
Releases the committed funds and cancels the requisition.

## Audit log

### GET /orgs/:orgId/audit-logs
Roles: admin, auditor. Query: `entityType`, `entityId`, `actorId`, `action`, `from`,
`to` (ISO datetimes), `limit`, `offset`. Newest first.
Items: `{ id, action, entityType, entityId, data, actorId, actorName, requestId,
createdAt }`. Each record is written in the same transaction as the change it
describes. The table is append-only (enforced by a database trigger).

Actions: `organization.created`, `member.added`, `member.role_changed`,
`member.removed`, `vendor.created`, `vendor.updated`, `vendor.<status>`,
`budget.created`, `budget.updated`, `approval_rules.replaced`,
`requisition.created`, `requisition.updated`, `requisition.submitted`,
`requisition.auto_approved`, `requisition.step_approved`, `requisition.approved`,
`requisition.rejected`, `requisition.cancelled`, `purchase_order.issued`,
`purchase_order.received`, `purchase_order.cancelled`.

## Reports

All report endpoints: roles admin, finance, approver, auditor.

### GET /orgs/:orgId/reports/summary
```json
{ "requisitionsByStatus": { "draft": 1, "submitted": 2, "approved": 0, "rejected": 1, "cancelled": 0, "ordered": 3 },
  "openPurchaseOrders": 1, "receivedPurchaseOrders": 2, "totalSpendCents": 4200000,
  "totalBudgetCents": 9000000, "reservedCents": 300000, "committedCents": 4200000,
  "averageApprovalHours": 26.5 }
```
`averageApprovalHours` is the average time from submission to final approval, and
`null` while there is no data.

### GET /orgs/:orgId/reports/spend-by-vendor
Query: `from`, `to` (`YYYY-MM-DD`, inclusive, by PO issue date). Cancelled POs are
excluded. `{ "data": [ { vendorId, vendorName, purchaseOrders, spendCents } ] }`,
highest spend first.

### GET /orgs/:orgId/reports/budget-utilization
Query: `fiscalYear`. `{ "data": [ { budgetId, code, name, department, fiscalYear,
amountCents, reservedCents, committedCents, availableCents, utilization } ] }`.
`utilization = (reserved + committed) / amount`, from 0 to 1.
