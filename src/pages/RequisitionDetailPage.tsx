import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import { Alert, Button, Card, DataTable, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Select, StatusBadge, Textarea, errorMessage } from "../components/ui";
import { ApiError, api } from "../lib/api";
import { formatDate, formatDateTime, formatMoney, todayPlus } from "../lib/format";
import { useOrg } from "../lib/org";
import { ROLE_LABELS } from "../lib/permissions";
import type { Requisition, RequisitionItem } from "../lib/types";

type Dialog = null | "approve" | "reject" | "cancel" | "po";

export function RequisitionDetailPage() {
  const org = useOrg();
  const { requisitionId } = useParams();
  const navigate = useNavigate();
  const location = useLocation();
  const notice = (location.state as { notice?: string } | null)?.notice;
  const qc = useQueryClient();
  const key = ["requisition", org.orgId, requisitionId];
  const req = useQuery({ queryKey: key, queryFn: () => api.requisitions.get(org.orgId, requisitionId!) });
  const [dialog, setDialog] = useState<Dialog>(null);
  const [comment, setComment] = useState("");
  const [deliveryDate, setDeliveryDate] = useState(todayPlus(14));
  const [vendorId, setVendorId] = useState("");

  const vendors = useQuery({
    queryKey: ["vendors", org.orgId, "active"],
    queryFn: () => api.vendors.list(org.orgId, { status: "active", limit: 100 }),
    enabled: dialog === "po",
  });

  const refresh = (r?: Requisition) => {
    if (r) qc.setQueryData(key, r);
    qc.invalidateQueries({ queryKey: ["requisitions", org.orgId] });
    qc.invalidateQueries({ queryKey: ["approvals", org.orgId] });
    qc.invalidateQueries({ queryKey: ["budgets", org.orgId] });
    qc.invalidateQueries({ queryKey: ["reports", org.orgId] });
  };

  const action = useMutation({
    mutationFn: async (kind: "submit" | "approve" | "reject" | "cancel") => {
      const id = requisitionId!;
      if (kind === "submit") return api.requisitions.submit(org.orgId, id);
      if (kind === "approve") return api.requisitions.approve(org.orgId, id, comment || undefined);
      if (kind === "reject") return api.requisitions.reject(org.orgId, id, comment);
      return api.requisitions.cancel(org.orgId, id, comment || undefined);
    },
    onSuccess: (r) => { refresh(r); setDialog(null); setComment(""); },
    onError: (err) => { if (err instanceof ApiError && err.status === 409) refresh(); },
  });

  const issuePo = useMutation({
    mutationFn: () => api.purchaseOrders.create(org.orgId, { requisitionId: requisitionId!, expectedDeliveryDate: deliveryDate, vendorId: vendorId || undefined }),
    onSuccess: (po) => { refresh(); qc.invalidateQueries({ queryKey: ["purchase-orders", org.orgId] }); navigate(`/orgs/${org.orgId}/purchase-orders/${po.id}`); },
  });

  if (req.isLoading) return <LoadingBlock />;
  if (req.error) return <ErrorState error={req.error} onRetry={() => req.refetch()} />;
  const r = req.data!;
  const money = (c: number) => formatMoney(c, org.currency);
  const actionError = action.error ?? issuePo.error;

  return (
    <>
      <PageHeader
        title={<span className="flex flex-wrap items-center gap-3">{r.number} <StatusBadge status={r.status} /></span>}
        subtitle={<>{r.title} · <Link to={`/orgs/${org.orgId}/requisitions`} className="text-teal-700 hover:underline">All requisitions</Link></>}
        actions={
          <>
            {r.actions.canEdit && <Link to="edit" className="rounded-md bg-white px-3.5 py-2 text-sm font-medium text-slate-800 ring-1 ring-slate-300 hover:bg-slate-50">Edit</Link>}
            {r.actions.canSubmit && <Button loading={action.isPending && action.variables === "submit"} onClick={() => action.mutate("submit")}>Submit for approval</Button>}
            {r.actions.canDecide && <Button onClick={() => { action.reset(); setDialog("approve"); }}>Approve</Button>}
            {r.actions.canDecide && <Button variant="danger" onClick={() => { action.reset(); setDialog("reject"); }}>Reject</Button>}
            {r.actions.canIssuePurchaseOrder && <Button onClick={() => { issuePo.reset(); setVendorId(r.vendorId ?? ""); setDialog("po"); }}>Issue purchase order</Button>}
            {r.actions.canCancel && <Button variant="secondary" onClick={() => { action.reset(); setDialog("cancel"); }}>Cancel requisition</Button>}
          </>
        }
      />

      {notice && !action.isSuccess && <div className="mb-4"><Alert>{notice}</Alert></div>}
      {actionError && !dialog && (
        <div className="mb-4">
          <Alert>
            {actionError instanceof ApiError && actionError.code === "BUDGET_EXCEEDED"
              ? `The budget cannot cover this requisition: ${money((actionError.details as { availableCents: number }).availableCents)} available, ${money(r.totalCents)} requested.`
              : errorMessage(actionError)}
          </Alert>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        <div className="space-y-6 lg:col-span-2">
          <Card title="Line items">
            <DataTable<RequisitionItem>
              caption="Line items"
              rows={r.items}
              rowKey={(i) => i.id}
              columns={[
                { header: "#", cell: (i) => i.position },
                { header: "Description", cell: (i) => <span className="whitespace-normal">{i.description}</span>, className: "w-full" },
                { header: "Qty", cell: (i) => i.quantity, className: "text-right" },
                { header: "Unit price", cell: (i) => money(i.unitPriceCents), className: "text-right" },
                { header: "Line total", cell: (i) => money(i.lineTotalCents), className: "text-right" },
              ]}
            />
            <p className="mt-3 border-t border-slate-200 pt-3 text-right text-sm">Total <strong className="ml-2 text-base">{money(r.totalCents)}</strong></p>
          </Card>
          {r.justification && <Card title="Justification"><p className="whitespace-pre-wrap text-sm text-slate-700">{r.justification}</p></Card>}
        </div>

        <div className="space-y-6">
          <Card title="Summary">
            <dl className="space-y-2 text-sm">
              {([
                ["Requester", r.requesterName],
                ["Budget", `${r.budgetCode} · ${r.budgetName}`],
                ["Vendor", r.vendorName ?? "Not chosen"],
                ["Needed by", formatDate(r.neededBy)],
                ["Created", formatDateTime(r.createdAt)],
                ["Submitted", formatDateTime(r.submittedAt)],
              ] as const).map(([k, v]) => (
                <div key={k} className="flex justify-between gap-4"><dt className="text-slate-500">{k}</dt><dd className="text-right text-slate-900">{v}</dd></div>
              ))}
              {r.purchaseOrderId && (
                <div className="flex justify-between gap-4"><dt className="text-slate-500">Purchase order</dt><dd><Link className="text-teal-700 hover:underline" to={`/orgs/${org.orgId}/purchase-orders/${r.purchaseOrderId}`}>{r.purchaseOrderNumber}</Link></dd></div>
              )}
            </dl>
          </Card>
          <Card title="Approval chain">
            {r.steps.length === 0 ? (
              <p className="text-sm text-slate-500">{r.status === "draft" ? "Steps are created from the approval rules when the requisition is submitted." : "No approval was required by the rules."}</p>
            ) : (
              <ol className="space-y-3" aria-label="Approval steps">
                {r.steps.map((s) => (
                  <li key={s.stepNo} className="flex gap-3 text-sm">
                    <span className="mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-slate-100 text-xs font-semibold text-slate-600">{s.stepNo}</span>
                    <div className="min-w-0">
                      <p className="flex flex-wrap items-center gap-2 font-medium text-slate-900">{ROLE_LABELS[s.requiredRole]} approval <StatusBadge status={s.status} /></p>
                      {s.decidedByName && <p className="text-slate-500">{s.decidedByName} · {formatDateTime(s.decidedAt)}</p>}
                      {s.comment && <p className="mt-1 text-slate-700">“{s.comment}”</p>}
                    </div>
                  </li>
                ))}
              </ol>
            )}
          </Card>
        </div>
      </div>

      <Modal open={dialog === "approve" || dialog === "reject" || dialog === "cancel"} title={dialog === "approve" ? "Approve requisition" : dialog === "reject" ? "Reject requisition" : "Cancel requisition"} onClose={() => setDialog(null)}>
        <form noValidate onSubmit={(e) => { e.preventDefault(); action.mutate(dialog as "approve" | "reject" | "cancel"); }} className="space-y-3">
          {action.error && <Alert>{errorMessage(action.error)}</Alert>}
          <p className="text-sm text-slate-600">{r.number} · {money(r.totalCents)}{dialog === "reject" || dialog === "cancel" ? " · the budget reservation will be released." : ""}</p>
          <Field label={dialog === "reject" ? "Reason (required)" : "Comment (optional)"} htmlFor="decision-comment">
            <Textarea id="decision-comment" rows={3} value={comment} onChange={(e) => setComment(e.target.value)} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setDialog(null)}>Back</Button>
            <Button type="submit" variant={dialog === "approve" ? "primary" : "danger"} disabled={dialog === "reject" && comment.trim().length < 3} loading={action.isPending}>
              {dialog === "approve" ? "Approve" : dialog === "reject" ? "Reject" : "Cancel requisition"}
            </Button>
          </div>
        </form>
      </Modal>

      <Modal open={dialog === "po"} title="Issue purchase order" onClose={() => setDialog(null)}>
        <form noValidate onSubmit={(e) => { e.preventDefault(); issuePo.mutate(); }} className="space-y-3">
          {issuePo.error && <Alert>{errorMessage(issuePo.error)}</Alert>}
          <p className="text-sm text-slate-600">{money(r.totalCents)} moves from reserved to committed on {r.budgetCode}.</p>
          <Field label="Vendor" htmlFor="po-vendor">
            <Select id="po-vendor" value={vendorId} onChange={(e) => setVendorId(e.target.value)}>
              <option value="">Choose a vendor…</option>
              {vendors.data?.data.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
            </Select>
          </Field>
          <Field label="Expected delivery date" htmlFor="po-date"><Input id="po-date" type="date" value={deliveryDate} onChange={(e) => setDeliveryDate(e.target.value)} /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setDialog(null)}>Back</Button>
            <Button type="submit" disabled={!vendorId || !deliveryDate} loading={issuePo.isPending}>Issue PO</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}
