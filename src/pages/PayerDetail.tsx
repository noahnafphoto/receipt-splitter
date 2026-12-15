import { useState } from "react";
import { Link, useParams } from "react-router-dom";
import { Avatar, Empty, Money, MoneyByCurrency, Page } from "../components/ui";
import { summarizeOwed } from "../lib/calc";
import type { TripData } from "../lib/hooks";
import { formatDate } from "./Home";

export default function PayerDetail({ data }: { data: TripData }) {
  const { payerId } = useParams();
  const { payers, receipts, memberOrder, memberById } = data;
  const [open, setOpen] = useState<string | null>(null);
  const payer = payerId ? memberById[payerId] : undefined;
  if (!payer) return <Page title="Payer" back="/summary"><p>Not found.</p></Page>;

  const s = summarizeOwed(receipts, payers.map((p) => p.id), memberOrder)[payer.id];
  const debtors = memberOrder.filter((m) => s?.byDebtor[m]);

  return (
    <Page title={`Owed to ${payer.name}`} back="/summary">
      <div className="card flex items-center gap-3">
        <Avatar member={payer} size="lg" />
        <div className="flex-1 text-sm text-stone-500">Total owed</div>
        <MoneyByCurrency values={s?.totals ?? {}} className="text-2xl font-bold" />
      </div>

      {s && Object.values(s.unassigned).some((v) => v > 0) && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          Plus <MoneyByCurrency values={s.unassigned} className="inline-flex font-semibold" /> on {payer.name}'s receipts that isn't assigned to anyone yet.
        </p>
      )}

      {debtors.length === 0 ? (
        <Empty title="Nobody owes anything yet" body={`Scan a receipt paid by ${payer.name} and assign the items.`} />
      ) : (
        <ul className="space-y-2">
          {debtors.map((d) => {
            const m = memberById[d];
            const isOpen = open === d;
            return (
              <li key={d} className="card p-0">
                <button className="flex w-full items-center gap-3 p-4 text-left" onClick={() => setOpen(isOpen ? null : d)}>
                  <Avatar member={m} />
                  <span className="flex-1 font-semibold">{m?.name}</span>
                  <MoneyByCurrency values={s.byDebtor[d]} className="font-bold" />
                  <span className={`text-stone-400 transition ${isOpen ? "rotate-90" : ""}`}>›</span>
                </button>
                {isOpen && (
                  <ul className="space-y-3 border-t border-stone-100 px-4 py-3 dark:border-stone-800">
                    {s.details[d].map((e) => {
                      const cur = receipts.find((r) => r.id === e.receiptId)?.currency ?? "JPY";
                      const itemsSum = e.items.reduce((acc, i) => acc + i.amount, 0);
                      return (
                        <li key={e.receiptId}>
                          <Link to={`/receipt/${e.receiptId}`} className="flex justify-between text-sm font-semibold">
                            <span>
                              {e.merchantName || "Receipt"} <span className="font-normal text-stone-500">· {formatDate(e.date)}</span>
                            </span>
                            <Money amount={e.amount} currency={cur} />
                          </Link>
                          <ul className="mt-1 space-y-0.5 pl-3">
                            {e.items.map((i) => (
                              <li key={i.itemId} className="flex justify-between text-xs text-stone-500">
                                <span className="truncate pr-2">{i.name}</span>
                                <Money amount={i.amount} currency={cur} />
                              </li>
                            ))}
                            {e.amount !== itemsSum && (
                              <li className="flex justify-between text-xs text-stone-500">
                                <span>Tax and extras</span>
                                <Money amount={e.amount - itemsSum} currency={cur} />
                              </li>
                            )}
                          </ul>
                        </li>
                      );
                    })}
                  </ul>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Page>
  );
}
