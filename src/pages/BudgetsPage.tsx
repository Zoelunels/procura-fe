import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Alert, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Pagination, ProgressBar, Select, errorMessage } from "../components/ui";
import { ApiError, api } from "../lib/api";
import { centsToInput, formatMoney, parseMoneyToCents } from "../lib/format";
import { useOrg } from "../lib/org";
import { has } from "../lib/permissions";
import type { Budget } from "../lib/types";

const currentYear = new Date().getFullYear();
const money = z.string().refine((s) => parseMoneyToCents(s) !== null, "Enter an amount like 1200 or 1200.50");
const createSchema = z.object({
  code: z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{1,31}$/, "2–32 letters, digits, - or _"),
  name: z.string().trim().min(2, "At least 2 characters").max(120),
  department: z.string().trim().min(2, "At least 2 characters").max(80),
  fiscalYear: z.coerce.number().int().min(2000).max(2100),
  amount: money,
});
type CreateValues = z.input<typeof createSchema>;

export function BudgetsPage() {
  const org = useOrg();
  const qc = useQueryClient();

  const [year, setYear] = useState<string>("");
  const [offset, setOffset] = useState(0);
  const [creating, setCreating] = useState(false);
  const [editing, setEditing] = useState<Budget | null>(null);
  const canManage = has(org.role, "manageBudgets");
  const query = { fiscalYear: year || undefined, limit: 20, offset };
  const list = useQuery({ queryKey: ["budgets", org.orgId, query], queryFn: () => api.budgets.list(org.orgId, query) });
  const fmt = (c: number) => formatMoney(c, org.currency);

  const form = useForm<CreateValues>({ resolver: zodResolver(createSchema), defaultValues: { fiscalYear: currentYear } });
  const create = useMutation({
    mutationFn: (v: CreateValues) => {
      const p = createSchema.parse(v);
      return api.budgets.create(org.orgId, { code: p.code, name: p.name, department: p.department, fiscalYear: p.fiscalYear, amountCents: parseMoneyToCents(p.amount)! });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["budgets", org.orgId] });
      qc.invalidateQueries({ queryKey: ["reports", org.orgId] });
      setCreating(false);
      form.reset({ fiscalYear: currentYear });
    },
  });

  const [editAmount, setEditAmount] = useState("");
  const update = useMutation({
    mutationFn: () => {
      const cents = parseMoneyToCents(editAmount);
      if (cents === null) throw new Error("Enter a valid amount");
      return api.budgets.update(org.orgId, editing!.id, { amountCents: cents });
    },
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["budgets", org.orgId] });
      qc.invalidateQueries({ queryKey: ["reports", org.orgId] });
      setEditing(null);
    },
  });
  const { errors } = form.formState;

  return (
    <>
      <PageHeader title="Budgets" subtitle="Requisitions reserve funds on submission; purchase orders commit them" actions={canManage && <Button onClick={() => setCreating(true)}>New budget</Button>} />
      <Card>
        <div className="mb-4">
          <Select aria-label="Fiscal year" className="max-w-40" value={year} onChange={(e) => { setYear(e.target.value); setOffset(0); }}>
            <option value="">All years</option>
            {[currentYear + 1, currentYear, currentYear - 1, currentYear - 2].map((y) => <option key={y} value={y}>FY{y}</option>)}
          </Select>
        </div>
        {list.isLoading ? <LoadingBlock /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : list.data!.data.length === 0 ? (
          <EmptyState title="No budgets" description={canManage ? "Create a budget for a department and fiscal year." : "Finance has not created budgets yet."} />
        ) : (
          <>
            <DataTable<Budget>
              caption="Budgets"
              rows={list.data!.data}
              rowKey={(b) => b.id}
              columns={[
                { header: "Code", cell: (b) => <span className="font-medium text-slate-900">{b.code}</span> },
                { header: "Name", cell: (b) => <span>{b.name} <span className="text-slate-500">· {b.department}</span></span> },
                { header: "Year", cell: (b) => `FY${b.fiscalYear}` },
                { header: "Amount", cell: (b) => fmt(b.amountCents), className: "text-right" },
                { header: "Reserved", cell: (b) => fmt(b.reservedCents), className: "text-right" },
                { header: "Committed", cell: (b) => fmt(b.committedCents), className: "text-right" },
                { header: "Available", cell: (b) => <span className="font-medium">{fmt(b.availableCents)}</span>, className: "text-right" },
                { header: "Used", cell: (b) => <div className="w-24"><ProgressBar value={b.amountCents ? (b.reservedCents + b.committedCents) / b.amountCents : 0} label={`${b.code} used`} /></div> },
                ...(canManage ? [{ header: "", cell: (b: Budget) => <Button variant="ghost" onClick={() => { setEditing(b); setEditAmount(centsToInput(b.amountCents)); update.reset(); }}>Adjust</Button> }] : []),
              ]}
            />
            <Pagination {...list.data!.page} onChange={setOffset} />
          </>
        )}
      </Card>

      <Modal open={creating} title="New budget" onClose={() => setCreating(false)}>
        <form noValidate onSubmit={form.handleSubmit((v) => create.mutate(v))} className="space-y-3">
          {create.error && <Alert>{create.error instanceof ApiError && create.error.code === "CONFLICT" ? "A budget with this code already exists for that year." : errorMessage(create.error)}</Alert>}
          <div className="grid grid-cols-2 gap-3">
            <Field label="Code" htmlFor="b-code" error={errors.code?.message}><Input id="b-code" placeholder="IT-OPS" {...form.register("code")} /></Field>
            <Field label="Fiscal year" htmlFor="b-year" error={errors.fiscalYear?.message}><Input id="b-year" type="number" {...form.register("fiscalYear")} /></Field>
          </div>
          <Field label="Name" htmlFor="b-name" error={errors.name?.message}><Input id="b-name" {...form.register("name")} /></Field>
          <Field label="Department" htmlFor="b-dept" error={errors.department?.message}><Input id="b-dept" {...form.register("department")} /></Field>
          <Field label={`Amount (${org.currency})`} htmlFor="b-amount" error={errors.amount?.message}><Input id="b-amount" inputMode="decimal" {...form.register("amount")} /></Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setCreating(false)}>Cancel</Button>
            <Button type="submit" loading={create.isPending}>Create budget</Button>
          </div>
        </form>
      </Modal>

      <Modal open={!!editing} title={`Adjust ${editing?.code ?? ""}`} onClose={() => setEditing(null)}>
        {editing && (
          <form noValidate onSubmit={(e) => { e.preventDefault(); update.mutate(); }} className="space-y-3">
            {update.error && <Alert>{errorMessage(update.error)}</Alert>}
            <p className="text-sm text-slate-600">Reserved + committed: <strong>{fmt(editing.reservedCents + editing.committedCents)}</strong>. The amount cannot go below this.</p>
            <Field label={`Amount (${org.currency})`} htmlFor="b-edit"><Input id="b-edit" inputMode="decimal" value={editAmount} onChange={(e) => setEditAmount(e.target.value)} /></Field>
            <div className="flex justify-end gap-2 pt-2">
              <Button type="button" variant="secondary" onClick={() => setEditing(null)}>Cancel</Button>
              <Button type="submit" loading={update.isPending}>Save</Button>
            </div>
          </form>
        )}
      </Modal>
    </>
  );
}
