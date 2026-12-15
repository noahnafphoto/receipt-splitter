import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams } from "react-router-dom";
import { Avatar, Money, Page, StatusBadge } from "../components/ui";
import { computeReceipt, UNASSIGNED } from "../lib/calc";
import { db } from "../lib/db";
import type { TripData } from "../lib/hooks";
import { formatDate } from "./Home";

export default function ReceiptDetail({ data }: { data: TripData }) {
  const { id } = useParams();
  const nav = useNavigate();
  const r = data.receipts.find((x) => x.id === id);
  const [showPhoto, setShowPhoto] = useState(false);
  const photoUrl = useMemo(() => (r?.imageBlob ? URL.createObjectURL(r.imageBlob) : null), [r?.imageBlob]);
  useEffect(() => () => void (photoUrl && URL.revokeObjectURL(photoUrl)), [photoUrl]);

  if (!r) return <Page title="Receipt" back="/"><p>Receipt not found.</p></Page>;
  const b = computeReceipt(r, data.memberOrder);
  const payer = data.memberById[r.payerId];
  const people = data.memberOrder.filter((m) => b.shares[m]);

  async function remove() {
    if (!confirm("Delete this receipt?")) return;
    await db.receipts.delete(r!.id);
    nav("/", { replace: true });
  }

  return (
    <Page title={r.merchantName || "Receipt"} back="/">
      <div className="card">
        <div className="flex items-start justify-between">
          <div>
            <p className="text-sm text-stone-500">{formatDate(r.date)} · paid by {payer?.name}</p>
            <Money amount={b.computedTotal} currency={r.currency} className="text-2xl font-bold" />
          </div>
          <StatusBadge status={r.status} />
        </div>
        {r.receiptTotal > 0 && r.receiptTotal !== b.computedTotal && (
          <p className="mt-2 text-xs text-amber-700 dark:text-amber-400">
            Receipt says <Money amount={r.receiptTotal} currency={r.currency} />. Edit to fix the difference.
          </p>
        )}
        <div className="mt-3 grid grid-cols-2 gap-2">
          <Link to={`/receipt/${r.id}/assign`} className="btn-primary py-2.5 text-sm">Assign items</Link>
          <Link to={`/receipt/${r.id}/edit`} className="btn-secondary py-2.5 text-sm">Edit receipt</Link>
        </div>
      </div>

      <section className="space-y-2">
        <h2 className="font-bold">Each person's share</h2>
        <ul className="card divide-y divide-stone-100 p-0 dark:divide-stone-800">
          {people.map((mid) => {
            const s = b.shares[mid];
            const m = data.memberById[mid];
            const extras = s.tax + s.serviceCharge + s.tip - s.discount;
            return (
              <li key={mid} className="flex items-center gap-3 px-4 py-3">
                <Avatar member={m} />
                <div className="flex-1">
                  <p className="font-medium">
                    {m?.name}
                    {mid === r.payerId && <span className="ml-1.5 text-xs text-stone-500">(paid)</span>}
                  </p>
                  {extras !== 0 && (
                    <p className="text-xs text-stone-500">
                      <Money amount={s.items} currency={r.currency} /> items {extras > 0 ? "+" : "−"} <Money amount={Math.abs(extras)} currency={r.currency} /> tax/extras
                    </p>
                  )}
                </div>
                <Money amount={s.total} currency={r.currency} className="font-semibold" />
              </li>
            );
          })}
          {b.shares[UNASSIGNED] && (
            <li className="flex items-center justify-between px-4 py-3 text-amber-800 dark:text-amber-300">
              <span className="font-medium">Not assigned yet</span>
              <Money amount={b.shares[UNASSIGNED].total} currency={r.currency} className="font-semibold" />
            </li>
          )}
        </ul>
      </section>

      <section className="space-y-2">
        <h2 className="font-bold">Items</h2>
        <ul className="card divide-y divide-stone-100 p-0 dark:divide-stone-800">
          {r.items.map((it) => (
            <li key={it.id} className="flex items-center gap-3 px-4 py-2.5">
              <div className="min-w-0 flex-1">
                <p className="truncate text-sm font-medium">
                  {it.translatedName || it.originalName}
                  {it.quantity > 1 && <span className="text-stone-500"> ×{it.quantity}</span>}
                </p>
                <div className="mt-1 flex gap-1">
                  {it.assignedTo.map((a) => data.memberById[a.memberId] && <Avatar key={a.memberId} member={data.memberById[a.memberId]} size="sm" />)}
                </div>
              </div>
              <Money amount={it.lineTotal} currency={r.currency} className="text-sm" />
            </li>
          ))}
        </ul>
      </section>

      {photoUrl && (
        <section>
          <button className="btn-secondary w-full" onClick={() => setShowPhoto(!showPhoto)}>{showPhoto ? "Hide photo" : "Show receipt photo"}</button>
          {showPhoto && <img src={photoUrl} alt="Receipt" className="mt-3 w-full rounded-xl" />}
        </section>
      )}

      <button className="btn-danger w-full" onClick={remove}>Delete receipt</button>
    </Page>
  );
}
