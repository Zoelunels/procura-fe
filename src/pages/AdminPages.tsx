import { zodResolver } from "@hookform/resolvers/zod";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState } from "react";
import { useForm } from "react-hook-form";
import { z } from "zod";
import { Alert, Button, Card, DataTable, EmptyState, ErrorState, Field, Input, LoadingBlock, Modal, PageHeader, Pagination, Select, errorMessage } from "../components/ui";
import { ApiError, api } from "../lib/api";
import { useAuth } from "../lib/auth";
import { centsToInput, formatDate, formatMoney, parseMoneyToCents } from "../lib/format";
import { useOrg } from "../lib/org";
import { has, ROLE_LABELS } from "../lib/permissions";
import type { ApprovalRule, ApproverRole, Member, Role } from "../lib/types";

const ROLES = Object.keys(ROLE_LABELS) as Role[];

const memberSchema = z.object({
  email: z.string().trim().email("Enter a valid email"),
  fullName: z.string().trim().min(1, "Required").max(120),
  role: z.enum(["admin", "finance", "approver", "requester", "auditor"]),
  password: z.union([z.literal(""), z.string().min(10, "At least 10 characters").refine((p) => /[A-Za-z]/.test(p) && /\d/.test(p), "Use letters and digits")]),
});
type MemberValues = z.infer<typeof memberSchema>;

export function MembersPage() {
  const org = useOrg();
  const { session, refreshMemberships } = useAuth();
  const qc = useQueryClient();
  const [offset, setOffset] = useState(0);
  const [adding, setAdding] = useState(false);
  const [error, setError] = useState<unknown>(null);
  const canManage = has(org.role, "members") && org.role === "admin";
  const list = useQuery({ queryKey: ["members", org.orgId, offset], queryFn: () => api.members.list(org.orgId, { limit: 25, offset }) });
  const invalidate = () => qc.invalidateQueries({ queryKey: ["members", org.orgId] });

  const form = useForm<MemberValues>({ resolver: zodResolver(memberSchema), defaultValues: { role: "requester", password: "" } });
  const add = useMutation({
    mutationFn: (v: MemberValues) => api.members.add(org.orgId, { ...v, password: v.password || undefined }),
    onSuccess: () => { invalidate(); setAdding(false); form.reset({ role: "requester", password: "" }); },
  });
  const setRole = useMutation({
    mutationFn: ({ userId, role }: { userId: string; role: Role }) => api.members.setRole(org.orgId, userId, role),
    onSuccess: async (_d, v) => { setError(null); invalidate(); if (v.userId === session?.user.id) await refreshMemberships(); },
    onError: (e) => { setError(e); invalidate(); },
  });
  const remove = useMutation({
    mutationFn: (userId: string) => api.members.remove(org.orgId, userId),
    onSuccess: () => { setError(null); invalidate(); },
    onError: setError,
  });
  const { errors } = form.formState;

  return (
    <>
      <PageHeader title="Members" subtitle="People in this organization and their roles" actions={canManage && <Button onClick={() => setAdding(true)}>Add member</Button>} />
      {error ? <div className="mb-4"><Alert>{errorMessage(error)}</Alert></div> : null}
      <Card>
        {list.isLoading ? <LoadingBlock /> : list.error ? <ErrorState error={list.error} onRetry={() => list.refetch()} /> : list.data!.data.length === 0 ? <EmptyState title="No members" /> : (
          <>
            <DataTable<Member>
              caption="Members"
              rows={list.data!.data}
              rowKey={(m) => m.userId}
              columns={[
                { header: "Name", cell: (m) => <span className="font-medium text-slate-900">{m.fullName}{m.userId === session?.user.id && <span className="ml-1 text-xs text-slate-500">(you)</span>}</span> },
                { header: "Email", cell: (m) => m.email },
                {
                  header: "Role",
                  cell: (m) => canManage ? (
                    <Select aria-label={`Role for ${m.fullName}`} value={m.role} className="w-36 py-1" onChange={(e) => setRole.mutate({ userId: m.userId, role: e.target.value as Role })}>
                      {ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}
                    </Select>
                  ) : ROLE_LABELS[m.role],
                },
                { header: "Joined", cell: (m) => formatDate(m.joinedAt) },
                ...(canManage ? [{ header: "", cell: (m: Member) => <Button variant="ghost" onClick={() => { if (confirm(`Remove ${m.fullName} from ${org.orgName}?`)) remove.mutate(m.userId); }}>Remove</Button> }] : []),
              ]}
            />
            <Pagination {...list.data!.page} onChange={setOffset} />
          </>
        )}
      </Card>

      <Modal open={adding} title="Add member" onClose={() => setAdding(false)}>
        <form noValidate onSubmit={form.handleSubmit((v) => add.mutate(v))} className="space-y-3">
          {add.error && <Alert>{add.error instanceof ApiError && add.error.code === "CONFLICT" ? "This person is already a member." : errorMessage(add.error)}</Alert>}
          <Field label="Email" htmlFor="m-email" error={errors.email?.message}><Input id="m-email" type="email" {...form.register("email")} /></Field>
          <Field label="Full name" htmlFor="m-name" error={errors.fullName?.message}><Input id="m-name" {...form.register("fullName")} /></Field>
          <Field label="Role" htmlFor="m-role"><Select id="m-role" {...form.register("role")}>{ROLES.map((r) => <option key={r} value={r}>{ROLE_LABELS[r]}</option>)}</Select></Field>
          <Field label="Initial password" htmlFor="m-pass" error={errors.password?.message} hint="Only needed if the person has no Procura account yet. Share it with them securely.">
            <Input id="m-pass" type="password" autoComplete="new-password" {...form.register("password")} />
          </Field>
          <div className="flex justify-end gap-2 pt-2">
            <Button type="button" variant="secondary" onClick={() => setAdding(false)}>Cancel</Button>
            <Button type="submit" loading={add.isPending}>Add member</Button>
          </div>
        </form>
      </Modal>
    </>
  );
}

