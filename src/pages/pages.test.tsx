import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { mockApi, ORG_ID, page, renderRoute, signInAs } from "../test/utils";
import { liveTotal, toInput } from "../lib/requisition-form";

afterEach(() => vi.unstubAllGlobals());

const requisition = (over: Record<string, unknown> = {}) => ({
  id: "r1", number: "REQ-000001", title: "Laptops", justification: "", status: "submitted", totalCents: 250000,
  neededBy: null, createdAt: "2026-12-01T10:00:00Z", updatedAt: "2026-12-01T10:00:00Z", submittedAt: "2026-12-01T10:00:00Z",
  decidedAt: null, requesterId: "u9", requesterName: "Rosa", budgetId: "b1", budgetCode: "IT-OPS", budgetName: "IT",
  vendorId: "v1", vendorName: "Kestrel", purchaseOrderId: null, purchaseOrderNumber: null,
  items: [{ id: "i1", position: 1, description: "Laptop", quantity: 2, unitPriceCents: 125000, lineTotalCents: 250000 }],
  steps: [{ stepNo: 1, requiredRole: "approver", status: "pending", decidedBy: null, decidedByName: null, decidedAt: null, comment: null }],
  actions: { canEdit: false, canSubmit: false, canCancel: false, canDecide: true, canIssuePurchaseOrder: false },
  ...over,
});

describe("login", () => {
  it("validates before calling the API", async () => {
    const { fetchMock } = mockApi({});
    renderRoute("/login");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByText("Enter a valid email")).toBeInTheDocument();
    expect(screen.getByText("Enter your password")).toBeInTheDocument();
    expect(fetchMock).not.toHaveBeenCalled();
  });

  it("shows the server error on bad credentials", async () => {
    mockApi({ "POST /auth/login": { status: 401, body: { error: { code: "UNAUTHENTICATED", message: "Invalid email or password" } } } });
    renderRoute("/login");
    await userEvent.type(screen.getByLabelText("Email"), "a@b.dev");
    await userEvent.type(screen.getByLabelText("Password"), "wrong-password-1");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("Invalid email or password");
  });

  it("signs in and lands on the organization dashboard", async () => {
    mockApi({
      "POST /auth/login": { body: { token: "t.e.s", user: { id: "u1", email: "a@b.dev", fullName: "Ana" }, memberships: [{ orgId: ORG_ID, orgName: "Acme", slug: "acme", role: "requester", currency: "USD" }] } },
      "GET /orgs/:id/requisitions": { body: page([]) },
    });
    const { router } = renderRoute("/login");
    await userEvent.type(screen.getByLabelText("Email"), "a@b.dev");
    await userEvent.type(screen.getByLabelText("Password"), "Right-password-1");
    await userEvent.click(screen.getByRole("button", { name: "Sign in" }));
    await waitFor(() => expect(router.state.location.pathname).toBe(`/orgs/${ORG_ID}`));
    expect(await screen.findByText("No requisitions yet")).toBeInTheDocument();
  });
});

