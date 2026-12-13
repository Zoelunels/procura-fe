import { z } from "zod";
import { ApiError } from "./api";
import { formatMoney, parseMoneyToCents } from "./format";
import type { RequisitionInput } from "./types";

export const requisitionSchema = z.object({
  title: z.string().trim().min(3, "At least 3 characters").max(200),
  justification: z.string().trim().max(4000),
  budgetId: z.string().min(1, "Choose a budget"),
  vendorId: z.string(),
  neededBy: z.string(),
  items: z
    .array(
      z.object({
        description: z.string().trim().min(1, "Required").max(300),
        quantity: z.coerce.number({ message: "Number" }).int("Whole number").min(1, "At least 1").max(1_000_000),
        unitPrice: z.string().refine((s) => parseMoneyToCents(s) !== null, "Invalid amount"),
      }),
    )
    .min(1, "Add at least one item")
    .max(50),
});
export type RequisitionFormValues = z.input<typeof requisitionSchema>;

export function toInput(v: RequisitionFormValues): RequisitionInput {
  const p = requisitionSchema.parse(v);
  return {
    title: p.title,
    justification: p.justification,
    budgetId: p.budgetId,
    vendorId: p.vendorId || null,
    neededBy: p.neededBy || null,
    items: p.items.map((i) => ({ description: i.description, quantity: i.quantity, unitPriceCents: parseMoneyToCents(i.unitPrice)! })),
  };
}

/** Sum of line totals in integer cents; invalid rows count as zero. */
export function liveTotal(items: RequisitionFormValues["items"] | undefined): number {
  return (items ?? []).reduce((sum, i) => {
    const q = Number(i.quantity);
    const p = parseMoneyToCents(String(i.unitPrice ?? ""));
    return Number.isInteger(q) && q > 0 && p !== null ? sum + q * p : sum;
  }, 0);
}

export function submitFailureMessage(err: unknown, currency: string): string {
  if (err instanceof ApiError && err.code === "BUDGET_EXCEEDED") {
    const d = err.details as { availableCents: number; requestedCents: number };
    return `Saved as draft, but not submitted: the budget cannot cover it (${formatMoney(d.availableCents, currency)} available, ${formatMoney(d.requestedCents, currency)} requested).`;
  }
  return `Saved as draft, but not submitted: ${(err instanceof Error ? err.message : "unexpected error")}`;
}

