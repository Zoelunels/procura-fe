/** Formats integer minor units as currency without ever going through float arithmetic for the value. */
export function formatMoney(cents: number, currency = "USD"): string {
  const negative = cents < 0;
  const abs = Math.abs(cents);
  const units = Math.trunc(abs / 100);
  const minor = abs % 100;
  const grouped = units.toString().replace(/\B(?=(\d{3})+(?!\d))/g, ",");
  return `${negative ? "-" : ""}${currency} ${grouped}.${minor.toString().padStart(2, "0")}`;
}

/**
 * Parses a user-typed decimal amount ("1,234.5", "12", "0.07") into integer cents using
 * string arithmetic, so "0.1 + 0.2"-style float errors cannot occur. Returns null if invalid.
 */
export function parseMoneyToCents(input: string): number | null {
  const s = input.trim().replace(/,/g, "");
  const m = /^(\d{1,13})(?:\.(\d{0,2}))?$/.exec(s);
  if (!m) return null;
  const units = Number(m[1]);
  const minor = Number((m[2] ?? "").padEnd(2, "0"));
  return units * 100 + minor;
}

export function centsToInput(cents: number): string {
  return `${Math.trunc(cents / 100)}.${(cents % 100).toString().padStart(2, "0")}`;
}

export function formatDate(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleDateString(undefined, { year: "numeric", month: "short", day: "numeric" });
}

export function formatDateTime(iso: string | null | undefined): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleString(undefined, { year: "numeric", month: "short", day: "numeric", hour: "2-digit", minute: "2-digit" });
}

export function formatPercent(ratio: number | null | undefined, digits = 0): string {
  if (ratio === null || ratio === undefined) return "—";
  return `${(ratio * 100).toFixed(digits)}%`;
}

export function todayPlus(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}
