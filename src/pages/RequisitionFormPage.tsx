import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useFieldArray, useForm, useWatch } from "react-hook-form";
import { Link, useNavigate, useParams } from "react-router";
import { Alert, Button, Card, ErrorState, Field, Input, LoadingBlock, PageHeader, Select, Textarea, errorMessage } from "../components/ui";
import { ApiError, api } from "../lib/api";
import { centsToInput, formatMoney } from "../lib/format";
import { liveTotal, requisitionSchema, type RequisitionFormValues, submitFailureMessage, toInput } from "../lib/requisition-form";
import { useOrg } from "../lib/org";
import type { Requisition } from "../lib/types";

export function RequisitionFormPage() {
  const org = useOrg();
  const { requisitionId } = useParams();
  const editing = !!requisitionId;
  const existing = useQuery({
    queryKey: ["requisition", org.orgId, requisitionId],
    queryFn: () => api.requisitions.get(org.orgId, requisitionId!),
    enabled: editing,
  });
  if (editing && existing.isLoading) return <LoadingBlock />;
  if (editing && existing.error) return <ErrorState error={existing.error} />;
  if (editing && existing.data && !existing.data.actions.canEdit)
    return <Alert>This requisition can no longer be edited (status: {existing.data.status}).</Alert>;
  return <RequisitionForm initial={existing.data} />;
}

