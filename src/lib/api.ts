import type {
  ApprovalRule, AuditEntry, AuthResponse, Budget, BudgetUtilization, Member, Membership, Page, PendingApproval,
  PurchaseOrder, PurchaseOrderSummary, Requisition, RequisitionInput, RequisitionSummary, Summary, User, Vendor,
  VendorPerformance, VendorSpend,
} from "./types";

export const API_URL = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, "") ?? "http://localhost:8080";

export interface ApiErrorBody {
  code: string;
  message: string;
  details?: unknown;
  requestId?: string;
}

export class ApiError extends Error {
  readonly status: number;
  readonly code: string;
  readonly details?: unknown;
  readonly requestId?: string;

  constructor(status: number, code: string, message: string, details?: unknown, requestId?: string) {
    super(message);
    this.status = status;
    this.code = code;
    this.details = details;
    this.requestId = requestId;
  }

  /** Field-level messages from a VALIDATION_ERROR, keyed by path. */
  fieldErrors(): Record<string, string> {
    if (this.code !== "VALIDATION_ERROR" || !Array.isArray(this.details)) return {};
    return Object.fromEntries(
      (this.details as { path: string; message: string }[]).map((d) => [d.path, d.message]),
    );
  }
}

type TokenSource = () => string | null;
let getToken: TokenSource = () => null;
let onUnauthorized: () => void = () => {};

export function configureApi(opts: { getToken: TokenSource; onUnauthorized: () => void }) {
  getToken = opts.getToken;
  onUnauthorized = opts.onUnauthorized;
}

export type Query = Record<string, string | number | boolean | undefined | null>;

function qs(query?: Query): string {
  if (!query) return "";
  const p = new URLSearchParams();
  for (const [k, v] of Object.entries(query)) if (v !== undefined && v !== null && v !== "") p.set(k, String(v));
  const s = p.toString();
  return s ? `?${s}` : "";
}

