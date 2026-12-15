import { Link, useNavigate } from "react-router-dom";
import { Avatar, Empty, Money, Page, StatusBadge } from "../components/ui";
import { computedReceiptTotal } from "../lib/calc";
import type { TripData } from "../lib/hooks";

export default function Home({ data }: { data: TripData }) {
  const nav = useNavigate();
  const { trip, receipts, memberById, payers } = data;
  const needsAssigning = receipts.filter((r) => r.status === "unassigned").length;

  return (
    <Page title={trip?.name ?? "Receipts"}>
      {payers.length === 0 ? (
        <Empty title="Add a payer first" body="Tell the app who's paying for meals and who's in the group.">
          <Link to="/people?setup=1" className="btn-primary">Set up group</Link>
        </Empty>
      ) : (
        <button onClick={() => nav("/scan")} className="btn-primary w-full py-5 text-lg shadow-md">
          <span className="text-2xl">📷</span> Scan receipt
        </button>
      )}

      {needsAssigning > 0 && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          {needsAssigning} {needsAssigning === 1 ? "receipt still needs" : "receipts still need"} items assigned.
        </p>
      )}

      {receipts.length === 0 ? (
        payers.length > 0 && <Empty title="No receipts yet" body="After the next meal, tap Scan receipt and snap a photo." />
      ) : (
        <ul className="space-y-2">
          {receipts.map((r) => {
            const payer = memberById[r.payerId];
            const total = r.receiptTotal || computedReceiptTotal(r);
            const to = r.status === "draft" ? `/receipt/${r.id}/edit` : r.status === "unassigned" ? `/receipt/${r.id}/assign` : `/receipt/${r.id}`;
            return (
              <li key={r.id}>
                <Link to={to} className="card flex items-center gap-3 active:bg-stone-50 dark:active:bg-stone-800">
                  {payer && <Avatar member={payer} />}
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{r.merchantName || "Untitled receipt"}</p>
                    <p className="text-xs text-stone-500">
                      {formatDate(r.date)} · paid by {payer?.name ?? "?"} · {r.items.length} items
                    </p>
                  </div>
                  <div className="flex flex-col items-end gap-1">
                    <Money amount={total} currency={r.currency} className="font-semibold" />
                    <StatusBadge status={r.status} />
                  </div>
                </Link>
              </li>
            );
          })}
        </ul>
      )}
    </Page>
  );
}

export function formatDate(d: string) {
  if (!d) return "No date";
  const dt = new Date(d + "T00:00:00");
  return dt.toLocaleDateString(undefined, { month: "short", day: "numeric" });
}
