import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { Link, useNavigate, useParams } from "react-router";
import { z } from "zod";
import { Alert, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Pagination, Select, Stat, StatusBadge, errorMessage } from "../components/ui";
import { ApiError, api } from "../lib/api";
import { formatDate, formatMoney, formatPercent } from "../lib/format";
import { useOrg } from "../lib/org";
import { has } from "../lib/permissions";
import type { Vendor, VendorStatus } from "../lib/types";

const PAGE = 20;

const vendorSchema = z.object({
  name: z.string().trim().min(2, "At least 2 characters").max(160),
  taxId: z.string().trim().max(40).optional(),
  email: z.union([z.literal(""), z.string().trim().email("Enter a valid email")]).optional(),
  phone: z.string().trim().max(40).optional(),
  category: z.string().trim().min(2, "At least 2 characters").max(60),
});
type VendorValues = z.infer<typeof vendorSchema>;

export function VendorsPage() {
  const org = useOrg();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const [status, setStatus] = useState<VendorStatus | "">("");
  const [q, setQ] = useState("");
  const [offset, setOffset] = useState(0);
  const [creating, setCreating] = useState(false);
  const query = { status: status || undefined, q: q || undefined, limit: PAGE, offset };
  const list = useQuery({ queryKey: ["vendors", org.orgId, query], queryFn: () => api.vendors.list(org.orgId, query) });
  const canManage = has(org.role, "manageVendors");

  const form = useForm<VendorValues>({ resolver: zodResolver(vendorSchema), defaultValues: { category: "general" } });
  const create = useMutation({
    mutationFn: (v: VendorValues) =>
      api.vendors.create(org.orgId, { name: v.name, taxId: v.taxId || null, email: v.email || null, phone: v.phone || null, category: v.category }),
    onSuccess: (v) => {
      qc.invalidateQueries({ queryKey: ["vendors", org.orgId] });
      setCreating(false);
      form.reset();
      navigate(v.id);
    },
    onError: (err) => {
      if (err instanceof ApiError) for (const [p, m] of Object.entries(err.fieldErrors())) form.setError(p as keyof VendorValues, { message: m });
    },
  });
  const { errors } = form.formState;

  return (
    <>
      <PageHeader title="Vendors" subtitle="Suppliers you can raise requisitions and purchase orders against" actions={canManage && <Button onClick={() => setCreating(true)}>Add vendor</Button>} />
      <Card>
        <div className="mb-4 flex flex-wrap gap-3">
          <Input aria-label="Search vendors" placeholder="Search name or tax ID" className="max-w-xs" value={q} onChange={(e) => { setQ(e.target.value); setOffset(0); }} />
          {org.role !== "requester" && (
            <Select aria-label="Filter by status" className="max-w-40" value={status} onChange={(e) => { setStatus(e.target.value as VendorStatus | ""); setOffset(0); }}>
              <option value="">All statuses</option>
              <option value="active">Active</option>
              <option value="pending">Pending</option>
              <option value="suspended">Suspended</option>
            </Select>
          )}
        </div>
        {list.isLoading ? <LoadingBlock /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : list.data!.data.length === 0 ? (
          <EmptyState title={q || status ? "No vendors match your filters" : "No vendors yet"} description={canManage ? "Add the suppliers your organization buys from." : undefined} />
        ) : (
          <>
            <DataTable<Vendor>
              caption="Vendors"
              rows={list.data!.data}
              rowKey={(v) => v.id}
              onRowClick={(v) => navigate(v.id)}
              columns={[
                { header: "Name", cell: (v) => <span className="font-medium text-slate-900">{v.name}</span> },
                { header: "Category", cell: (v) => v.category },
                { header: "Tax ID", cell: (v) => v.taxId ?? "—" },
                { header: "Status", cell: (v) => <StatusBadge status={v.status} /> },
                { header: "Added", cell: (v) => formatDate(v.createdAt) },
              ]}
            />
            <Pagination {...list.data!.page} onChange={setOffset} />
          </>
        )}
      </Card>

      <Modal open={creating} title="Add vendor" onClose={() => setCreating(false)}>
        <form noValidate onSubmit={form.handleSubmit((v) => create.mutate(v))} className="space-y-3">
          {create.error && <Alert>{create.error instanceof ApiError && create.error.code === "CONFLICT" ? "A vendor with this name or tax ID already exists." : errorMessage(create.error)}</Alert>}
          <Field label="Name" htmlFor="v-name" error={errors.name?.message}><Input id="v-name" {...form.register("name")} /></Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label="Tax ID" htmlFor="v-tax" error={errors.taxId?.message}><Input id="v-tax" {...form.register("taxId")} /></Field>
            <Field label="Category" htmlFor="v-cat" error={errors.category?.message}><Input id="v-cat" {...form.register("category")} /></Field>
            <Field label="Email" htmlFor="v-email" error={errors.email?.message}><Input id="v-email" type="email" {...form.register("email")} /></Field>
            <Field label="Phone" htmlFor="v-phone" error={errors.phone?.message}><Input id="v-phone" {...form.register("phone")} /></Field>
          </div>
          <p className="text-xs text-slate-500">New vendors start as pending. Activate them before use.</p>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreating(false)}>Cancel</Button>
            <Button type="submit" loading={create.isPending}>Add vendor</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

export function VendorDetailPage() {
  const org = useOrg();
  const { vendorId } = useParams();
  const qc = useQueryClient();
  const vendor = useQuery({ queryKey: ["vendor", org.orgId, vendorId], queryFn: () => api.vendors.get(org.orgId, vendorId!) });
  const perf = useQuery({
    queryKey: ["vendor", org.orgId, vendorId, "performance"],
    queryFn: () => api.vendors.performance(org.orgId, vendorId!),
    enabled: has(org.role, "vendorPerformance"),
  });
  const setStatus = useMutation({
    mutationFn: (status: VendorStatus) => api.vendors.update(org.orgId, vendorId!, { status }),
    onSuccess: (v) => {
      qc.setQueryData(["vendor", org.orgId, vendorId], v);
      qc.invalidateQueries({ queryKey: ["vendors", org.orgId] });
    },
  });

  if (vendor.isLoading) return <LoadingBlock />;
  if (vendor.error) return <ErrorState error={vendor.error} onRetry={() => vendor.refetch()} />;
  const v = vendor.data!;
  const money = (c: number) => formatMoney(c, org.currency);

  return (
    <>
      <PageHeader
        title={<span className="flex items-center gap-3">{v.name} <StatusBadge status={v.status} /></span>}
        subtitle={<Link to=".." relative="path" className="text-teal-700 hover:underline">← All vendors</Link>}
        actions={has(org.role, "manageVendors") && (
          <>
            {v.status !== "active" && <Button loading={setStatus.isPending && setStatus.variables === "active"} onClick={() => setStatus.mutate("active")}>Activate</Button>}
            {v.status !== "suspended" && <Button variant="danger" loading={setStatus.isPending && setStatus.variables === "suspended"} onClick={() => setStatus.mutate("suspended")}>Suspend</Button>}
          </>
        )}
      />
      {setStatus.error && <div className="mb-4"><Alert>{errorMessage(setStatus.error)}</Alert></div>}
      <div className="grid gap-6 lg:grid-cols-3">
        <Card title="Details">
          <dl className="space-y-2 text-sm">
            {([["Category", v.category], ["Tax ID", v.taxId], ["Email", v.email], ["Phone", v.phone], ["Added", formatDate(v.createdAt)]] as const).map(([k, val]) => (
              <div key={k} className="flex justify-between gap-4"><dt className="text-slate-500">{k}</dt><dd className="text-right text-slate-900">{val || "—"}</dd></div>
            ))}
          </dl>
        </Card>
        {has(org.role, "vendorPerformance") && (
          <div className="lg:col-span-2">
            {perf.isLoading ? <LoadingBlock /> : perf.error ? <ErrorState error={perf.error} /> : perf.data && (
              <div className="grid grid-cols-2 gap-4 md:grid-cols-3">
                <Stat label="Total spend" value={money(perf.data.totalSpendCents)} hint={`${perf.data.purchaseOrders} purchase orders`} />
                <Stat label="On-time delivery" value={formatPercent(perf.data.onTimeRate)} hint={`${perf.data.onTime} of ${perf.data.received} received`} />
                <Stat label="Avg. quality" value={perf.data.averageQuality === null ? "—" : `${perf.data.averageQuality} / 5`} />
                <Stat label="Avg. lead time" value={perf.data.averageLeadTimeDays === null ? "—" : `${perf.data.averageLeadTimeDays} days`} />
                <Stat label="Open POs" value={perf.data.open} />
                <Stat label="Cancelled POs" value={perf.data.cancelled} />
              </div>
            )}
          </div>
        )}
      </div>
    </>
  );
}
