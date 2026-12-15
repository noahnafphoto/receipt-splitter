import type { Assignment, LineItem, Receipt, SplitMode } from "./types";

export const UNASSIGNED = "__unassigned__";

/**
 * Split an integer amount across parties by weight, without losing or inventing a unit.
 * Floors every share, then hands leftover units to the largest fractional remainders.
 * Ties go to the earlier party in the list, so results are stable.
 */
export function allocate(amount: number, weights: number[]): number[] {
  if (!Number.isInteger(amount)) throw new Error(`allocate: amount must be an integer, got ${amount}`);
  if (amount < 0) return allocate(-amount, weights).map((v) => (v === 0 ? 0 : -v));
  const total = weights.reduce((s, w) => s + Math.max(0, w), 0);
  if (amount === 0 || total === 0) return weights.map(() => 0);

  const raw = weights.map((w) => (amount * Math.max(0, w)) / total);
  const floors = raw.map(Math.floor);
  let leftover = amount - floors.reduce((s, v) => s + v, 0);
  const order = raw
    .map((r, i) => ({ i, frac: r - Math.floor(r), w: weights[i] }))
    .filter((x) => x.w > 0)
    .sort((a, b) => b.frac - a.frac || a.i - b.i);
  for (let k = 0; leftover > 0; k = (k + 1) % order.length, leftover--) {
    floors[order[k].i] += 1;
  }
  return floors;
}

export interface MemberShare {
  items: number;
  tax: number;
  serviceCharge: number;
  tip: number;
  discount: number;
  total: number;
}

export interface ReceiptBreakdown {
  /** Keyed by member id. May include UNASSIGNED for money not yet assigned to anyone. */
  shares: Record<string, MemberShare>;
  itemsTotal: number;
  computedTotal: number;
  unassignedTotal: number;
  /** Item ids each member has a share of, with the amount, for drill-down views. */
  itemShares: Record<string, { itemId: string; name: string; amount: number }[]>;
}

const emptyShare = (): MemberShare => ({ items: 0, tax: 0, serviceCharge: 0, tip: 0, discount: 0, total: 0 });

function validAssignments(item: LineItem): Assignment[] {
  return item.assignedTo.filter((a) => a.shares > 0);
}

export function isItemAssigned(item: LineItem): boolean {
  return validAssignments(item).length > 0;
}

export function computedReceiptTotal(r: Pick<Receipt, "items" | "taxMode" | "taxAmount" | "serviceCharge" | "tip" | "discount">): number {
  const items = r.items.reduce((s, i) => s + i.lineTotal, 0);
  return items + (r.taxMode === "exclusive" ? r.taxAmount : 0) + r.serviceCharge + r.tip - r.discount;
}

/**
 * Work out how much each member owes for one receipt.
 * memberOrder fixes the tie-break order for leftover units (use member creation order).
 */
export function computeReceipt(receipt: Receipt, memberOrder: string[]): ReceiptBreakdown {
  const shares: Record<string, MemberShare> = {};
  const itemShares: ReceiptBreakdown["itemShares"] = {};
  const get = (id: string) => (shares[id] ??= emptyShare());

  const orderIndex = (id: string) => {
    if (id === UNASSIGNED) return Number.MAX_SAFE_INTEGER;
    const i = memberOrder.indexOf(id);
    return i === -1 ? Number.MAX_SAFE_INTEGER - 1 : i;
  };

  const participants = new Set<string>();

  for (const item of receipt.items) {
    const assigns = validAssignments(item);
    const name = item.translatedName || item.originalName;
    if (assigns.length === 0) {
      get(UNASSIGNED).items += item.lineTotal;
      (itemShares[UNASSIGNED] ??= []).push({ itemId: item.id, name, amount: item.lineTotal });
      participants.add(UNASSIGNED);
      continue;
    }
    const sorted = [...assigns].sort((a, b) => orderIndex(a.memberId) - orderIndex(b.memberId));
    const parts = allocate(item.lineTotal, sorted.map((a) => a.shares));
    sorted.forEach((a, i) => {
      get(a.memberId).items += parts[i];
      participants.add(a.memberId);
      (itemShares[a.memberId] ??= []).push({ itemId: item.id, name, amount: parts[i] });
    });
  }

  const parties = [...participants].sort((a, b) => orderIndex(a) - orderIndex(b));

  const spread = (amount: number, mode: SplitMode): number[] => {
    if (amount === 0 || parties.length === 0) return parties.map(() => 0);
    if (mode === "even") return allocate(amount, parties.map(() => 1));
    const weights = parties.map((p) => Math.max(0, shares[p].items));
    if (weights.every((w) => w === 0)) return allocate(amount, parties.map(() => 1));
    return allocate(amount, weights);
  };

  const tax = receipt.taxMode === "exclusive" ? receipt.taxAmount : 0;
  const taxParts = spread(tax, receipt.splitMode.tax);
  const svcParts = spread(receipt.serviceCharge, receipt.splitMode.serviceCharge);
  const tipParts = spread(receipt.tip, receipt.splitMode.tip);
  const discParts = spread(receipt.discount, "proportional");

  parties.forEach((p, i) => {
    const s = shares[p];
    s.tax = taxParts[i];
    s.serviceCharge = svcParts[i];
    s.tip = tipParts[i];
    s.discount = discParts[i];
    s.total = s.items + s.tax + s.serviceCharge + s.tip - s.discount;
  });

  const itemsTotal = receipt.items.reduce((s, i) => s + i.lineTotal, 0);
  return {
    shares,
    itemShares,
    itemsTotal,
    computedTotal: computedReceiptTotal(receipt),
    unassignedTotal: shares[UNASSIGNED]?.total ?? 0,
  };
}

