# Contributing

## Workflow

1. Branch from `main`.
2. `bun install`, then work against a local procura-be (see README).
3. Before pushing: `bun run lint && bun run typecheck && bun run test`. Run
   `bun run e2e` when you change flows.
4. Open a pull request; CI must pass.

## Conventions

- **Server data goes through TanStack Query.** Mutations invalidate every query
  key whose data they change.
- **Don't re-implement business rules.** Use backend `actions` flags and error
  codes. `lib/permissions.ts` is only for hiding navigation.
- **Money:** integer cents. Parse input with `parseMoneyToCents` and display with
  `formatMoney`. Never multiply floats by 100.
- **Forms:** react-hook-form + zod; map server `VALIDATION_ERROR` details onto
  fields with `ApiError.fieldErrors()`.
- **States:** every data view handles loading, empty and error.
- **Accessibility:** label every input (`Field` + `htmlFor`), use real buttons
  and links, and keep keyboard support in tables and dialogs.
- **Contract changes:** when procura-be's API.md changes, update `lib/types.ts`
  and `lib/api.ts` together, and extend tests.
