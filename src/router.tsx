import type { ComponentType } from "react";
import { createBrowserRouter, Link, type RouteObject, useRouteError } from "react-router";
import { OrgLayout } from "./components/Layout";
import { ErrorState } from "./components/ui";
import { HomeRedirect, LoginPage, RegisterPage } from "./pages/AuthPages";

function RouteError() {
  const error = useRouteError();
  return (
    <div className="mx-auto max-w-lg p-8">
      <ErrorState error={error} />
      <Link to="/" className="mt-4 inline-block text-sm text-teal-700 hover:underline">Go home</Link>
    </div>
  );
}

function NotFound() {
  return (
    <div className="mx-auto max-w-lg p-8 text-center">
      <h1 className="text-lg font-semibold">Page not found</h1>
      <Link to="/" className="mt-2 inline-block text-sm text-teal-700 hover:underline">Go home</Link>
    </div>
  );
}

/** Route-level code splitting: each page module loads on first navigation. */
const page = <M extends Record<string, unknown>>(load: () => Promise<M>, name: keyof M) => async () => ({
  Component: (await load())[name] as ComponentType,
});

export const routes: RouteObject[] = [
  { path: "/", element: <HomeRedirect /> },
  { path: "/login", element: <LoginPage /> },
  { path: "/register", element: <RegisterPage /> },
  {
    path: "/orgs/:orgId",
    element: <OrgLayout />,
    errorElement: <RouteError />,
    children: [
      { index: true, lazy: page(() => import("./pages/DashboardPage"), "DashboardPage") },
      { path: "requisitions", lazy: page(() => import("./pages/RequisitionsPage"), "RequisitionsPage") },
      { path: "requisitions/new", lazy: page(() => import("./pages/RequisitionFormPage"), "RequisitionFormPage") },
      { path: "requisitions/:requisitionId", lazy: page(() => import("./pages/RequisitionDetailPage"), "RequisitionDetailPage") },
      { path: "requisitions/:requisitionId/edit", lazy: page(() => import("./pages/RequisitionFormPage"), "RequisitionFormPage") },
      { path: "approvals", lazy: page(() => import("./pages/OperationsPages"), "ApprovalsPage") },
      { path: "purchase-orders", lazy: page(() => import("./pages/OperationsPages"), "PurchaseOrdersPage") },
      { path: "purchase-orders/:poId", lazy: page(() => import("./pages/OperationsPages"), "PurchaseOrderDetailPage") },
      { path: "vendors", lazy: page(() => import("./pages/VendorsPage"), "VendorsPage") },
      { path: "vendors/:vendorId", lazy: page(() => import("./pages/VendorsPage"), "VendorDetailPage") },
      { path: "budgets", lazy: page(() => import("./pages/BudgetsPage"), "BudgetsPage") },
      { path: "reports", lazy: page(() => import("./pages/OperationsPages"), "ReportsPage") },
      { path: "audit", lazy: page(() => import("./pages/OperationsPages"), "AuditLogPage") },
      { path: "members", lazy: page(() => import("./pages/AdminPages"), "MembersPage") },
      { path: "settings", lazy: page(() => import("./pages/AdminPages"), "ApprovalRulesPage") },
      { path: "*", element: <NotFound /> },
    ],
  },
  { path: "*", element: <NotFound /> },
];

export const createRouter = () => createBrowserRouter(routes);
