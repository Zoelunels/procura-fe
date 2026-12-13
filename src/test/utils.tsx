import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { render } from "@testing-library/react";
import { createMemoryRouter, RouterProvider } from "react-router";
import { vi } from "vitest";
import { AuthProvider } from "../lib/auth";
import type { Membership, Role } from "../lib/types";
import { routes } from "../router";

export const ORG_ID = "11111111-1111-4111-8111-111111111111";

export function fakeToken(expInSeconds = 3600) {
  const b64 = (o: object) => btoa(JSON.stringify(o)).replace(/=+$/, "").replace(/\+/g, "-").replace(/\//g, "_");
  return `${b64({ alg: "HS256" })}.${b64({ sub: "u1", exp: Math.floor(Date.now() / 1000) + expInSeconds })}.sig`;
}

export function signInAs(role: Role, extra: Partial<Membership> = {}) {
  localStorage.setItem(
    "procura.session",
    JSON.stringify({
      token: fakeToken(),
      user: { id: "u1", email: "u1@test.dev", fullName: "Test User" },
      memberships: [{ orgId: ORG_ID, orgName: "Test Org", slug: "test", role, currency: "USD", ...extra }],
    }),
  );
}

type Handler = (url: URL, init: RequestInit) => { status?: number; body?: unknown } | undefined;

/** Routes fetch calls to handlers by "METHOD /path" (path without /api/v1 and query string). */
export function mockApi(handlers: Record<string, Handler | { status?: number; body?: unknown }>) {
  const calls: { method: string; path: string; body: unknown }[] = [];
  const fetchMock = vi.fn(async (input: RequestInfo | URL, init: RequestInit = {}) => {
    const url = new URL(String(input));
    const method = (init.method ?? "GET").toUpperCase();
    const path = url.pathname.replace(/^\/api\/v1/, "");
    calls.push({ method, path, body: init.body ? JSON.parse(String(init.body)) : undefined });
    const key = `${method} ${path}`;
    const h = handlers[key] ?? Object.entries(handlers).find(([k]) => new RegExp(`^${k.replace(/:[a-zA-Z]+/g, "[^/]+")}$`).test(key))?.[1];
    const res = typeof h === "function" ? h(url, init) : h;
    if (!res) return new Response(JSON.stringify({ error: { code: "NOT_FOUND", message: `No mock for ${key}` } }), { status: 404 });
    return new Response(res.body === undefined ? null : JSON.stringify(res.body), { status: res.status ?? 200 });
  });
  vi.stubGlobal("fetch", fetchMock);
  return { fetchMock, calls };
}

export function renderRoute(path: string) {
  const queryClient = new QueryClient({ defaultOptions: { queries: { retry: false }, mutations: { retry: false } } });
  const router = createMemoryRouter(routes, { initialEntries: [path] });
  const utils = render(
    <QueryClientProvider client={queryClient}>
      <AuthProvider>
        <RouterProvider router={router} />
      </AuthProvider>
    </QueryClientProvider>,
  );
  return { ...utils, router, queryClient };
}

export const page = <T,>(data: T[]) => ({ data, page: { limit: 20, offset: 0, total: data.length } });
