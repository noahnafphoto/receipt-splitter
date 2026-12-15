import { describe, expect, it } from "vitest";
import { allocate, computeReceipt, settleUp, summarizeOwed, UNASSIGNED, receiptStatus } from "./calc";
import type { LineItem, Receipt } from "./types";

const ORDER = ["noah", "alex", "sam", "kim", "jo"];

let n = 0;
function item(lineTotal: number, assigned: Record<string, number> = {}, name = "item"): LineItem {
  return {
    id: `i${n++}`,
    originalName: name,
    quantity: 1,
    unitPrice: lineTotal,
    lineTotal,
    assignedTo: Object.entries(assigned).map(([memberId, shares]) => ({ memberId, shares })),
  };
}

function receipt(over: Partial<Receipt> & { items: LineItem[] }): Receipt {
  return {
    id: `r${n++}`,
    tripId: "t",
    payerId: "noah",
    merchantName: "Shop",
    date: "2026-12-20",
    currency: "JPY",
    taxMode: "inclusive",
    taxAmount: 0,
    serviceCharge: 0,
    tip: 0,
    discount: 0,
    receiptTotal: 0,
    splitMode: { tax: "even", serviceCharge: "even", tip: "even" },
    status: "unassigned",
    createdAt: 0,
    ...over,
  };
}

const totals = (r: Receipt) => {
  const b = computeReceipt(r, ORDER);
  return Object.fromEntries(Object.entries(b.shares).map(([k, v]) => [k, v.total]));
};
const sumShares = (r: Receipt) => Object.values(computeReceipt(r, ORDER).shares).reduce((s, v) => s + v.total, 0);

describe("allocate", () => {
  it("splits evenly with remainder to earliest parties", () => {
    expect(allocate(1000, [1, 1, 1])).toEqual([334, 333, 333]);
    expect(allocate(1001, [1, 1, 1])).toEqual([334, 334, 333]);
  });
  it("handles uneven weights", () => {
    expect(allocate(900, [2, 1])).toEqual([600, 300]);
    expect(allocate(1000, [2, 1])).toEqual([667, 333]);
  });
  it("handles zero and negative amounts", () => {
    expect(allocate(0, [1, 1])).toEqual([0, 0]);
    expect(allocate(-100, [1, 1, 1])).toEqual([-34, -33, -33]);
  });
  it("ignores zero weights", () => {
    expect(allocate(10, [0, 1, 0])).toEqual([0, 10, 0]);
  });
});

