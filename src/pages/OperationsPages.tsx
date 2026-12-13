import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useNavigate, useParams } from "react-router";
import { Alert, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Pagination, Select, StatusBadge, Textarea, errorMessage } from "../components/ui";
import { api } from "../lib/api";
import { formatDate, formatDateTime, formatMoney } from "../lib/format";
import { useOrg } from "../lib/org";
import { has, ROLE_LABELS } from "../lib/permissions";
import type { PendingApproval, PurchaseOrder, PurchaseOrderStatus, PurchaseOrderSummary } from "../lib/types";

export function ApprovalsPage() {
  const org = useOrg();
  const navigate = useNavigate();
  const [offset, setOffset] = useState(0);
  const list = useQuery({ queryKey: ["approvals", org.orgId, offset], queryFn: () => api.approvals.pending(org.orgId, { limit: 20, offset }) });

  return (
    <>
      <PageHeader title="Approvals" subtitle="Requisitions waiting for your decision, oldest first" />
      <Card>
        {list.isLoading ? <LoadingBlock /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : list.data!.data.length === 0 ? (
          <EmptyState title="Nothing to approve" description="Requisitions appear here when their current approval step needs your role." />
        ) : (
          <>
            <DataTable<PendingApproval>
              caption="Pending approvals"
              rows={list.data!.data}
              rowKey={(r) => r.id}
              onRowClick={(r) => navigate(`/orgs/${org.orgId}/requisitions/${r.id}`)}
              columns={[
                { header: "Number", cell: (r) => <span className="font-medium text-teal-700">{r.number}</span> },
                { header: "Title", cell: (r) => <span className="block max-w-64 truncate">{r.title}</span> },
                { header: "Requester", cell: (r) => r.requesterName },
                { header: "Budget", cell: (r) => r.budgetCode },
                { header: "Step", cell: (r) => `${r.stepNo} of ${r.totalSteps} · ${ROLE_LABELS[r.requiredRole]}` },
                { header: "Total", cell: (r) => formatMoney(r.totalCents, org.currency), className: "text-right" },
                { header: "Submitted", cell: (r) => formatDateTime(r.submittedAt) },
              ]}
            />
            <Pagination {...list.data!.page} onChange={setOffset} />
          </>
        )}
      </Card>
    </>
  );
}

export function PurchaseOrdersPage() {
  const org = useOrg();
  const navigate = useNavigate();
  const [status, setStatus] = useState<PurchaseOrderStatus | "">("");
  const [offset, setOffset] = useState(0);
  const query = { status: status || undefined, limit: 20, offset };
  const list = useQuery({ queryKey: ["purchase-orders", org.orgId, query], queryFn: () => api.purchaseOrders.list(org.orgId, query) });

  return (
    <>
      <PageHeader title="Purchase orders" subtitle="Issued from approved requisitions; receive them to record vendor performance" />
      <Card>
        <div className="mb-4">
          <Select aria-label="Filter by status" className="max-w-40" value={status} onChange={(e) => { setStatus(e.target.value as PurchaseOrderStatus | ""); setOffset(0); }}>
            <option value="">All statuses</option>
            <option value="issued">Issued</option>
            <option value="received">Received</option>
            <option value="cancelled">Cancelled</option>
          </Select>
        </div>
        {list.isLoading ? <LoadingBlock /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : list.data!.data.length === 0 ? (
          <EmptyState title="No purchase orders" description="Finance issues purchase orders from approved requisitions." />
        ) : (
          <>
            <DataTable<PurchaseOrderSummary>
              caption="Purchase orders"
              rows={list.data!.data}
              rowKey={(p) => p.id}
              onRowClick={(p) => navigate(p.id)}
              columns={[
                { header: "Number", cell: (p) => <span className="font-medium text-teal-700">{p.number}</span> },
                { header: "Vendor", cell: (p) => p.vendorName },
                { header: "Requisition", cell: (p) => p.requisitionNumber },
                { header: "Status", cell: (p) => <StatusBadge status={p.status} /> },
                { header: "Total", cell: (p) => formatMoney(p.totalCents, org.currency), className: "text-right" },
                { header: "Issued", cell: (p) => formatDate(p.issuedAt) },
                { header: "Expected", cell: (p) => formatDate(p.expectedDeliveryDate) },
              ]}
            />
            <Pagination {...list.data!.page} onChange={setOffset} />
          </>
        )}
      </Card>
    </>
  );
}