describe("navigation by role", () => {
  it("hides finance and admin sections from requesters", async () => {
    signInAs("requester");
    mockApi({ "GET /orgs/:id/requisitions": { body: page([]) } });
    renderRoute(`/orgs/${ORG_ID}`);
    const nav = await screen.findByRole("navigation", { name: "Main" });
    expect(within(nav).getByText("Requisitions")).toBeInTheDocument();
    for (const hidden of ["Approvals", "Purchase orders", "Audit log", "Members", "Reports"])
      expect(within(nav).queryByText(hidden)).not.toBeInTheDocument();
  });

  it("shows the pending approvals count to approvers", async () => {
    signInAs("approver");
    mockApi({
      "GET /orgs/:id/approvals/pending": { body: { data: [], page: { limit: 1, offset: 0, total: 3 } } },
      "GET /orgs/:id/reports/summary": { body: { requisitionsByStatus: { draft: 0, submitted: 3, approved: 0, rejected: 0, cancelled: 0, ordered: 0 }, openPurchaseOrders: 0, receivedPurchaseOrders: 0, totalSpendCents: 0, totalBudgetCents: 0, reservedCents: 0, committedCents: 0, averageApprovalHours: null } },
      "GET /orgs/:id/reports/budget-utilization": { body: { data: [] } },
      "GET /orgs/:id/requisitions": { body: page([]) },
    });
    renderRoute(`/orgs/${ORG_ID}`);
    expect(await screen.findByLabelText("3 pending")).toBeInTheDocument();
  });

  it("redirects to login without a session and away from orgs the user is not in", async () => {
    mockApi({});
    const anon = renderRoute(`/orgs/${ORG_ID}`);
    await waitFor(() => expect(anon.router.state.location.pathname).toBe("/login"));
    anon.unmount();

    signInAs("admin");
    mockApi({ "GET /orgs/:id/requisitions": { body: page([]) }, "GET /orgs/:id/approvals/pending": { body: page([]) }, "GET /orgs/:id/reports/summary": { status: 500, body: {} }, "GET /orgs/:id/reports/budget-utilization": { body: { data: [] } } });
    const other = renderRoute("/orgs/99999999-9999-4999-8999-999999999999");
    await waitFor(() => expect(other.router.state.location.pathname).toBe(`/orgs/${ORG_ID}`));
  });

  it("expired tokens are discarded on load", async () => {
    localStorage.setItem("procura.session", JSON.stringify({
      token: `x.${btoa(JSON.stringify({ exp: 1 }))}.y`, user: { id: "u", email: "e", fullName: "f" },
      memberships: [{ orgId: ORG_ID, orgName: "o", slug: "s", role: "admin", currency: "USD" }],
    }));
    mockApi({});
    const { router } = renderRoute(`/orgs/${ORG_ID}`);
    await waitFor(() => expect(router.state.location.pathname).toBe("/login"));
  });
});

describe("requisition detail", () => {
  it("shows decision buttons only when the backend allows it and approves with a comment", async () => {
    signInAs("approver");
    const { calls } = mockApi({
      "GET /orgs/:id/requisitions/r1": { body: requisition() },
      "POST /orgs/:id/requisitions/r1/approve": { body: requisition({ status: "approved", steps: [{ stepNo: 1, requiredRole: "approver", status: "approved", decidedBy: "u1", decidedByName: "Test User", decidedAt: "2026-12-02T10:00:00Z", comment: "ok" }], actions: { canEdit: false, canSubmit: false, canCancel: false, canDecide: false, canIssuePurchaseOrder: false } }) },
      "GET /orgs/:id/approvals/pending": { body: page([]) },
    });
    renderRoute(`/orgs/${ORG_ID}/requisitions/r1`);
    await userEvent.click(await screen.findByRole("button", { name: "Approve" }));
    const dialog = await screen.findByRole("dialog");
    await userEvent.type(within(dialog).getByLabelText("Comment (optional)"), "ok");
    await userEvent.click(within(dialog).getByRole("button", { name: "Approve" }));
    await waitFor(() => expect(screen.queryByRole("button", { name: "Approve" })).not.toBeInTheDocument());
    expect(screen.getAllByText("approved").length).toBeGreaterThan(0);
    expect(calls.find((c) => c.path.endsWith("/approve"))?.body).toEqual({ comment: "ok" });
  });

  it("requires a reason before rejecting", async () => {
    signInAs("approver");
    mockApi({ "GET /orgs/:id/requisitions/r1": { body: requisition() }, "GET /orgs/:id/approvals/pending": { body: page([]) } });
    renderRoute(`/orgs/${ORG_ID}/requisitions/r1`);
    await userEvent.click(await screen.findByRole("button", { name: "Reject" }));
    const dialog = await screen.findByRole("dialog");
    const confirm = within(dialog).getByRole("button", { name: "Reject" });
    expect(confirm).toBeDisabled();
    await userEvent.type(within(dialog).getByLabelText("Reason (required)"), "Too expensive");
    expect(confirm).toBeEnabled();
  });

  it("explains budget errors from submit", async () => {
    signInAs("requester");
    mockApi({
      "GET /orgs/:id/requisitions/r1": { body: requisition({ status: "draft", steps: [], actions: { canEdit: true, canSubmit: true, canCancel: true, canDecide: false, canIssuePurchaseOrder: false } }) },
      "POST /orgs/:id/requisitions/r1/submit": { status: 409, body: { error: { code: "BUDGET_EXCEEDED", message: "Budget does not have enough available funds", details: { availableCents: 1000, requestedCents: 250000 } } } },
    });
    renderRoute(`/orgs/${ORG_ID}/requisitions/r1`);
    await userEvent.click(await screen.findByRole("button", { name: "Submit for approval" }));
    expect(await screen.findByRole("alert")).toHaveTextContent("USD 10.00 available, USD 2,500.00 requested");
  });

  it("shows a not-found state for inaccessible requisitions", async () => {
    signInAs("requester");
    mockApi({ "GET /orgs/:id/requisitions/r404": { status: 404, body: { error: { code: "NOT_FOUND", message: "Requisition not found" } } } });
    renderRoute(`/orgs/${ORG_ID}/requisitions/r404`);
    expect(await screen.findByText("Requisition not found")).toBeInTheDocument();
  });
});

