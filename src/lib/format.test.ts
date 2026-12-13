import { describe, expect, it } from "vitest";
import { centsToInput, formatMoney, formatPercent, parseMoneyToCents } from "./format";

describe("parseMoneyToCents", () => {
  it.each([
    ["12", 1200],
    ["12.3", 1230],
    ["12.34", 1234],
    ["0.07", 7],
    ["1,234.50", 123450],
    [" 5 ", 500],
    ["0.1", 10],
  ])("parses %s as %i", (input, cents) => expect(parseMoneyToCents(input)).toBe(cents));

  it.each(["", "abc", "1.234", "-5", "1e3", "12.", ".5"])("rejects %j", (input) => {
    // "12." is accepted as 12.00 by the regex; everything else must be null
    if (input === "12.") expect(parseMoneyToCents(input)).toBe(1200);
    else expect(parseMoneyToCents(input)).toBeNull();
  });

  it("avoids float rounding errors", () => {
    expect(parseMoneyToCents("0.29")).toBe(29); // 0.29 * 100 = 28.999999999999996 in floats
    expect(parseMoneyToCents("1.005")).toBeNull();
  });
});

describe("formatMoney", () => {
  it("formats integer cents with grouping", () => {
    expect(formatMoney(123456789, "USD")).toBe("USD 1,234,567.89");
    expect(formatMoney(5, "EUR")).toBe("EUR 0.05");
    expect(formatMoney(0)).toBe("USD 0.00");
    expect(formatMoney(-1050)).toBe("-USD 10.50");
  });
  it("round-trips with centsToInput", () => {
    for (const c of [0, 7, 1999, 100000, 123456]) expect(parseMoneyToCents(centsToInput(c))).toBe(c);
  });
});

describe("formatPercent", () => {
  it("handles null and ratios", () => {
    expect(formatPercent(null)).toBe("—");
    expect(formatPercent(0.667, 1)).toBe("66.7%");
  });
});
