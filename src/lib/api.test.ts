import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi } from "../test/utils";
import { ApiError, api, configureApi, request } from "./api";

afterEach(() => vi.unstubAllGlobals());

describe("api client", () => {
  it("sends bearer token and JSON body, builds query strings without empty values", async () => {
    configureApi({ getToken: () => "tok", onUnauthorized: () => {} });
    const { fetchMock } = mockApi({ "GET /orgs/o1/vendors": { body: { data: [], page: { limit: 20, offset: 0, total: 0 } } } });
    await api.vendors.list("o1", { status: "active", q: "", limit: 20, extra: undefined });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(String(url)).toMatch(/\/api\/v1\/orgs\/o1\/vendors\?status=active&limit=20$/);
    expect((init!.headers as Record<string, string>).authorization).toBe("Bearer tok");
  });

  it("maps error envelopes to ApiError with field errors", async () => {
    configureApi({ getToken: () => "tok", onUnauthorized: () => {} });
    mockApi({
      "POST /orgs/o1/budgets": {
        status: 400,
        body: { error: { code: "VALIDATION_ERROR", message: "Request validation failed", details: [{ path: "code", message: "bad" }], requestId: "r1" } },
      },
    });
    const err = await api.budgets.create("o1", { code: "x", name: "n", department: "d", fiscalYear: 2026, amountCents: 1 }).catch((e) => e);
    expect(err).toBeInstanceOf(ApiError);
    expect(err.status).toBe(400);
    expect(err.requestId).toBe("r1");
    expect(err.fieldErrors()).toEqual({ code: "bad" });
  });

  it("calls onUnauthorized on 401 when a token was sent", async () => {
    const onUnauthorized = vi.fn();
    configureApi({ getToken: () => "expired", onUnauthorized });
    mockApi({ "GET /auth/me": { status: 401, body: { error: { code: "UNAUTHENTICATED", message: "Invalid or expired token" } } } });
    await expect(api.auth.me()).rejects.toMatchObject({ code: "UNAUTHENTICATED" });
    expect(onUnauthorized).toHaveBeenCalledOnce();
  });

  it("does not sign out on a failed login (no token)", async () => {
    const onUnauthorized = vi.fn();
    configureApi({ getToken: () => null, onUnauthorized });
    mockApi({ "POST /auth/login": { status: 401, body: { error: { code: "UNAUTHENTICATED", message: "Invalid email or password" } } } });
    await expect(api.auth.login("a@b.c", "x")).rejects.toThrow("Invalid email or password");
    expect(onUnauthorized).not.toHaveBeenCalled();
  });

  it("reports network failures clearly", async () => {
    vi.stubGlobal("fetch", vi.fn(() => Promise.reject(new TypeError("Failed to fetch"))));
    await expect(request("GET", "/orgs")).rejects.toMatchObject({ status: 0, code: "NETWORK_ERROR" });
  });

  it("returns undefined for 204", async () => {
    mockApi({ "DELETE /orgs/o1/members/u2": { status: 204 } });
    await expect(api.members.remove("o1", "u2")).resolves.toBeUndefined();
  });
});