describe("requisition form", () => {
  it("computes the live total in integer cents and ignores invalid rows", () => {
    expect(liveTotal([{ description: "a", quantity: 3, unitPrice: "0.10" }, { description: "b", quantity: 1, unitPrice: "oops" }])).toBe(30);
  });

  it("converts form values to the API contract", () => {
    expect(toInput({ title: "Desk lamps", justification: "", budgetId: "b1", vendorId: "", neededBy: "", items: [{ description: "Lamp", quantity: "2", unitPrice: "19.99" }] })).toEqual({
      title: "Desk lamps", justification: "", budgetId: "b1", vendorId: null, neededBy: null,
      items: [{ description: "Lamp", quantity: 2, unitPriceCents: 1999 }],
    });
  });

  it("validates items and posts a draft", async () => {
    signInAs("requester");
    const { calls } = mockApi({
      "GET /orgs/:id/budgets": { body: page([{ id: "b1", code: "IT-OPS", name: "IT", department: "IT", fiscalYear: 2026, amountCents: 100000, reservedCents: 0, committedCents: 0, availableCents: 100000, createdAt: "", updatedAt: "" }]) },
      "GET /orgs/:id/vendors": { body: page([]) },
      "POST /orgs/:id/requisitions": { status: 201, body: requisition({ status: "draft", steps: [] }) },
      "GET /orgs/:id/requisitions/r1": { body: requisition({ status: "draft", steps: [] }) },
    });
    const { router } = renderRoute(`/orgs/${ORG_ID}/requisitions/new`);
    await userEvent.click(await screen.findByRole("button", { name: "Save draft" }));
    expect(await screen.findByText("At least 3 characters")).toBeInTheDocument();
    expect(screen.getByText("Choose a budget")).toBeInTheDocument();

    await userEvent.type(screen.getByLabelText("Title"), "Desk lamps");
    await userEvent.selectOptions(screen.getByLabelText(/Budget/), "b1");
    await userEvent.type(screen.getByLabelText("Item 1 description"), "Lamp");
    await userEvent.clear(screen.getByLabelText("Item 1 quantity"));
    await userEvent.type(screen.getByLabelText("Item 1 quantity"), "3");
    await userEvent.type(screen.getByLabelText("Item 1 unit price"), "19.99");
    expect(screen.getByTestId("requisition-total")).toHaveTextContent("USD 59.97");
    await userEvent.click(screen.getByRole("button", { name: "Save draft" }));

    await waitFor(() => expect(router.state.location.pathname).toBe(`/orgs/${ORG_ID}/requisitions/r1`));
    expect(calls.find((c) => c.method === "POST")?.body).toMatchObject({ budgetId: "b1", items: [{ quantity: 3, unitPriceCents: 1999 }] });
  });
});

describe("submit failure message", () => {
  it("explains a budget refusal with both amounts", async () => {
    const { submitFailureMessage } = await import("../lib/requisition-form");
    const { ApiError } = await import("../lib/api");
    const err = new ApiError(409, "BUDGET_EXCEEDED", "Budget does not have enough available funds", { availableCents: 500, requestedCents: 1500 });
    expect(submitFailureMessage(err, "EUR")).toBe("Saved as draft, but not submitted: the budget cannot cover it (EUR 5.00 available, EUR 15.00 requested).");
  });
});
