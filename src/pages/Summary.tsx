import { useState } from "react";
import { Link } from "react-router-dom";
import { Avatar, Empty, Money, MoneyByCurrency, Page, convertTotal } from "../components/ui";
import { summarizeOwed } from "../lib/calc";
import type { TripData } from "../lib/hooks";
import { formatMoney } from "../lib/money";

export default function Summary({ data }: { data: TripData }) {
  const { trip, payers, receipts, memberOrder, memberById, settings } = data;
  const [copied, setCopied] = useState(false);
  if (!trip) return null;
  const summaries = summarizeOwed(receipts, payers.map((p) => p.id), memberOrder);
  const unassignedReceipts = receipts.filter((r) => r.status !== "complete").length;

  function summaryText() {
    const lines: string[] = [];
    for (const p of payers) {
      const s = summaries[p.id];
      const debtors = memberOrder.filter((m) => s.byDebtor[m]);
      if (debtors.length === 0) continue;
      lines.push(`${trip!.name}: owed to ${p.name}`);
      for (const d of debtors) {
        const amounts = Object.entries(s.byDebtor[d]).map(([c, v]) => formatMoney(v, c)).join(" + ");
        lines.push(`${memberById[d]?.name}: ${amounts}`);
      }
      lines.push("");
    }
    if (unassignedReceipts) lines.push(`(${unassignedReceipts} receipt${unassignedReceipts > 1 ? "s" : ""} not fully assigned yet)`);
    return lines.join("\n").trim();
  }

  async function copy() {
    const text = summaryText();
    try {
      if (navigator.share && /Mobi/i.test(navigator.userAgent)) await navigator.share({ text });
      else await navigator.clipboard.writeText(text);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      /* cancelled */
    }
  }

  const hasAny = payers.some((p) => Object.keys(summaries[p.id].totals).length > 0);

  return (
    <Page
      title="Summary"
      action={
        hasAny && (
          <button className="btn-ghost py-2 text-sm" onClick={copy}>
            {copied ? "Copied ✓" : "Share"}
          </button>
        )
      }
    >
      {unassignedReceipts > 0 && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {unassignedReceipts} {unassignedReceipts === 1 ? "receipt isn't" : "receipts aren't"} fully assigned, so these totals aren't final yet.
        </p>
      )}

      {payers.length === 0 ? (
        <Empty title="No payers yet" body="Add a payer on the People tab." />
      ) : (
        <ul className="space-y-2">
          {payers.map((p) => {
            const s = summaries[p.id];
            const converted = convertTotal(s.totals, trip.homeCurrency, settings.exchangeRates);
            const showConverted = converted !== null && Object.keys(s.totals).some((c) => c !== trip.homeCurrency);
            return (
              <li key={p.id}>
                <Link to={`/summary/${p.id}`} className="card flex items-center gap-3">
                  <Avatar member={p} size="lg" />
                  <div className="flex-1">
                    <p className="font-semibold">{p.name} is owed</p>
                    <p className="text-xs text-stone-500">
                      {s.receiptCount} {s.receiptCount === 1 ? "receipt" : "receipts"} · {Object.keys(s.byDebtor).length} people owe
                    </p>
                  </div>
                  <div className="text-right">
                    <MoneyByCurrency values={s.totals} className="text-lg font-bold" />
                    {showConverted && (
                      <p className="text-xs text-stone-500">
                        ≈ <Money amount={converted} currency={trip.homeCurrency} />
                      </p>
                    )}
                  </div>
                  <span className="text-stone-400">›</span>
                </Link>
              </li>
            );
          })}
        </ul>
      )}

      {payers.length > 1 && hasAny && (
        <Link to="/settle" className="btn-secondary w-full">
          Settle up (net out who owes whom)
        </Link>
      )}
    </Page>
  );
}