function RequisitionForm({ initial }: { initial?: Requisition }) {
  const org = useOrg();
  const navigate = useNavigate();
  const qc = useQueryClient();
  const budgets = useQuery({ queryKey: ["budgets", org.orgId, "all"], queryFn: () => api.budgets.list(org.orgId, { limit: 100 }) });
  const vendors = useQuery({ queryKey: ["vendors", org.orgId, "active"], queryFn: () => api.vendors.list(org.orgId, { status: "active", limit: 100 }) });

  const form = useForm<RequisitionFormValues>({
    resolver: zodResolver(requisitionSchema),
    defaultValues: initial
      ? {
          title: initial.title, justification: initial.justification, budgetId: initial.budgetId, vendorId: initial.vendorId ?? "",
          neededBy: initial.neededBy ?? "",
          items: initial.items.map((i) => ({ description: i.description, quantity: i.quantity, unitPrice: centsToInput(i.unitPriceCents) })),
        }
      : { title: "", justification: "", budgetId: "", vendorId: "", neededBy: "", items: [{ description: "", quantity: 1, unitPrice: "" }] },
  });
  const items = useFieldArray({ control: form.control, name: "items" });
  const watchedItems = useWatch({ control: form.control, name: "items" });
  const budgetId = useWatch({ control: form.control, name: "budgetId" });
  const total = liveTotal(watchedItems);
  const selectedBudget = budgets.data?.data.find((b) => b.id === budgetId);

  const save = useMutation({
    mutationFn: async ({ values, submit }: { values: RequisitionFormValues; submit: boolean }) => {
      const body = toInput(values);
      const saved = initial ? await api.requisitions.update(org.orgId, initial.id, body) : await api.requisitions.create(org.orgId, body);
      if (!submit) return saved;
      try {
        return await api.requisitions.submit(org.orgId, saved.id);
      } catch (e) {
        // The draft was saved; surface the submit error on the detail page instead of losing it.
        throw Object.assign(e as Error, { savedId: saved.id });
      }
    },
    onSuccess: (r) => {
      qc.invalidateQueries({ queryKey: ["requisitions", org.orgId] });
      qc.invalidateQueries({ queryKey: ["budgets", org.orgId] });
      qc.setQueryData(["requisition", org.orgId, r.id], r);
      navigate(`/orgs/${org.orgId}/requisitions/${r.id}`);
    },
    onError: (err) => {
      if (err instanceof ApiError) {
        for (const [p, m] of Object.entries(err.fieldErrors())) {
          const path = p.replace(/^items\.(\d+)\.unitPriceCents$/, "items.$1.unitPrice");
          form.setError(path as never, { message: m });
        }
      }
      // The draft was saved but submission failed: show the reason on the draft's detail page,
      // where the user can fix the budget or resubmit.
      const savedId = (err as { savedId?: string }).savedId;
      if (savedId) {
        qc.invalidateQueries({ queryKey: ["requisitions", org.orgId] });
        navigate(`/orgs/${org.orgId}/requisitions/${savedId}`, { replace: !initial, state: { notice: submitFailureMessage(err, org.currency) } });
      }
    },
  });

  const { errors } = form.formState;
  const submitWith = (submit: boolean) => form.handleSubmit((values) => save.mutate({ values, submit }));

  if (budgets.isLoading || vendors.isLoading) return <LoadingBlock />;
  if (budgets.error) return <ErrorState error={budgets.error} onRetry={() => budgets.refetch()} />;

  return (
    <>
      <PageHeader
        title={initial ? `Edit ${initial.number}` : "New requisition"}
        subtitle={<Link to={initial ? `/orgs/${org.orgId}/requisitions/${initial.id}` : `/orgs/${org.orgId}/requisitions`} className="text-teal-700 hover:underline">← Back</Link>}
      />
      <form noValidate onSubmit={submitWith(false)} className="space-y-6">
        {save.error && <Alert>{errorMessage(save.error)}</Alert>}
        <Card title="Request">
          <div className="grid gap-4 md:grid-cols-2">
            <div className="md:col-span-2">
              <Field label="Title" htmlFor="r-title" error={errors.title?.message}><Input id="r-title" {...form.register("title")} /></Field>
            </div>
            <Field label="Budget" htmlFor="r-budget" error={errors.budgetId?.message} hint={selectedBudget ? `${formatMoney(selectedBudget.availableCents, org.currency)} available` : undefined}>
              <Select id="r-budget" {...form.register("budgetId")}>
                <option value="">Choose a budget…</option>
                {budgets.data!.data.map((b) => <option key={b.id} value={b.id}>{b.code} · {b.name} (FY{b.fiscalYear})</option>)}
              </Select>
            </Field>
            <Field label="Preferred vendor" htmlFor="r-vendor" hint="Optional; required later to issue a purchase order">
              <Select id="r-vendor" {...form.register("vendorId")}>
                <option value="">No preference</option>
                {vendors.data?.data.map((v) => <option key={v.id} value={v.id}>{v.name}</option>)}
              </Select>
            </Field>
            <Field label="Needed by" htmlFor="r-needed"><Input id="r-needed" type="date" {...form.register("neededBy")} /></Field>
            <div className="md:col-span-2">
              <Field label="Justification" htmlFor="r-just" error={errors.justification?.message}><Textarea id="r-just" rows={3} {...form.register("justification")} /></Field>
            </div>
          </div>
        </Card>

        <Card title="Line items" actions={<Button type="button" variant="secondary" disabled={items.fields.length >= 50} onClick={() => items.append({ description: "", quantity: 1, unitPrice: "" })}>Add item</Button>}>
          {errors.items?.root?.message && <p role="alert" className="mb-2 text-sm text-rose-700">{errors.items.root.message}</p>}
          <div className="space-y-3">
            {items.fields.map((f, i) => {
              const e = errors.items?.[i];
              const line = liveTotal(watchedItems?.[i] ? [watchedItems[i]!] : []);
              return (
                <fieldset key={f.id} className="grid grid-cols-12 items-start gap-2">
                  <legend className="sr-only">Item {i + 1}</legend>
                  <div className="col-span-12 sm:col-span-6">
                    <Input aria-label={`Item ${i + 1} description`} placeholder="Description" aria-invalid={!!e?.description} {...form.register(`items.${i}.description`)} />
                    {e?.description && <p className="mt-1 text-xs text-rose-700">{e.description.message}</p>}
                  </div>
                  <div className="col-span-3 sm:col-span-2">
                    <Input aria-label={`Item ${i + 1} quantity`} type="number" min={1} aria-invalid={!!e?.quantity} {...form.register(`items.${i}.quantity`)} />
                    {e?.quantity && <p className="mt-1 text-xs text-rose-700">{e.quantity.message}</p>}
                  </div>
                  <div className="col-span-5 sm:col-span-2">
                    <Input aria-label={`Item ${i + 1} unit price`} placeholder="0.00" inputMode="decimal" aria-invalid={!!e?.unitPrice} {...form.register(`items.${i}.unitPrice`)} />
                    {e?.unitPrice && <p className="mt-1 text-xs text-rose-700">{e.unitPrice.message}</p>}
                  </div>
                  <div className="col-span-3 flex items-center justify-end gap-1 sm:col-span-2">
                    <span className="py-2 text-sm text-slate-700">{formatMoney(line, org.currency)}</span>
                    <button type="button" aria-label={`Remove item ${i + 1}`} disabled={items.fields.length === 1} onClick={() => items.remove(i)} className="rounded p-1 text-slate-400 hover:bg-slate-100 hover:text-rose-700 disabled:opacity-30">✕</button>
                  </div>
                </fieldset>
              );
            })}
          </div>
          <p className="mt-4 border-t border-slate-200 pt-3 text-right text-sm">
            Total <strong data-testid="requisition-total" className="ml-2 text-base text-slate-900">{formatMoney(total, org.currency)}</strong>
          </p>
        </Card>

        <div className="flex flex-wrap justify-end gap-2">
          <Button type="submit" variant="secondary" loading={save.isPending && !save.variables?.submit}>Save draft</Button>
          <Button type="button" loading={save.isPending && !!save.variables?.submit} onClick={submitWith(true)}>Save and submit</Button>
        </div>
      </form>
    </>
  );
}
