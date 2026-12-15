import { toMinor } from "./money";
import type { LineItem, TaxMode } from "./types";
import { uid } from "./db";

/** Change this to switch models. Any vision-capable Claude model works. */
export const CLAUDE_MODEL = "claude-sonnet-5-5";

/** USD per million tokens for CLAUDE_MODEL. Update if you change the model or prices change. */
export const PRICE_PER_MTOK = { input: 2, output: 10 };

export const BILLING_URL = "https://platform.claude.com/settings/billing";

export interface ScanUsage {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export function usageCost(inputTokens: number, outputTokens: number) {
  return (inputTokens * PRICE_PER_MTOK.input + outputTokens * PRICE_PER_MTOK.output) / 1_000_000;
}

const API_HEADERS = (apiKey: string) => ({
  "content-type": "application/json",
  "x-api-key": apiKey,
  "anthropic-version": "2023-06-01",
  "anthropic-dangerous-direct-browser-access": "true",
});

async function apiError(res: Response) {
  let detail = "";
  try {
    const j = await res.json();
    detail = j?.error?.message ?? "";
  } catch {
    /* ignore */
  }
  if (res.status === 401) return new Error("The API key was rejected. Check that it was copied in full.");
  if (res.status === 400 && /credit balance/i.test(detail)) return new Error("Your Anthropic credit balance is too low. Add credits on the billing page.");
  if (res.status === 429) return new Error("Too many requests right now. Wait a moment and try again.");
  return new Error(`Request failed (${res.status}). ${detail}`.trim());
}

/** Makes the smallest possible request to check that a key works. Costs a tiny fraction of a cent. */
export async function testApiKey(apiKey: string): Promise<void> {
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: API_HEADERS(apiKey),
    body: JSON.stringify({ model: CLAUDE_MODEL, max_tokens: 1, messages: [{ role: "user", content: "hi" }] }),
  });
  if (!res.ok) throw await apiError(res);
}

const SYSTEM_PROMPT = `You read photos of restaurant and shop receipts from any country and record them with the record_receipt tool.

Rules:
- Extract only purchased items. Skip payment lines, change given, card numbers, points, loyalty info, and subtotal lines.
- Report numbers in major units as printed (¥1,280 → 1280, $12.50 → 12.5).
- Infer the ISO 4217 currency from symbols, language and context (¥ or 円 → JPY, ₩ → KRW, NT$ → TWD).
- Japanese receipts: 内税 / 税込 means tax-inclusive (taxMode "inclusive"). 外税 / 税抜 means tax-exclusive ("exclusive"). Items may carry 8% (軽減税率, often marked ※ or ＊) and 10% rates. Report the total tax across all rates in taxAmount, including when it is already inside the prices.
- お通し (otoshi) and 席料 (seating charge) are line items, not service charges, so they can be assigned to people.
- サービス料 is a service charge. チップ is a tip.
- A quantity like ×2, 2点 or "2 @ 600" sets quantity. lineTotal is what that line costs in total.
- A discount on one item (値引, 割引) reduces that item's lineTotal. A whole-receipt discount goes in discount as a positive number.
- translatedName is a short, natural English name (e.g. 生ビール → "Draft beer"). Use null if the item is already in English.
- Never invent items. If a line is unreadable, use originalName "(unreadable)" with the price if visible.
- total is the final amount actually charged.`;

const TOOL = {
  name: "record_receipt",
  description: "Record the structured contents of a receipt.",
  input_schema: {
    type: "object",
    properties: {
      merchantName: { type: "string" },
      date: { type: ["string", "null"], description: "YYYY-MM-DD, or null if not shown" },
      currency: { type: "string", description: "ISO 4217 code" },
      taxMode: { type: "string", enum: ["inclusive", "exclusive", "none"] },
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            originalName: { type: "string" },
            translatedName: { type: ["string", "null"] },
            quantity: { type: "number" },
            unitPrice: { type: "number" },
            lineTotal: { type: "number" },
          },
          required: ["originalName", "translatedName", "quantity", "unitPrice", "lineTotal"],
        },
      },
      taxAmount: { type: "number" },
      serviceCharge: { type: "number" },
      tip: { type: "number" },
      discount: { type: "number" },
      total: { type: "number" },
    },
    required: ["merchantName", "date", "currency", "taxMode", "items", "taxAmount", "serviceCharge", "tip", "discount", "total"],
  },
};

