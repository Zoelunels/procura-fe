# Security

Report vulnerabilities privately through GitHub Security Advisories on this
repository.

## Principles

- **The backend is the security boundary.** Every permission, tenant and
  business-rule check happens in procura-be. This app hides what a role cannot
  use, but hiding is not protection. The E2E suite includes a check that the API
  returns 403 for a requester calling the audit log directly.
- **No secrets in the bundle.** The only build-time variable is `VITE_API_URL`,
  a public URL. `.env` is git-ignored; CI runs gitleaks.

## Session handling

| Aspect | Behaviour |
|---|---|
| Storage | `localStorage` (`procura.session`) |
| Expiry | `exp` is checked on load; expired sessions are discarded |
| 401 response | Clears the session and returns to sign-in |
| Sign-out | Clears storage and the query cache; other tabs follow through the `storage` event |

**Trade-off:** any script running on the page can read `localStorage`, so an
XSS bug would expose the token. The mitigations are:

- React escaping. The codebase uses no `dangerouslySetInnerHTML`.
- A strict CSP from `nginx.conf`: `script-src 'self'`, no inline scripts, and
  `frame-ancestors 'none'`.
- Short token lifetimes on the backend (8 h by default).

An httpOnly-cookie session would remove this exposure, but it needs CSRF
protection and same-site deployment on the backend. It is listed as future work.

## HTTP hardening (production image)

`nginx.conf` sends `Content-Security-Policy`, `X-Frame-Options: DENY`,
`X-Content-Type-Options: nosniff` and `Referrer-Policy`. The CSP `connect-src`
allows any http(s) origin so one image can target any API. Narrow it to your API
host in production.

## Dependencies

`bun audit --audit-level=high` runs in CI. The last local run (2026-12-13)
reported no known vulnerabilities across 204 packages.