export async function request<T>(method: string, path: string, opts: { body?: unknown; query?: Query } = {}): Promise<T> {
  const headers: Record<string, string> = { accept: "application/json" };
  const token = getToken();
  if (token) headers.authorization = `Bearer ${token}`;
  if (opts.body !== undefined) headers["content-type"] = "application/json";

  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/v1${path}${qs(opts.query)}`, {
      method,
      headers,
      body: opts.body === undefined ? undefined : JSON.stringify(opts.body),
    });
  } catch {
    throw new ApiError(0, "NETWORK_ERROR", "Cannot reach the Procura API. Check your connection and try again.");
  }

  if (res.status === 204) return undefined as T;
  const text = await res.text();
  const json = text ? safeJson(text) : null;
  if (!res.ok) {
    const err = (json as { error?: ApiErrorBody } | null)?.error;
    if (res.status === 401 && token) onUnauthorized();
    throw new ApiError(res.status, err?.code ?? "HTTP_ERROR", err?.message ?? `Request failed (${res.status})`, err?.details, err?.requestId);
  }
  return json as T;
}

function safeJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return null;
  }
}

const org = (orgId: string) => `/orgs/${orgId}`;

/** Typed endpoint map. Every function corresponds to a route in procura-be/API.md. */
export const api = {
  auth: {
    login: (email: string, password: string) => request<AuthResponse>("POST", "/auth/login", { body: { email, password } }),
    register: (body: {
      email: string; password: string; fullName: string; organizationName: string; organizationSlug: string; currency: string;
    }) => request<AuthResponse>("POST", "/auth/register", { body }),
    me: () => request<{ user: User; memberships: Membership[] }>("GET", "/auth/me"),
  },
  members: {
    list: (o: string, query?: Query) => request<Page<Member>>("GET", `${org(o)}/members`, { query }),
    add: (o: string, body: { email: string; fullName: string; role: string; password?: string }) =>
      request<Member>("POST", `${org(o)}/members`, { body }),
    setRole: (o: string, userId: string, role: string) => request<Member>("PATCH", `${org(o)}/members/${userId}`, { body: { role } }),
    remove: (o: string, userId: string) => request<void>("DELETE", `${org(o)}/members/${userId}`),
  },
  vendors: {
    list: (o: string, query?: Query) => request<Page<Vendor>>("GET", `${org(o)}/vendors`, { query }),
    get: (o: string, id: string) => request<Vendor>("GET", `${org(o)}/vendors/${id}`),
    create: (o: string, body: Partial<Vendor>) => request<Vendor>("POST", `${org(o)}/vendors`, { body }),
    update: (o: string, id: string, body: Partial<Vendor>) => request<Vendor>("PATCH", `${org(o)}/vendors/${id}`, { body }),
    performance: (o: string, id: string) => request<VendorPerformance>("GET", `${org(o)}/vendors/${id}/performance`),
  },
  budgets: {
    list: (o: string, query?: Query) => request<Page<Budget>>("GET", `${org(o)}/budgets`, { query }),
    get: (o: string, id: string) => request<Budget>("GET", `${org(o)}/budgets/${id}`),
    create: (o: string, body: { code: string; name: string; department: string; fiscalYear: number; amountCents: number }) =>
      request<Budget>("POST", `${org(o)}/budgets`, { body }),
    update: (o: string, id: string, body: { name?: string; department?: string; amountCents?: number }) =>
      request<Budget>("PATCH", `${org(o)}/budgets/${id}`, { body }),
  },
  rules: {
    list: (o: string) => request<{ data: ApprovalRule[] }>("GET", `${org(o)}/approval-rules`),
    replace: (o: string, rules: ApprovalRule[]) => request<{ data: ApprovalRule[] }>("PUT", `${org(o)}/approval-rules`, { body: { rules } }),
  },
  requisitions: {
    list: (o: string, query?: Query) => request<Page<RequisitionSummary>>("GET", `${org(o)}/requisitions`, { query }),
    get: (o: string, id: string) => request<Requisition>("GET", `${org(o)}/requisitions/${id}`),
    create: (o: string, body: RequisitionInput) => request<Requisition>("POST", `${org(o)}/requisitions`, { body }),
    update: (o: string, id: string, body: Partial<RequisitionInput>) => request<Requisition>("PATCH", `${org(o)}/requisitions/${id}`, { body }),
    submit: (o: string, id: string) => request<Requisition>("POST", `${org(o)}/requisitions/${id}/submit`, { body: {} }),
    approve: (o: string, id: string, comment?: string) => request<Requisition>("POST", `${org(o)}/requisitions/${id}/approve`, { body: { comment } }),
    reject: (o: string, id: string, comment: string) => request<Requisition>("POST", `${org(o)}/requisitions/${id}/reject`, { body: { comment } }),
    cancel: (o: string, id: string, comment?: string) => request<Requisition>("POST", `${org(o)}/requisitions/${id}/cancel`, { body: { comment } }),
  },
  approvals: {
    pending: (o: string, query?: Query) => request<Page<PendingApproval>>("GET", `${org(o)}/approvals/pending`, { query }),
  },
  purchaseOrders: {
    list: (o: string, query?: Query) => request<Page<PurchaseOrderSummary>>("GET", `${org(o)}/purchase-orders`, { query }),
    get: (o: string, id: string) => request<PurchaseOrder>("GET", `${org(o)}/purchase-orders/${id}`),
    create: (o: string, body: { requisitionId: string; expectedDeliveryDate: string; vendorId?: string }) =>
      request<PurchaseOrder>("POST", `${org(o)}/purchase-orders`, { body }),
    receive: (o: string, id: string, body: { qualityRating: number; notes?: string; receivedAt?: string }) =>
      request<PurchaseOrder>("POST", `${org(o)}/purchase-orders/${id}/receive`, { body }),
    cancel: (o: string, id: string, reason: string) => request<PurchaseOrder>("POST", `${org(o)}/purchase-orders/${id}/cancel`, { body: { reason } }),
  },
  audit: {
    list: (o: string, query?: Query) => request<Page<AuditEntry>>("GET", `${org(o)}/audit-logs`, { query }),
  },
  reports: {
    summary: (o: string) => request<Summary>("GET", `${org(o)}/reports/summary`),
    spendByVendor: (o: string, query?: Query) => request<{ data: VendorSpend[] }>("GET", `${org(o)}/reports/spend-by-vendor`, { query }),
    budgetUtilization: (o: string, query?: Query) => request<{ data: BudgetUtilization[] }>("GET", `${org(o)}/reports/budget-utilization`, { query }),
  },
  health: () => fetch(`${API_URL}/health/ready`).then((r) => r.ok),
};
