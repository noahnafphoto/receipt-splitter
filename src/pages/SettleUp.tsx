import { Avatar, Empty, Money, Page } from "../components/ui";
import { settleUp, summarizeOwed } from "../lib/calc";
import type { TripData } from "../lib/hooks";

export default function SettleUp({ data }: { data: TripData }) {
  const { payers, receipts, memberOrder, memberById } = data;
  const transfers = settleUp(summarizeOwed(receipts, payers.map((p) => p.id), memberOrder), memberOrder);

  return (
    <Page title="Settle up" back="/summary">
      <p className="text-sm text-stone-500">
        When more than one person paid, debts can run both ways. This nets them out into the fewest payments. Each currency is settled separately.
      </p>
      {transfers.length === 0 ? (
        <Empty title="Nothing to settle" body="Everyone is even." />
      ) : (
        <ul className="card divide-y divide-stone-100 p-0 dark:divide-stone-800">
          {transfers.map((t, i) => (
            <li key={i} className="flex items-center gap-2 px-4 py-3">
              <Avatar member={memberById[t.from]} size="sm" />
              <span className="font-semibold">{memberById[t.from]?.name}</span>
              <span className="text-stone-400">pays</span>
              <Avatar member={memberById[t.to]} size="sm" />
              <span className="flex-1 font-semibold">{memberById[t.to]?.name}</span>
              <Money amount={t.amount} currency={t.currency} className="font-bold" />
            </li>
          ))}
        </ul>
      )}
    </Page>
  );
}
