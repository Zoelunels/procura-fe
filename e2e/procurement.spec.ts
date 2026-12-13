import { type APIRequestContext, type Browser, expect, type Page, request, test } from "@playwright/test";

/**
 * Full procurement flow through the real UI and the real API:
 * register org → vendor + budget → members → requisition → approval → PO → receipt
 * → vendor performance → audit log. Also checks role boundaries in the browser.
 *
 * All accounts are generated per run with fictional data.
 */
const API_URL = process.env.E2E_API_URL ?? "http://localhost:8080";
const SHOTS = process.env.E2E_SCREENSHOTS; // set to a folder to capture documentation screenshots
const run = Date.now().toString(36);
const PASSWORD = `E2e-pass-${run}-1`;
const slug = `e2e-${run}`;
const emails = {
  admin: `admin-${run}@e2e.test`,
  approver: `approver-${run}@e2e.test`,
  finance: `finance-${run}@e2e.test`,
  requester: `requester-${run}@e2e.test`,
};

let api: APIRequestContext;
let orgId = "";

async function shot(page: Page, name: string) {
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
}

async function login(browser: Browser, email: string) {
  const ctx = await browser.newContext();
  const page = await ctx.newPage();
  await page.goto("/login");
  await page.getByLabel("Email").fill(email);
  await page.getByLabel("Password").fill(PASSWORD);
  await page.getByRole("button", { name: "Sign in" }).click();
  await expect(page).toHaveURL(new RegExp(`/orgs/${orgId}$`));
  return page;
}

test.beforeAll(async () => {
  api = await request.newContext({ baseURL: API_URL });
  const health = await api.get("/health/ready");
  expect(health.ok(), `procura-be must be running at ${API_URL}`).toBeTruthy();
});