describe("computeReceipt", () => {
  it("single item, single member", () => {
    expect(totals(receipt({ items: [item(1200, { alex: 1 })] }))).toEqual({ alex: 1200 });
  });

  it("shared item split 3 ways with remainder", () => {
    const r = receipt({ items: [item(1000, { noah: 1, alex: 1, sam: 1 })] });
    expect(totals(r)).toEqual({ noah: 334, alex: 333, sam: 333 });
  });

  it("uneven shares 2:1", () => {
    const r = receipt({ items: [item(1500, { alex: 2, sam: 1 })] });
    expect(totals(r)).toEqual({ alex: 1000, sam: 500 });
  });

  it("tax-exclusive, even split adds tax equally to everyone with items", () => {
    const r = receipt({
      taxMode: "exclusive",
      taxAmount: 300,
      items: [item(2000, { alex: 1 }), item(1000, { sam: 1 }), item(0, { kim: 1 })],
    });
    expect(totals(r)).toEqual({ alex: 2100, sam: 1100, kim: 100 });
  });

  it("tax-exclusive, proportional split follows item subtotals", () => {
    const r = receipt({
      taxMode: "exclusive",
      taxAmount: 300,
      splitMode: { tax: "proportional", serviceCharge: "even", tip: "even" },
      items: [item(2000, { alex: 1 }), item(1000, { sam: 1 })],
    });
    expect(totals(r)).toEqual({ alex: 2200, sam: 1100 });
  });

  it("tax-inclusive does not add tax again", () => {
    const r = receipt({ taxMode: "inclusive", taxAmount: 272, items: [item(2990, { alex: 1 })] });
    expect(totals(r)).toEqual({ alex: 2990 });
    expect(computeReceipt(r, ORDER).computedTotal).toBe(2990);
  });

  it("service charge, tip and discount together sum exactly", () => {
    const r = receipt({
      currency: "USD",
      taxMode: "exclusive",
      taxAmount: 433,
      serviceCharge: 500,
      tip: 1001,
      discount: 250,
      splitMode: { tax: "proportional", serviceCharge: "even", tip: "proportional" },
      items: [item(1999, { alex: 1 }), item(2499, { sam: 1 }), item(899, { alex: 1, sam: 1, kim: 1 })],
    });
    const b = computeReceipt(r, ORDER);
    expect(b.computedTotal).toBe(1999 + 2499 + 899 + 433 + 500 + 1001 - 250);
    expect(sumShares(r)).toBe(b.computedTotal);
    expect(b.shares.alex.items).toBe(1999 + 300);
    expect(b.shares.sam.items).toBe(2499 + 300);
    expect(b.shares.kim.items).toBe(299);
  });

  it("USD cents rounding", () => {
    const r = receipt({ currency: "USD", items: [item(1000, { alex: 1, sam: 1, kim: 1 })] });
    expect(totals(r)).toEqual({ alex: 334, sam: 333, kim: 333 });
  });

  it("keeps unassigned money in its own bucket, including its share of tax", () => {
    const r = receipt({
      taxMode: "exclusive",
      taxAmount: 100,
      splitMode: { tax: "proportional", serviceCharge: "even", tip: "even" },
      items: [item(500, { alex: 1 }), item(500)],
    });
    expect(totals(r)).toEqual({ alex: 550, [UNASSIGNED]: 550 });
    expect(receiptStatus(r)).toBe("unassigned");
  });

  it("property: member totals always add up to the receipt total", () => {
    let seed = 42;
    const rand = () => ((seed = (seed * 1103515245 + 12345) % 2147483648) / 2147483648);
    for (let t = 0; t < 500; t++) {
      const items: LineItem[] = [];
      const count = 1 + Math.floor(rand() * 8);
      for (let k = 0; k < count; k++) {
        const assigned: Record<string, number> = {};
        for (const m of ORDER) if (rand() < 0.4) assigned[m] = 1 + Math.floor(rand() * 3);
        items.push(item(Math.floor(rand() * 5000), assigned));
      }
      const mode = () => (rand() < 0.5 ? "even" : "proportional") as "even" | "proportional";
      const r = receipt({
        taxMode: (["inclusive", "exclusive", "none"] as const)[Math.floor(rand() * 3)],
        taxAmount: Math.floor(rand() * 800),
        serviceCharge: Math.floor(rand() * 500),
        tip: Math.floor(rand() * 500),
        discount: Math.floor(rand() * 300),
        splitMode: { tax: mode(), serviceCharge: mode(), tip: mode() },
        items,
      });
      expect(sumShares(r)).toBe(computeReceipt(r, ORDER).computedTotal);
    }
  });
});

describe("summarizeOwed and settleUp", () => {
  it("does not count the payer's own items as owed", () => {
    const r = receipt({ payerId: "noah", items: [item(1000, { noah: 1 }), item(800, { alex: 1 })] });
    const s = summarizeOwed([r], ["noah"], ORDER);
    expect(s.noah.totals).toEqual({ JPY: 800 });
    expect(s.noah.byDebtor).toEqual({ alex: { JPY: 800 } });
  });

  it("skips draft receipts and tracks unassigned money", () => {
    const draft = receipt({ status: "draft", items: [item(999, { alex: 1 })] });
    const partial = receipt({ items: [item(500, { alex: 1 }), item(300)] });
    const s = summarizeOwed([draft, partial], ["noah"], ORDER);
    expect(s.noah.totals).toEqual({ JPY: 500 });
    expect(s.noah.unassigned).toEqual({ JPY: 300 });
  });

  it("two payers, nets debts in both directions", () => {
    const dinner = receipt({ payerId: "noah", items: [item(3000, { noah: 1, alex: 1, sam: 1 })] });
    const lunch = receipt({ payerId: "alex", items: [item(1500, { noah: 1, alex: 1, sam: 1 })] });
    const s = summarizeOwed([dinner, lunch], ["noah", "alex"], ORDER);
    expect(s.noah.byDebtor).toEqual({ alex: { JPY: 1000 }, sam: { JPY: 1000 } });
    expect(s.alex.byDebtor).toEqual({ noah: { JPY: 500 }, sam: { JPY: 500 } });
    const t = settleUp(s, ORDER);
    // Noah is owed 2000 and owes 500 → net +1500. Alex net 1000-1000 = 0. Sam owes 1500.
    expect(t).toEqual([{ from: "sam", to: "noah", amount: 1500, currency: "JPY" }]);
  });

  it("keeps currencies separate", () => {
    const a = receipt({ payerId: "noah", currency: "JPY", items: [item(1000, { alex: 1 })] });
    const b = receipt({ payerId: "noah", currency: "USD", items: [item(1250, { alex: 1 })] });
    const s = summarizeOwed([a, b], ["noah"], ORDER);
    expect(s.noah.totals).toEqual({ JPY: 1000, USD: 1250 });
    expect(settleUp(s, ORDER)).toHaveLength(2);
  });
});