export function PurchaseOrderDetailPage() {
  const org = useOrg();
  const { poId } = useParams();
  const qc = useQueryClient();
  const key = ["purchase-order", org.orgId, poId];
  const po = useQuery({ queryKey: key, queryFn: () => api.purchaseOrders.get(org.orgId, poId!) });
  const [dialog, setDialog] = useState<null | "receive" | "cancel">(null);
  const [rating, setRating] = useState("5");
  const [notes, setNotes] = useState("");
  const [reason, setReason] = useState("");

  const done = (p: PurchaseOrder) => {
    qc.setQueryData(key, p);
    for (const k of ["purchase-orders", "budgets", "reports", "requisitions", "vendor"]) qc.invalidateQueries({ queryKey: [k, org.orgId] });
    setDialog(null);
  };
  const receive = useMutation({ mutationFn: () => api.purchaseOrders.receive(org.orgId, poId!, { qualityRating: Number(rating), notes: notes || undefined }), onSuccess: done });
  const cancel = useMutation({ mutationFn: () => api.purchaseOrders.cancel(org.orgId, poId!, reason), onSuccess: done });

  if (po.isLoading) return <LoadingBlock />;
  if (po.error) return <ErrorState error={po.error} onRetry={() => po.refetch()} />;
  const p = po.data!;
  const money = (c: number) => formatMoney(c, org.currency);
  const canManage = has(org.role, "managePurchaseOrders") && p.status === "issued";

  return (
    <>
      <PageHeader
        title={<span className="flex items-center gap-3">{p.number} <StatusBadge status={p.status} /></span>}
        subtitle={<>{p.vendorName} · <Link to={`/orgs/${org.orgId}/purchase-orders`} className="text-teal-700 hover:underline">All purchase orders</Link></>}
        actions={canManage && (
          <>
            <Button onClick={() => { receive.reset(); setDialog("receive"); }}>Record receipt</Button>
            <Button variant="danger" onClick={() => { cancel.reset(); setDialog("cancel"); }}>Cancel PO</Button>
          </>
        )}
      />
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Items" className="lg:col-span-2">
          <DataTable
            caption="Purchase order items"
            rows={p.items}
            rowKey={(i) => String(i.position)}
            columns={[
              { header: "#", cell: (i) => i.position },
              { header: "Description", cell: (i) => <span className="whitespace-normal">{i.description}</span>, className: "w-full" },
              { header: "Qty", cell: (i) => i.quantity, className: "text-right" },
              { header: "Unit price", cell: (i) => money(i.unitPriceCents), className: "text-right" },
              { header: "Line total", cell: (i) => money(i.lineTotalCents), className: "text-right" },
            ]}
          />
          <p className="mt-3 border-t border-slate-200 pt-3 text-right text-sm">Total <strong className="ml-2 text-base">{money(p.totalCents)}</strong></p>
        </Card>
        <Card title="Details">
          <dl className="space-y-2 text-sm">
            {([
              ["Requisition", <Link key="r" className="text-teal-700 hover:underline" to={`/orgs/${org.orgId}/requisitions/${p.requisitionId}`}>{p.requisitionNumber}</Link>],
              ["Vendor", <Link key="v" className="text-teal-700 hover:underline" to={`/orgs/${org.orgId}/vendors/${p.vendorId}`}>{p.vendorName}</Link>],
              ["Issued by", p.issuedByName],
              ["Issued", formatDateTime(p.issuedAt)],
              ["Expected delivery", formatDate(p.expectedDeliveryDate)],
              ["Received", formatDateTime(p.receivedAt)],
              ["Quality", p.qualityRating ? `${p.qualityRating} / 5` : "—"],
              ["Cancelled", formatDateTime(p.cancelledAt)],
            ] as const).map(([k, v]) => (
              <div key={k} className="flex justify-between gap-4"><dt className="text-slate-500">{k}</dt><dd className="text-right text-slate-900">{v}</dd></div>
            ))}
          </dl>
          {p.receiptNotes && <p className="mt-3 border-t border-slate-200 pt-3 text-sm text-slate-700">{p.receiptNotes}</p>}
        </Card>
      </div>

      <Modal open={dialog === "receive"} title="Record receipt" onClose={() => setDialog(null)}>
        <form noValidate onSubmit={(e) => { e.preventDefault(); receive.mutate(); }} className="space-y-3">
          {receive.error && <Alert>{errorMessage(receive.error)}</Alert>}
          <Field label="Quality rating" htmlFor="rcv-rating">
            <Select id="rcv-rating" value={rating} onChange={(e) => setRating(e.target.value)}>
              {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{n} – {["", "Unacceptable", "Poor", "Acceptable", "Good", "Excellent"][n]}</option>)}
            </Select>
          </Field>
          <Field label="Notes" htmlFor="rcv-notes"><Textarea id="rcv-notes" rows={3} value={notes} onChange={(e) => setNotes(e.target.value)} /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setDialog(null)}>Back</Button>
            <Button type="submit" loading={receive.isPending}>Mark received</Button>
          </div>
        </form>
      </Modal>
      <Modal open={dialog === "cancel"} title="Cancel purchase order" onClose={() => setDialog(null)}>
        <form noValidate onSubmit={(e) => { e.preventDefault(); cancel.mutate(); }} className="space-y-3">
          {cancel.error && <Alert>{errorMessage(cancel.error)}</Alert>}
          <p className="text-sm text-slate-600">{money(p.totalCents)} of committed funds will be released and the requisition closed.</p>
          <Field label="Reason (required)" htmlFor="po-reason"><Textarea id="po-reason" rows={3} value={reason} onChange={(e) => setReason(e.target.value)} /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setDialog(null)}>Back</Button>
            <Button type="submit" variant="danger" disabled={reason.trim().length < 3} loading={cancel.isPending}>Cancel PO</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