export interface ParsedReceipt {
  merchantName: string;
  date: string | null;
  currency: string;
  taxMode: TaxMode;
  items: LineItem[];
  taxAmount: number;
  serviceCharge: number;
  tip: number;
  discount: number;
  total: number;
}

interface RawParsed {
  merchantName?: string;
  date?: string | null;
  currency?: string;
  taxMode?: TaxMode;
  items?: { originalName?: string; translatedName?: string | null; quantity?: number; unitPrice?: number; lineTotal?: number }[];
  taxAmount?: number;
  serviceCharge?: number;
  tip?: number;
  discount?: number;
  total?: number;
}

const num = (v: unknown) => (typeof v === "number" && Number.isFinite(v) ? v : 0);

export function normalizeParsed(raw: RawParsed, fallbackCurrency: string): ParsedReceipt {
  const currency = (raw.currency || fallbackCurrency || "USD").toUpperCase();
  const m = (v: unknown) => toMinor(num(v), currency);
  const items: LineItem[] = (raw.items ?? []).map((it) => {
    const quantity = num(it.quantity) || 1;
    const lineTotal = it.lineTotal != null ? m(it.lineTotal) : m(num(it.unitPrice) * quantity);
    return {
      id: uid(),
      originalName: it.originalName?.trim() || "(unreadable)",
      translatedName: it.translatedName?.trim() || undefined,
      quantity,
      unitPrice: it.unitPrice != null ? m(it.unitPrice) : Math.round(lineTotal / quantity),
      lineTotal,
      assignedTo: [],
    };
  });
  const date = raw.date && /^\d{4}-\d{2}-\d{2}$/.test(raw.date) ? raw.date : null;
  return {
    merchantName: raw.merchantName?.trim() || "",
    date,
    currency,
    taxMode: raw.taxMode === "exclusive" || raw.taxMode === "none" ? raw.taxMode : "inclusive",
    items,
    taxAmount: m(raw.taxAmount),
    serviceCharge: m(raw.serviceCharge),
    tip: m(raw.tip),
    discount: Math.abs(m(raw.discount)),
    total: m(raw.total),
  };
}

export async function parseReceiptImage(
  image: Blob,
  apiKey: string,
  fallbackCurrency: string,
): Promise<{ parsed: ParsedReceipt; usage: ScanUsage }> {
  const base64 = await blobToBase64(image);
  const res = await fetch("https://api.anthropic.com/v1/messages", {
    method: "POST",
    headers: API_HEADERS(apiKey),
    body: JSON.stringify({
      model: CLAUDE_MODEL,
      max_tokens: 4096,
      system: SYSTEM_PROMPT,
      tools: [TOOL],
      tool_choice: { type: "tool", name: "record_receipt" },
      messages: [
        {
          role: "user",
          content: [
            { type: "image", source: { type: "base64", media_type: image.type || "image/jpeg", data: base64 } },
            { type: "text", text: "Record this receipt." },
          ],
        },
      ],
    }),
  });
  if (!res.ok) throw await apiError(res);
  const data = await res.json();
  const inputTokens = num(data.usage?.input_tokens);
  const outputTokens = num(data.usage?.output_tokens);
  const usage = { inputTokens, outputTokens, costUsd: usageCost(inputTokens, outputTokens) };
  const block = (data.content ?? []).find((c: { type: string }) => c.type === "tool_use");
  if (!block?.input) throw new Error("Couldn't read this receipt. Try a clearer photo or enter it by hand.");
  return { parsed: normalizeParsed(block.input as RawParsed, fallbackCurrency), usage };
}

function blobToBase64(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res((fr.result as string).split(",")[1]);
    fr.onerror = rej;
    fr.readAsDataURL(b);
  });
}

/** Resize to at most maxEdge px on the long side and re-encode as JPEG. */
export async function compressImage(file: Blob, maxEdge = 1600, quality = 0.8): Promise<Blob> {
  const bitmap = await createImageBitmap(file).catch(() => null);
  if (!bitmap) return file;
  const scale = Math.min(1, maxEdge / Math.max(bitmap.width, bitmap.height));
  const w = Math.round(bitmap.width * scale);
  const h = Math.round(bitmap.height * scale);
  const canvas = document.createElement("canvas");
  canvas.width = w;
  canvas.height = h;
  canvas.getContext("2d")!.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  return new Promise((res) => canvas.toBlob((b) => res(b ?? file), "image/jpeg", quality));
}
