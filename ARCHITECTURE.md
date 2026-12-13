# Architecture

```mermaid
flowchart LR
  subgraph Browser
    R[React Router 8<br/>lazy route modules] --> P[Pages]
    P --> Q[TanStack Query<br/>cache, loading/error state]
    P --> F[react-hook-form + zod<br/>client validation]
    Q --> C[lib/api.ts<br/>typed endpoint map]
    A[AuthProvider<br/>session in localStorage] --> C
  end
  C -- "fetch, JSON<br/>Authorization: Bearer" --> BE[(procura-be REST API)]
```

## Layout

```
src/
  main.tsx                 QueryClient (no retries on 4xx), AuthProvider, RouterProvider
  router.tsx               route table; pages lazy-loaded per route (code splitting)
  components/
    Layout.tsx             org shell: header, org switcher, role-filtered nav, pending badge
    ui.tsx                 Button, Field, Input, Select, Modal (<dialog>), DataTable, Pagination,
                           StatusBadge, EmptyState, ErrorState, Stat, ProgressBar
  lib/
    api.ts                 fetch wrapper, ApiError, typed endpoints matching procura-be API.md
    types.ts               response and request types (the contract, mirrored)
    auth.tsx               session storage, expiry check, cross-tab sync, 401 → sign out
    org.ts                 useOrg(): membership for the :orgId route param
    permissions.ts         UI-only capability matrix (hides nav and buttons)
    format.ts              integer-cents money parsing and formatting, dates
    requisition-form.ts    form schema, live total, form → API mapping
  pages/                   one module per area (dashboard, requisitions, approvals, …)
  test/                    Vitest setup, fetch mock router, render helpers
e2e/                       Playwright specs (real backend)
```

## Key decisions

| Decision | Why |
|---|---|
| **Server state in TanStack Query, no global store** | Almost all state is server data. Query provides caching, refetching, and loading and error states. Local UI state stays in components. Mutations invalidate the related query keys (requisitions, budgets, approvals, reports) |
| **Backend-computed `actions`** | The requisition detail shows Edit, Submit, Approve and Issue PO from `actions.*` flags the API computes for the current user. The UI never re-implements approval rules, so it cannot drift from them |
| **UI-only permission matrix** | `lib/permissions.ts` hides navigation a role cannot use. It is a convenience: the API returns 403 or 404 regardless |
| **Money as integer cents, parsed from strings** | `parseMoneyToCents("0.29")` returns `29` exactly, with no float multiplication. Totals are summed in cents and formatted without `toFixed` on currency values |
| **URL as filter state** | Requisition filters and pagination live in the query string, so views are shareable and the Back button works |
| **Native `<dialog>` modals** | Built-in focus trapping, Esc to close and a backdrop, with no modal library |
| **Lazy routes + vendor chunks** | The initial load is the shell and auth pages; each page module and the vendor libraries are separate cached chunks |
| **Submit failures keep the draft** | "Save and submit" saves the draft first. If the submit is refused (for example by budget), the user lands on the saved draft with the reason shown. This came out of a bug found by E2E |

## Data flow example: approving a requisition

1. `RequisitionDetailPage` loads `GET /requisitions/:id` (query key
   `["requisition", orgId, id]`).
2. The Approve button renders only if `actions.canDecide`.
3. The dialog posts `POST /requisitions/:id/approve {comment}`.
4. On success, the returned detail replaces the cache entry, and the
   requisitions, approvals (nav badge), budgets and reports queries are
   invalidated.
5. On `409` (someone else decided first), the page refetches, so the user sees
   the current state along with the error.

## Error handling

- `ApiError` carries `status`, `code`, `details` and `requestId` from the
  backend envelope.
- Validation errors (`VALIDATION_ERROR`) are mapped onto form fields with
  `fieldErrors()`.
- A `401` while a token was sent signs the user out (expired token). A failed
  login does not.
- Network failures become `NETWORK_ERROR` with a readable message.
- Every list and detail page has loading, empty and error states; error states
  show the request id for support.