export function ReportsPage() {
  const org = useOrg();
  const [from, setFrom] = useState("");
  const [to, setTo] = useState("");
  const spend = useQuery({ queryKey: ["reports", org.orgId, "spend", from, to], queryFn: () => api.reports.spendByVendor(org.orgId, { from: from || undefined, to: to || undefined }) });
  const util = useQuery({ queryKey: ["reports", org.orgId, "utilization"], queryFn: () => api.reports.budgetUtilization(org.orgId) });
  const money = (c: number) => formatMoney(c, org.currency);
  const max = Math.max(1, ...(spend.data?.data.map((d) => d.spendCents) ?? [1]));

  return (
    <>
      <PageHeader title="Reports" subtitle="Committed spend excludes cancelled purchase orders" />
      <div className="grid gap-6 xl:grid-cols-2">
        <Card title="Spend by vendor" actions={
          <div className="flex gap-2">
            <Input aria-label="From date" type="date" value={from} onChange={(e) => setFrom(e.target.value)} className="w-40" />
            <Input aria-label="To date" type="date" value={to} onChange={(e) => setTo(e.target.value)} className="w-40" />
          </div>
        }>
          {spend.isLoading ? <LoadingBlock /> : spend.error ? <ErrorState error={spend.error} /> : spend.data!.data.length === 0 ? <EmptyState title="No spend in this period" /> : (
            <ul className="space-y-3">
              {spend.data!.data.map((d) => (
                <li key={d.vendorId}>
                  <div className="mb-1 flex justify-between text-sm"><span className="font-medium">{d.vendorName}</span><span>{money(d.spendCents)} · {d.purchaseOrders} PO</span></div>
                  <div className="h-2 rounded-full bg-slate-100"><div className="h-2 rounded-full bg-teal-600" style={{ width: `${(d.spendCents / max) * 100}%` }} /></div>
                </li>
              ))}
            </ul>
          )}
        </Card>
        <Card title="Budget utilization">
          {util.isLoading ? <LoadingBlock /> : util.error ? <ErrorState error={util.error} /> : util.data!.data.length === 0 ? <EmptyState title="No budgets" /> : (
            <DataTable
              caption="Budget utilization"
              rows={util.data!.data}
              rowKey={(b) => b.budgetId}
              columns={[
                { header: "Budget", cell: (b) => `${b.code} · FY${b.fiscalYear}` },
                { header: "Committed", cell: (b) => money(b.committedCents), className: "text-right" },
                { header: "Reserved", cell: (b) => money(b.reservedCents), className: "text-right" },
                { header: "Available", cell: (b) => money(b.availableCents), className: "text-right" },
                { header: "Used", cell: (b) => `${Math.round(b.utilization * 100)}%`, className: "text-right" },
              ]}
            />
          )}
        </Card>
      </div>
    </>
  );
}

export function AuditLogPage() {
  const org = useOrg();
  const [entityType, setEntityType] = useState("");
  const [offset, setOffset] = useState(0);
  const query = { entityType: entityType || undefined, limit: 25, offset };
  const list = useQuery({ queryKey: ["audit", org.orgId, query], queryFn: () => api.audit.list(org.orgId, query) });

  return (
    <>
      <PageHeader title="Audit log" subtitle="Append-only record of every change, written in the same transaction as the change" />
      <Card>
        <div className="mb-4">
          <Select aria-label="Filter by entity" className="max-w-48" value={entityType} onChange={(e) => { setEntityType(e.target.value); setOffset(0); }}>
            <option value="">All entities</option>
            {["requisition", "purchase_order", "vendor", "budget", "user", "organization"].map((t) => <option key={t} value={t}>{t.replace("_", " ")}</option>)}
          </Select>
        </div>
        {list.isLoading ? <LoadingBlock /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : list.data!.data.length === 0 ? <EmptyState title="No audit entries" /> : (
          <>
            <DataTable
              caption="Audit log"
              rows={list.data!.data}
              rowKey={(a) => a.id}
              columns={[
                { header: "When", cell: (a) => formatDateTime(a.createdAt) },
                { header: "Actor", cell: (a) => a.actorName ?? "System" },
                { header: "Action", cell: (a) => <code className="rounded bg-slate-100 px-1.5 py-0.5 text-xs">{a.action}</code> },
                { header: "Entity", cell: (a) => a.entityType },
                { header: "Details", cell: (a) => <span className="block max-w-md truncate text-xs text-slate-500" title={JSON.stringify(a.data)}>{JSON.stringify(a.data)}</span> },
              ]}
            />
            <Pagination {...list.data!.page} onChange={setOffset} />
          </>
        )}
      </Card>
    </>
  );
}


