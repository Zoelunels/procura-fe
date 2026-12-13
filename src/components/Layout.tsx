import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { NavLink, Navigate, Outlet, useNavigate, useParams } from "react-router";
import { api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { type Capability, has, ROLE_LABELS } from "../lib/permissions";

const NAV: { to: string; label: string; cap?: Capability }[] = [
  { to: "", label: "Dashboard" },
  { to: "requisitions", label: "Requisitions" },
  { to: "approvals", label: "Approvals", cap: "approve" },
  { to: "purchase-orders", label: "Purchase orders", cap: "purchaseOrders" },
  { to: "vendors", label: "Vendors" },
  { to: "budgets", label: "Budgets" },
  { to: "reports", label: "Reports", cap: "reports" },
  { to: "audit", label: "Audit log", cap: "audit" },
  { to: "members", label: "Members", cap: "members" },
  { to: "settings", label: "Approval rules" },
];

export function OrgLayout() {
  const { orgId } = useParams();
  const { session, signOut } = useAuth();
  const navigate = useNavigate();
  const [menuOpen, setMenuOpen] = useState(false);
  const membership = session?.memberships.find((m) => m.orgId === orgId);

  const pending = useQuery({
    queryKey: ["approvals", orgId, "count"],
    queryFn: () => api.approvals.pending(orgId!, { limit: 1 }),
    enabled: !!membership && has(membership.role, "approve"),
    refetchInterval: 60_000,
  });

  if (!session) return <Navigate to="/login" replace />;
  if (!membership) return <Navigate to="/" replace />;

  const items = NAV.filter((n) => !n.cap || has(membership.role, n.cap));
  const nav = (
    <nav aria-label="Main" className="flex flex-col gap-0.5">
      {items.map((n) => (
        <NavLink
          key={n.to}
          to={`/orgs/${orgId}/${n.to}`}
          end={n.to === ""}
          onClick={() => setMenuOpen(false)}
          className={({ isActive }) =>
            `flex items-center justify-between rounded-md px-3 py-2 text-sm ${isActive ? "bg-teal-50 font-medium text-teal-800" : "text-slate-700 hover:bg-slate-100"}`
          }
        >
          {n.label}
          {n.to === "approvals" && (pending.data?.page.total ?? 0) > 0 && (
            <span aria-label={`${pending.data!.page.total} pending`} className="rounded-full bg-amber-500 px-1.5 text-xs font-semibold text-white">
              {pending.data!.page.total}
            </span>
          )}
        </NavLink>
      ))}
    </nav>
  );

  return (
    <div className="min-h-screen bg-slate-50">
      <header className="sticky top-0 z-20 border-b border-slate-200 bg-white">
        <div className="flex h-14 items-center gap-3 px-4">
          <button type="button" className="rounded p-1.5 text-slate-600 hover:bg-slate-100 lg:hidden" aria-label="Toggle navigation" aria-expanded={menuOpen} onClick={() => setMenuOpen((v) => !v)}>☰</button>
          <span className="font-semibold tracking-tight text-teal-800">Procura</span>
          <label className="sr-only" htmlFor="org-switch">Organization</label>
          <select
            id="org-switch"
            value={orgId}
            onChange={(e) => navigate(`/orgs/${e.target.value}`)}
            className="max-w-48 truncate rounded-md border-0 py-1 pl-2 pr-7 text-sm ring-1 ring-slate-300"
          >
            {session.memberships.map((m) => (
              <option key={m.orgId} value={m.orgId}>{m.orgName}</option>
            ))}
          </select>
          <div className="ml-auto flex items-center gap-3 text-sm">
            <span className="hidden text-right sm:block">
              <span className="block font-medium text-slate-900">{session.user.fullName}</span>
              <span className="block text-xs text-slate-500">{ROLE_LABELS[membership.role]} · {membership.currency}</span>
            </span>
            <button type="button" onClick={() => { signOut(); navigate("/login"); }} className="rounded-md px-2.5 py-1.5 text-slate-700 ring-1 ring-slate-300 hover:bg-slate-50">
              Sign out
            </button>
          </div>
        </div>
      </header>
      <div className="flex">
        <aside className="hidden w-56 shrink-0 border-r border-slate-200 bg-white p-3 lg:block lg:min-h-[calc(100vh-3.5rem)]">{nav}</aside>
        {menuOpen && <div className="fixed inset-x-0 top-14 z-10 border-b border-slate-200 bg-white p-3 shadow-lg lg:hidden">{nav}</div>}
        <main className="min-w-0 flex-1 p-4 sm:p-6 lg:p-8">
          <Outlet />
        </main>
      </div>
    </div>
  );
}