export interface DebtEntry {
  receiptId: string;
  merchantName: string;
  date: string;
  amount: number;
  items: { itemId: string; name: string; amount: number }[];
}

export interface PayerSummary {
  payerId: string;
  /** currency -> total owed to this payer by everyone else */
  totals: Record<string, number>;
  /** currency -> amount not yet assigned to anyone on this payer's receipts */
  unassigned: Record<string, number>;
  /** debtor member id -> currency -> amount */
  byDebtor: Record<string, Record<string, number>>;
  /** debtor member id -> list of receipts they owe on */
  details: Record<string, DebtEntry[]>;
  receiptCount: number;
}

export function summarizeOwed(
  receipts: Receipt[],
  payerIds: string[],
  memberOrder: string[],
): Record<string, PayerSummary> {
  const out: Record<string, PayerSummary> = {};
  for (const id of payerIds) {
    out[id] = { payerId: id, totals: {}, unassigned: {}, byDebtor: {}, details: {}, receiptCount: 0 };
  }
  for (const r of receipts) {
    if (r.status === "draft") continue;
    const ps = (out[r.payerId] ??= { payerId: r.payerId, totals: {}, unassigned: {}, byDebtor: {}, details: {}, receiptCount: 0 });
    ps.receiptCount++;
    const b = computeReceipt(r, memberOrder);
    for (const [memberId, share] of Object.entries(b.shares)) {
      if (memberId === r.payerId) continue;
      if (memberId === UNASSIGNED) {
        ps.unassigned[r.currency] = (ps.unassigned[r.currency] ?? 0) + share.total;
        continue;
      }
      if (share.total === 0) continue;
      ps.totals[r.currency] = (ps.totals[r.currency] ?? 0) + share.total;
      const d = (ps.byDebtor[memberId] ??= {});
      d[r.currency] = (d[r.currency] ?? 0) + share.total;
      (ps.details[memberId] ??= []).push({
        receiptId: r.id,
        merchantName: r.merchantName,
        date: r.date,
        amount: share.total,
        items: b.itemShares[memberId] ?? [],
      });
    }
  }
  return out;
}

export interface Transfer {
  from: string;
  to: string;
  amount: number;
  currency: string;
}

/** Net out debts in both directions and return a short list of payments, per currency. */
export function settleUp(summaries: Record<string, PayerSummary>, memberOrder: string[]): Transfer[] {
  const balances: Record<string, Record<string, number>> = {}; // currency -> member -> net (+ = is owed)
  for (const ps of Object.values(summaries)) {
    for (const [debtor, byCur] of Object.entries(ps.byDebtor)) {
      for (const [cur, amt] of Object.entries(byCur)) {
        const bal = (balances[cur] ??= {});
        bal[ps.payerId] = (bal[ps.payerId] ?? 0) + amt;
        bal[debtor] = (bal[debtor] ?? 0) - amt;
      }
    }
  }
  const idx = (id: string) => {
    const i = memberOrder.indexOf(id);
    return i === -1 ? 1e9 : i;
  };
  const transfers: Transfer[] = [];
  for (const cur of Object.keys(balances).sort()) {
    const creditors = Object.entries(balances[cur]).filter(([, v]) => v > 0).map(([id, v]) => ({ id, v }));
    const debtors = Object.entries(balances[cur]).filter(([, v]) => v < 0).map(([id, v]) => ({ id, v: -v }));
    const sortDesc = (a: { id: string; v: number }, b: { id: string; v: number }) => b.v - a.v || idx(a.id) - idx(b.id);
    while (creditors.length && debtors.length) {
      creditors.sort(sortDesc);
      debtors.sort(sortDesc);
      const c = creditors[0];
      const d = debtors[0];
      const amt = Math.min(c.v, d.v);
      transfers.push({ from: d.id, to: c.id, amount: amt, currency: cur });
      c.v -= amt;
      d.v -= amt;
      if (c.v === 0) creditors.shift();
      if (d.v === 0) debtors.shift();
    }
  }
  return transfers;
}

export function receiptStatus(r: Pick<Receipt, "items">): "unassigned" | "complete" {
  return r.items.length > 0 && r.items.every(isItemAssigned) ? "complete" : "unassigned";
}