test.describe.serial("procurement flow", () => {
  test("admin registers an organization", async ({ page }) => {
    await page.goto("/register");
    await page.getByLabel("Your name").fill("Erin Admin");
    await page.getByLabel("Work email").fill(emails.admin);
    await page.getByLabel("Password").fill(PASSWORD);
    await page.getByLabel("Organization name").fill(`E2E Works ${run}`);
    await page.getByLabel("URL slug").fill(slug);
    await page.getByRole("button", { name: "Create organization" }).click();
    await expect(page.getByRole("heading", { name: `Welcome to E2E Works ${run}` })).toBeVisible();
    orgId = page.url().split("/orgs/")[1]!;
    expect(orgId).toMatch(/^[0-9a-f-]{36}$/);
  });

  test("admin adds members, a vendor and a budget through the UI", async ({ browser }) => {
    const page = await login(browser, emails.admin);

    await page.getByRole("link", { name: "Members" }).click();
    for (const [role, label] of [["approver", "Approver"], ["finance", "Finance"], ["requester", "Requester"]] as const) {
      await page.getByRole("button", { name: "Add member" }).click();
      const dialog = page.getByRole("dialog");
      await dialog.getByLabel("Email").fill(emails[role]);
      await dialog.getByLabel("Full name").fill(`${label} Person`);
      await dialog.getByLabel("Role").selectOption(role);
      await dialog.getByLabel("Initial password").fill(PASSWORD);
      await dialog.getByRole("button", { name: "Add member" }).click();
      await expect(page.getByRole("cell", { name: emails[role] })).toBeVisible();
    }
    await shot(page, "members");

    await page.getByRole("link", { name: "Vendors" }).click();
    await page.getByRole("button", { name: "Add vendor" }).click();
    let dialog = page.getByRole("dialog");
    await dialog.getByLabel("Name").fill("Northlight Hardware");
    await dialog.getByLabel("Category").fill("it");
    await dialog.getByLabel("Tax ID").fill(`TX-${run}`);
    await dialog.getByRole("button", { name: "Add vendor" }).click();
    await expect(page.getByRole("heading", { name: /Northlight Hardware/ })).toBeVisible();
    await expect(page.getByText("pending", { exact: true })).toBeVisible();
    await page.getByRole("button", { name: "Activate" }).click();
    await expect(page.getByText("active", { exact: true })).toBeVisible();

    await page.getByRole("link", { name: "Budgets" }).click();
    await page.getByRole("button", { name: "New budget" }).click();
    dialog = page.getByRole("dialog");
    await dialog.getByLabel("Code").fill("IT-HW");
    await dialog.getByLabel("Name").fill("IT hardware");
    await dialog.getByLabel("Department").fill("IT");
    await dialog.getByLabel(/Amount/).fill("20000");
    await dialog.getByRole("button", { name: "Create budget" }).click();
    await expect(page.getByRole("cell", { name: "IT-HW" })).toBeVisible();
    await expect(page.getByRole("cell", { name: "USD 20,000.00" }).first()).toBeVisible();
  });

  test("requester raises a requisition; overspending is refused; approver approves", async ({ browser }) => {
    const requester = await login(browser, emails.requester);
    // Requesters do not see finance or admin navigation.
    for (const hidden of ["Approvals", "Purchase orders", "Audit log", "Members"])
      await expect(requester.getByRole("link", { name: hidden })).toHaveCount(0);

    // A requisition larger than the budget is saved as draft but cannot be submitted.
    await requester.getByRole("link", { name: "New requisition" }).click();
    await requester.getByLabel("Title").fill("Too many servers");
    await requester.getByLabel(/^Budget/).selectOption({ index: 1 });
    await requester.getByLabel("Item 1 description").fill("Server");
    await requester.getByLabel("Item 1 quantity").fill("10");
    await requester.getByLabel("Item 1 unit price").fill("5000");
    await requester.getByRole("button", { name: "Save and submit" }).click();
    await expect(requester.getByRole("alert")).toContainText("the budget cannot cover it (USD 20,000.00 available, USD 50,000.00 requested)");

    // A requisition that fits.
    await requester.goto(`/orgs/${orgId}/requisitions/new`);
    await requester.getByLabel("Title").fill("Developer laptops");
    await requester.getByLabel(/^Budget/).selectOption({ index: 1 });
    await requester.getByLabel(/Preferred vendor/).selectOption({ label: "Northlight Hardware" });
    await requester.getByLabel("Item 1 description").fill("14-inch laptop");
    await requester.getByLabel("Item 1 quantity").fill("3");
    await requester.getByLabel("Item 1 unit price").fill("1299.00");
    await requester.getByRole("button", { name: "Add item" }).click();
    await requester.getByLabel("Item 2 description").fill("USB-C dock");
    await requester.getByLabel("Item 2 quantity").fill("3");
    await requester.getByLabel("Item 2 unit price").fill("189.50");
    await expect(requester.getByTestId("requisition-total")).toHaveText("USD 4,465.50");
    await shot(requester, "requisition-form");
    await requester.getByRole("button", { name: "Save and submit" }).click();
    await expect(requester.getByText("submitted", { exact: true }).first()).toBeVisible();
    await expect(requester.getByText("Approver approval")).toBeVisible();
    const reqUrl = requester.url();

    const approver = await login(browser, emails.approver);
    await expect(approver.getByLabel("1 pending")).toBeVisible();
    await approver.getByRole("link", { name: /Approvals/ }).click();
    await shot(approver, "approvals-inbox");
    await approver.getByRole("cell", { name: "Developer laptops" }).click();
    await approver.getByRole("button", { name: "Approve" }).click();
    await approver.getByRole("dialog").getByLabel("Comment (optional)").fill("Approved for Q1 onboarding");
    await approver.getByRole("dialog").getByRole("button", { name: "Approve" }).click();
    await expect(approver.getByText("approved", { exact: true }).first()).toBeVisible();
    await expect(approver.getByText("“Approved for Q1 onboarding”")).toBeVisible();
    await shot(approver, "requisition-approved");

    // The requester sees the new status after reload; they cannot approve their own.
    await requester.goto(reqUrl);
    await expect(requester.getByText("approved", { exact: true }).first()).toBeVisible();
    await expect(requester.getByRole("button", { name: "Approve" })).toHaveCount(0);
  });

  test("finance issues and receives the PO; budget, performance and audit log update", async ({ browser }) => {
    const finance = await login(browser, emails.finance);
    await finance.getByRole("link", { name: "Requisitions" }).click();
    await finance.getByRole("cell", { name: "Developer laptops" }).click();
    await finance.getByRole("button", { name: "Issue purchase order" }).click();
    const dialog = finance.getByRole("dialog");
    await expect(dialog.getByLabel("Vendor")).toHaveValue(/[0-9a-f-]{36}/);
    await dialog.getByRole("button", { name: "Issue PO" }).click();
    await expect(finance.getByRole("heading", { name: /PO-000001/ })).toBeVisible();
    await expect(finance.getByText("issued", { exact: true })).toBeVisible();

    await finance.getByRole("button", { name: "Record receipt" }).click();
    await finance.getByRole("dialog").getByLabel("Quality rating").selectOption("4");
    await finance.getByRole("dialog").getByRole("button", { name: "Mark received" }).click();
    await expect(finance.getByText("received", { exact: true })).toBeVisible();
    await expect(finance.getByText("4 / 5")).toBeVisible();
    await shot(finance, "purchase-order");

    await finance.getByRole("link", { name: "Budgets" }).click();
    const row = finance.getByRole("row", { name: /IT-HW/ });
    await expect(row).toContainText("USD 4,465.50"); // committed
    await expect(row).toContainText("USD 15,534.50"); // available
    await shot(finance, "budgets");

    await finance.getByRole("link", { name: "Vendors" }).click();
    await finance.getByRole("cell", { name: "Northlight Hardware" }).click();
    await expect(finance.getByText("100%")).toBeVisible();
    await expect(finance.getByText("4 / 5")).toBeVisible();

    await finance.getByRole("link", { name: "Dashboard" }).click();
    await expect(finance.getByText("Committed spend")).toBeVisible();
    await shot(finance, "dashboard");

    const admin = await login(browser, emails.admin);
    await admin.getByRole("link", { name: "Audit log" }).click();
    for (const action of ["purchase_order.received", "purchase_order.issued", "requisition.approved", "requisition.submitted"])
      await expect(admin.getByText(action, { exact: true }).first()).toBeVisible();
    await shot(admin, "audit-log");
  });

  test("API rejects what the UI hides: requester cannot read the audit log", async () => {
    const login = await api.post("/api/v1/auth/login", { data: { email: emails.requester, password: PASSWORD } });
    const { token } = await login.json();
    const res = await api.get(`/api/v1/orgs/${orgId}/audit-logs`, { headers: { authorization: `Bearer ${token}` } });
    expect(res.status()).toBe(403);
  });
});
