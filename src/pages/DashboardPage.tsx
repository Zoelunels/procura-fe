import { useQuery } from "@tanstack/react-query";
import { Link } from "react-router";
import { Card, DataTable, EmptyState, ErrorState, LoadingBlock, PageHeader, ProgressBar, Stat, StatusBadge } from "../components/ui";
import { api } from "../lib/api";
import { formatDate, formatMoney, formatPercent } from "../lib/format";
import { useOrg } from "../lib/org";
import { has } from "../lib/permissions";
import type { RequisitionSummary } from "../lib/types";

export function DashboardPage() {
  const org = useOrg();
  const canReports = has(org.role, "reports");
  const summary = useQuery({ queryKey: ["reports", org.orgId, "summary"], queryFn: () => api.reports.summary(org.orgId), enabled: canReports });
  const utilization = useQuery({ queryKey: ["reports", org.orgId, "utilization"], queryFn: () => api.reports.budgetUtilization(org.orgId), enabled: canReports });
  const recent = useQuery({
    queryKey: ["requisitions", org.orgId, { mine: !canReports, limit: 5 }],
    queryFn: () => api.requisitions.list(org.orgId, { limit: 5, mine: canReports ? undefined : true }),
  });
  const money = (c: number) => formatMoney(c, org.currency);

  return (
    <>
      <PageHeader
        title={`Welcome to ${org.orgName}`}
        subtitle={canReports ? "Spend, budgets and requisitions at a glance" : "Your recent requisitions"}
        actions={has(org.role, "createRequisitions") && <Link to="requisitions/new" className="rounded-md bg-teal-700 px-3.5 py-2 text-sm font-medium text-white hover:bg-teal-800">New requisition</Link>}
      />

      {canReports && (
        summary.isLoading ? <LoadingBlock /> : summary.error ? <ErrorState error={summary.error} onRetry={() => summary.refetch()} /> : summary.data && (
          <div className="mb-6 grid grid-cols-2 gap-4 lg:grid-cols-4">
            <Stat label="Awaiting approval" value={summary.data.requisitionsByStatus.submitted} hint={`${summary.data.requisitionsByStatus.approved} approved, not yet ordered`} />
            <Stat label="Open purchase orders" value={summary.data.openPurchaseOrders} hint={`${summary.data.receivedPurchaseOrders} received`} />
            <Stat label="Committed spend" value={money(summary.data.totalSpendCents)} hint={`${money(summary.data.reservedCents)} reserved`} />
            <Stat label="Avg. approval time" value={summary.data.averageApprovalHours === null ? "—" : `${summary.data.averageApprovalHours} h`} />
          </div>
        )
      )}

      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Recent requisitions" actions={<Link to="requisitions" className="text-sm text-teal-700 hover:underline">View all</Link>}>
          {recent.isLoading ? <LoadingBlock /> : recent.error ? <ErrorState error={recent.error} onRetry={() => recent.refetch()} /> : recent.data!.data.length === 0 ? (
            <EmptyState title="No requisitions yet" description="Create a requisition to request a purchase against a budget." />
          ) : (
            <DataTable<RequisitionSummary>
              caption="Recent requisitions"
              rows={recent.data!.data}
              rowKey={(r) => r.id}
              columns={[
                { header: "Number", cell: (r) => <Link className="font-medium text-teal-700 hover:underline" to={`requisitions/${r.id}`}>{r.number}</Link> },
                { header: "Title", cell: (r) => <span className="block max-w-56 truncate">{r.title}</span> },
                { header: "Status", cell: (r) => <StatusBadge status={r.status} /> },
                { header: "Total", cell: (r) => money(r.totalCents), className: "text-right" },
                { header: "Created", cell: (r) => formatDate(r.createdAt) },
              ]}
            />
          )}
        </Card>

        {canReports && (
          <Card title="Budget utilization">
            {utilization.isLoading ? <LoadingBlock /> : utilization.error ? <ErrorState error={utilization.error} /> : utilization.data!.data.length === 0 ? (
              <EmptyState title="No budgets" description="Finance can create budgets per department and fiscal year." />
            ) : (
              <ul className="space-y-4">
                {utilization.data!.data.slice(0, 6).map((b) => (
                  <li key={b.budgetId}>
                    <div className="mb-1 flex justify-between text-sm">
                      <span className="font-medium text-slate-800">{b.code} <span className="font-normal text-slate-500">· {b.name} · FY{b.fiscalYear}</span></span>
                      <span className="text-slate-600">{formatPercent(b.utilization)}</span>
                    </div>
                    <ProgressBar value={b.utilization} label={`${b.code} utilization`} />
                    <p className="mt-1 text-xs text-slate-500">{money(b.availableCents)} available of {money(b.amountCents)}</p>
                  </li>
                ))}
              </ul>
            )}
          </Card>
        )}
      </div>
    </>
  );
}
