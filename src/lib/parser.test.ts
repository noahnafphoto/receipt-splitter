import { describe, expect, it } from "vitest";
import { normalizeParsed } from "./parser";

describe("normalizeParsed", () => {
  it("converts JPY major units and fills defaults", () => {
    const p = normalizeParsed(
      {
        merchantName: "居酒屋 鳥貴族",
        date: "2026-12-20",
        currency: "jpy",
        taxMode: "inclusive",
        items: [
          { originalName: "生ビール", translatedName: "Draft beer", quantity: 3, unitPrice: 600, lineTotal: 1800 },
          { originalName: "お通し", translatedName: null, quantity: 5, unitPrice: 300 },
        ],
        taxAmount: 300,
        total: 3300,
      },
      "USD",
    );
    expect(p.currency).toBe("JPY");
    expect(p.items[0].lineTotal).toBe(1800);
    expect(p.items[1].lineTotal).toBe(1500);
    expect(p.items[1].translatedName).toBeUndefined();
    expect(p.serviceCharge).toBe(0);
    expect(p.total).toBe(3300);
  });

  it("converts USD to cents and drops bad dates", () => {
    const p = normalizeParsed({ currency: "USD", date: "Dec 20", items: [{ originalName: "Burger", quantity: 1, unitPrice: 12.5, lineTotal: 12.5 }], discount: -2 }, "JPY");
    expect(p.items[0].lineTotal).toBe(1250);
    expect(p.date).toBeNull();
    expect(p.discount).toBe(200);
  });
});

describe("extractReceipt", () => {
  it("uses the tool call when there is one, skipping thinking blocks", async () => {
    const { extractReceipt } = await import("./parser");
    const r = extractReceipt([
      { type: "thinking" },
      { type: "text", text: "Here it is." },
      { type: "tool_use", name: "record_receipt", input: { merchantName: "Starbucks", items: [] } },
    ]);
    expect(r?.merchantName).toBe("Starbucks");
  });

  it("falls back to JSON in the text", async () => {
    const { extractReceipt } = await import("./parser");
    const r = extractReceipt([{ type: "text", text: 'Sure:\n```json\n{"merchantName":"Cafe","items":[{"originalName":"Latte","lineTotal":5}]}\n```' }]);
    expect(r?.items?.[0].originalName).toBe("Latte");
  });

  it("returns null when there is nothing usable", async () => {
    const { extractReceipt } = await import("./parser");
    expect(extractReceipt([{ type: "text", text: "I can't read this photo." }])).toBeNull();
  });
});
