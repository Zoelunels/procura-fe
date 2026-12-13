import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router";
import { Card, DataTable, EmptyState, ErrorState, Input, LoadingBlock, PageHeader, Pagination, Select, StatusBadge } from "../components/ui";
import { api } from "../lib/api";
import { formatDate, formatMoney } from "../lib/format";
import { useOrg } from "../lib/org";
import { has } from "../lib/permissions";
import type { RequisitionStatus, RequisitionSummary } from "../lib/types";

const STATUSES: RequisitionStatus[] = ["draft", "submitted", "approved", "ordered", "rejected", "cancelled"];

export function RequisitionsPage() {
  const org = useOrg();
  const navigate = useNavigate();
  const [params, setParams] = useSearchParams();
  const [q, setQ] = useState(params.get("q") ?? "");
  const status = params.get("status") ?? "";
  const mine = params.get("mine") === "true";
  const offset = Number(params.get("offset") ?? 0) || 0;
  const seesAll = org.role !== "requester";

  const set = (patch: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    for (const [k, v] of Object.entries(patch)) if (v) next.set(k, v); else next.delete(k);
    if (!("offset" in patch)) next.delete("offset");
    setParams(next, { replace: true });
  };

  const query = { status: status || undefined, mine: mine || undefined, q: params.get("q") || undefined, limit: 20, offset };
  const list = useQuery({ queryKey: ["requisitions", org.orgId, query], queryFn: () => api.requisitions.list(org.orgId, query) });

  return (
    <>
      <PageHeader
        title="Requisitions"
        subtitle={seesAll ? "All purchase requests in this organization" : "Your purchase requests"}
        actions={has(org.role, "createRequisitions") && <Link to="new" className="rounded-md bg-teal-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-teal-800">New requisition</Link>}
      />
      <Card>
        <form className="mb-4 flex flex-wrap gap-3" onSubmit={(e) => { e.preventDefault(); set({ q: q.trim() || null }); }} role="search">
          <Input aria-label="Search requisitions" placeholder="Search title or number, press Enter" className="max-w-xs" value={q} onChange={(e) => setQ(e.target.value)} />
          <Select aria-label="Filter by status" className="max-w-40" value={status} onChange={(e) => set({ status: e.target.value || null })}>
            <option value="">All statuses</option>
            {STATUSES.map((s) => <option key={s} value={s}>{s[0]!.toUpperCase() + s.slice(1)}</option>)}
          </Select>
          {seesAll && (
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input type="checkbox" checked={mine} onChange={(e) => set({ mine: e.target.checked ? "true" : null })} className="rounded border-slate-300" />
              Only mine
            </label>
          )}
        </form>
        {list.isLoading ? <LoadingBlock /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : list.data!.data.length === 0 ? (
          <EmptyState
            title={status || query.q || mine ? "No requisitions match your filters" : "No requisitions yet"}
            action={has(org.role, "createRequisitions") && !status && <Link to="new" className="text-sm font-medium text-teal-700 hover:underline">Create the first one</Link>}
          />
        ) : (
          <>
            <DataTable<RequisitionSummary>
              caption="Requisitions"
              rows={list.data!.data}
              rowKey={(r) => r.id}
              onRowClick={(r) => navigate(r.id)}
              columns={[
                { header: "Number", cell: (r) => <span className="font-medium text-teal-700">{r.number}</span> },
                { header: "Title", cell: (r) => <span className="block max-w-64 truncate">{r.title}</span> },
                ...(seesAll ? [{ header: "Requester", cell: (r: RequisitionSummary) => r.requesterName }] : []),
                { header: "Budget", cell: (r) => r.budgetCode },
                { header: "Vendor", cell: (r) => r.vendorName ?? "—" },
                { header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
                { header: "Total", cell: (r) => formatMoney(r.totalCents, org.currency), className: "text-right" },
                { header: "Created", cell: (r) => formatDate(r.createdAt) },
              ]}
            />
            <Pagination {...list.data!.page} onChange={(o) => set({ offset: String(o) })} />
          </>
        )}
      </Card>
    </>
  );
}