interface RuleRow { level: number; amount: string; approverRole: ApproverRole }

export function ApprovalRulesPage() {
  const org = useOrg();
  const rules = useQuery({ queryKey: ["rules", org.orgId], queryFn: () => api.rules.list(org.orgId) });
  if (rules.isLoading) return <LoadingBlock />;
  if (rules.error) return <ErrorState error={rules.error} onRetry={() => rules.refetch()} />;
  // Keyed by the saved rules so the editor re-initializes after a save.
  return <RulesEditor key={JSON.stringify(rules.data!.data)} saved={rules.data!.data} />;
}

function RulesEditor({ saved }: { saved: ApprovalRule[] }) {
  const org = useOrg();
  const qc = useQueryClient();
  const canEdit = has(org.role, "manageRules");
  const [rows, setRows] = useState<RuleRow[]>(() => saved.map((r) => ({ level: r.level, amount: centsToInput(r.minAmountCents), approverRole: r.approverRole })));
  const [localError, setLocalError] = useState<string | null>(null);
  const [justSaved, setJustSaved] = useState(false);

  const save = useMutation({
    mutationFn: (payload: ApprovalRule[]) => api.rules.replace(org.orgId, payload),
    onSuccess: (res) => { setJustSaved(true); qc.setQueryData(["rules", org.orgId], res); },
  });

  const submit = () => {
    setLocalError(null);
    const payload: ApprovalRule[] = [];
    for (const [i, r] of rows.entries()) {
      const cents = parseMoneyToCents(r.amount);
      if (cents === null) return setLocalError(`Row ${i + 1}: enter a valid amount`);
      payload.push({ level: i + 1, minAmountCents: cents, approverRole: r.approverRole });
    }
    save.mutate(payload);
  };

  return (
    <>
      <PageHeader title="Approval rules" subtitle="When a requisition is submitted, every rule whose threshold it meets becomes an approval step, in order" />
      <Card>
        {(localError || save.error) && <div className="mb-3"><Alert>{localError ?? errorMessage(save.error)}</Alert></div>}
        {(save.isSuccess || justSaved) && <div className="mb-3"><Alert kind="success">Rules saved. They apply to requisitions submitted from now on.</Alert></div>}
        {rows.length === 0 && <EmptyState title="No rules" description="Without rules, every submitted requisition is approved automatically." />}
        <ol className="space-y-3">
          {rows.map((r, i) => (
            <li key={i} className="flex flex-wrap items-end gap-3">
              <span className="pb-2 text-sm font-medium text-slate-500">Step {i + 1}</span>
              <Field label="From amount" htmlFor={`rule-amt-${i}`}>
                <Input id={`rule-amt-${i}`} disabled={!canEdit} className="w-40" inputMode="decimal" value={r.amount} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, amount: e.target.value } : x)))} />
              </Field>
              <Field label="Approver role" htmlFor={`rule-role-${i}`}>
                <Select id={`rule-role-${i}`} disabled={!canEdit} className="w-40" value={r.approverRole} onChange={(e) => setRows(rows.map((x, j) => (j === i ? { ...x, approverRole: e.target.value as ApproverRole } : x)))}>
                  <option value="approver">Approver</option>
                  <option value="finance">Finance</option>
                  <option value="admin">Admin</option>
                </Select>
              </Field>
              {canEdit && <Button variant="ghost" onClick={() => setRows(rows.filter((_, j) => j !== i))}>Remove</Button>}
              <span className="pb-2 text-xs text-slate-500">applies from {formatMoney(parseMoneyToCents(r.amount) ?? 0, org.currency)}</span>
            </li>
          ))}
        </ol>
        {canEdit && (
          <div className="mt-4 flex flex-wrap gap-2 border-t border-slate-200 pt-4">
            <Button variant="secondary" disabled={rows.length >= 10} onClick={() => setRows([...rows, { level: rows.length + 1, amount: rows.at(-1)?.amount ?? "0.00", approverRole: "approver" }])}>Add step</Button>
            <Button loading={save.isPending} onClick={submit}>Save rules</Button>
          </div>
        )}
        {!canEdit && <p className="mt-4 text-sm text-slate-500">Only admins can change approval rules.</p>}
      </Card>
    </>
  );
}
