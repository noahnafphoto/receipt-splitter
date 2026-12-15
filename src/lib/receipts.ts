import { db, getSettings, uid, updateSettings } from "./db";
import { parseReceiptImage, type ParsedReceipt } from "./parser";
import type { Receipt, Settings } from "./types";

export function today() {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`;
}

export function newReceipt(tripId: string, payerId: string, currency: string, settings: Settings): Receipt {
  const mode = settings.defaultTaxSplit;
  return {
    id: uid(),
    tripId,
    payerId,
    merchantName: "",
    date: today(),
    currency,
    taxMode: currency === "JPY" ? "inclusive" : "exclusive",
    taxAmount: 0,
    serviceCharge: 0,
    tip: 0,
    discount: 0,
    receiptTotal: 0,
    splitMode: { tax: mode, serviceCharge: mode, tip: mode },
    items: [],
    status: "draft",
    createdAt: Date.now(),
  };
}

export function applyParsed(r: Receipt, p: ParsedReceipt): Receipt {
  return {
    ...r,
    merchantName: p.merchantName || r.merchantName,
    date: p.date ?? r.date,
    currency: p.currency,
    taxMode: p.taxMode,
    taxAmount: p.taxAmount,
    serviceCharge: p.serviceCharge,
    tip: p.tip,
    discount: p.discount,
    receiptTotal: p.total,
    items: p.items,
  };
}

/** Parse a stored draft's photo and save the result. Throws with a readable message on failure. */
export async function parseDraft(receiptId: string) {
  const r = await db.receipts.get(receiptId);
  if (!r?.imageBlob) throw new Error("This receipt has no photo to read.");
  const settings = await getSettings();
  if (!settings.anthropicApiKey) throw new Error("Add your Anthropic API key in Settings to scan receipts.");
  if (!navigator.onLine) throw new Error("You're offline. The photo is saved, so tap Read receipt again once you're back online.");
  const { parsed, usage } = await parseReceiptImage(r.imageBlob, settings.anthropicApiKey, r.currency);
  const updated = applyParsed(r, parsed);
  await db.receipts.put(updated);
  const u = settings.usage ?? { scans: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };
  await updateSettings({
    lastCurrency: updated.currency,
    usage: {
      scans: u.scans + 1,
      inputTokens: u.inputTokens + usage.inputTokens,
      outputTokens: u.outputTokens + usage.outputTokens,
      costUsd: u.costUsd + usage.costUsd,
    },
  });
  return updated;
}
