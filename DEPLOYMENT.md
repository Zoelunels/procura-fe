# Deployment

The production build is static files (`dist/`) served by nginx.

## Configuration

| Variable | When | Default | Notes |
|---|---|---|---|
| `VITE_API_URL` | build time | `http://localhost:8080` | Public procura-be origin, without a trailing slash |

The backend must list this app's origin in its `CORS_ORIGINS`.

## Docker

```bash
docker build --build-arg VITE_API_URL=https://api.procura.example -t procura-fe .
docker run -p 8088:8080 procura-fe
```

- Multi-stage build: Bun builds `dist/`, then `nginxinc/nginx-unprivileged`
  serves it as a non-root user on port 8080.
- SPA fallback: unknown paths serve `index.html` (`Cache-Control: no-store`);
  hashed `/assets/*` are cached for a year as immutable.
- `GET /healthz` returns `ok` and backs the image `HEALTHCHECK`.

Verified locally on 2026-12-13: the image built, `/healthz` returned `ok`, and a
deep link (`/orgs/x/requisitions`) returned the app shell with the CSP and
`X-Frame-Options` headers.

## Running the full product locally

1. In procura-be: `docker compose up -d --build` (API on :8080), then optionally
   `docker compose run --rm seed`.
2. Here: `bun run dev` (or the Docker image on :8088; procura-be's Compose file
   already allows `http://localhost:8088` in `CORS_ORIGINS`).

## Static hosting

`dist/` can be served by any static host or CDN. Configure an SPA fallback to
`index.html`, and copy the security headers from `nginx.conf`.

## Not deployed

No hosted environment exists for this project.
