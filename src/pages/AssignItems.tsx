import { useState } from "react";
import { useNavigate, useParams } from "react-router-dom";
import { Avatar, Money, Page } from "../components/ui";
import { computeReceipt, isItemAssigned, receiptStatus, UNASSIGNED } from "../lib/calc";
import { db, uid } from "../lib/db";
import type { TripData } from "../lib/hooks";
import type { Assignment, LineItem, Receipt } from "../lib/types";

export default function AssignItems({ data }: { data: TripData }) {
  const { id } = useParams();
  const nav = useNavigate();
  const r = data.receipts.find((x) => x.id === id);
  const [activeMember, setActiveMember] = useState<string | null>(null);
  const [selectedItem, setSelectedItem] = useState<string | null>(null);

  if (!r) return <Page title="Assign" back="/"><p>Receipt not found.</p></Page>;
  const { members, memberById, memberOrder } = data;
  const breakdown = computeReceipt(r, memberOrder);
  const unassignedCount = r.items.filter((i) => !isItemAssigned(i)).length;

  // Read the latest copy inside a transaction so quick taps never overwrite each other.
  function mutateItems(fn: (items: LineItem[]) => LineItem[]) {
    return db.transaction("rw", db.receipts, async () => {
      const cur = await db.receipts.get(r!.id);
      if (!cur) return;
      const items = fn(cur.items);
      const next: Receipt = { ...cur, items, status: receiptStatus({ items }) };
      await db.receipts.put(next);
    });
  }

  function updateItem(itemId: string, fn: (a: Assignment[]) => Assignment[]) {
    mutateItems((items) => items.map((i) => (i.id === itemId ? { ...i, assignedTo: fn(i.assignedTo) } : i)));
  }

  const toggle = (itemId: string, memberId: string) =>
    updateItem(itemId, (a) => (a.some((x) => x.memberId === memberId) ? a.filter((x) => x.memberId !== memberId) : [...a, { memberId, shares: 1 }]));

  const setShares = (itemId: string, memberId: string, shares: number) =>
    updateItem(itemId, (a) => (shares <= 0 ? a.filter((x) => x.memberId !== memberId) : a.map((x) => (x.memberId === memberId ? { ...x, shares } : x))));

  const everyone = (itemId: string) => updateItem(itemId, () => members.map((m) => ({ memberId: m.id, shares: 1 })));

  function splitQuantity(item: LineItem) {
    const q = item.quantity;
    const each = Math.floor(item.lineTotal / q);
    const extra = item.lineTotal - each * q;
    const pieces: LineItem[] = Array.from({ length: q }, (_, k) => ({
      ...item,
      id: k === 0 ? item.id : uid(),
      quantity: 1,
      unitPrice: each + (k < extra ? 1 : 0),
      lineTotal: each + (k < extra ? 1 : 0),
      assignedTo: [],
    }));
    mutateItems((cur) => {
      const idx = cur.findIndex((i) => i.id === item.id);
      if (idx === -1) return cur;
      const items = [...cur];
      items.splice(idx, 1, ...pieces);
      return items;
    });
  }

  function onChip(memberId: string) {
    if (selectedItem) toggle(selectedItem, memberId);
    else setActiveMember(activeMember === memberId ? null : memberId);
  }

  function onItem(itemId: string) {
    if (activeMember) toggle(itemId, activeMember);
    else setSelectedItem(selectedItem === itemId ? null : itemId);
  }

  const people = memberOrder.filter((m) => breakdown.shares[m]);

  return (
    <div className="flex min-h-full flex-col">
      <Page
        title={r.merchantName || "Assign items"}
        back={`/receipt/${r.id}`}
        action={
          <button className="btn-ghost py-2" onClick={() => nav(`/receipt/${r.id}`, { replace: true })}>
            Done
          </button>
        }
      >
        <div data-no-swipe className="-mx-4 flex gap-2 overflow-x-auto px-4 pb-1">
          {people.length === 0 && <p className="text-sm text-stone-500">Nobody assigned yet.</p>}
          {people.map((mid) => (
            <div key={mid} className="flex shrink-0 items-center gap-2 rounded-full bg-white py-1 pl-1 pr-3 text-sm ring-1 ring-stone-200 dark:bg-stone-900 dark:ring-stone-800">
              <Avatar member={memberById[mid]} size="sm" />
              <Money amount={breakdown.shares[mid].total} currency={r.currency} className="font-semibold" />
            </div>
          ))}
          {breakdown.shares[UNASSIGNED] && (
            <div className="flex shrink-0 items-center gap-1 rounded-full bg-amber-100 px-3 py-1 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
              Left: <Money amount={breakdown.shares[UNASSIGNED].total} currency={r.currency} className="font-semibold" />
            </div>
          )}
        </div>

        <p className="text-sm text-stone-500">
          {activeMember
            ? `Tap everything ${memberById[activeMember]?.name} had. Tap their name again when finished.`
            : selectedItem
              ? "Tap names below to add or remove people from this item."
              : unassignedCount > 0
                ? `Tap a name, then tap their items. Or tap an item, then tap names. ${unassignedCount} left.`
                : "All items assigned. 🎉"}
        </p>

        <ul className="space-y-2 pb-24">
          {r.items.map((it) => {
            const assigned = it.assignedTo.filter((a) => a.shares > 0);
            const isSel = selectedItem === it.id;
            const hasActive = activeMember && assigned.some((a) => a.memberId === activeMember);
            return (
              <li key={it.id} className={`card p-0 transition ${isSel ? "ring-2 ring-brand" : hasActive ? "ring-2 ring-brand/50" : ""} ${assigned.length === 0 ? "bg-amber-50/60 dark:bg-amber-950/30" : ""}`}>
                <button className="flex w-full items-start gap-3 p-3 text-left" onClick={() => onItem(it.id)}>
                  <div className="min-w-0 flex-1">
                    <p className="font-semibold leading-snug">
                      {it.translatedName || it.originalName}
                      {it.quantity > 1 && <span className="ml-1 text-stone-500">×{it.quantity}</span>}
                    </p>
                    {it.translatedName && <p className="truncate text-xs text-stone-500">{it.originalName}</p>}
                    <div className="mt-1.5 flex flex-wrap gap-1">
                      {assigned.length === 0 ? (
                        <span className="text-xs font-medium text-amber-700 dark:text-amber-400">Unassigned</span>
                      ) : (
                        assigned.map((a) =>
                          memberById[a.memberId] ? (
                            <span key={a.memberId} className="flex items-center gap-1 text-xs">
                              <Avatar member={memberById[a.memberId]} size="sm" />
                              {a.shares > 1 && <span className="font-semibold">×{a.shares}</span>}
                            </span>
                          ) : null,
                        )
                      )}
                    </div>
                  </div>
                  <Money amount={it.lineTotal} currency={r.currency} className="font-semibold" />
                </button>

                {isSel && (
                  <div className="space-y-2 border-t border-stone-100 p-3 dark:border-stone-800">
                    {assigned.length > 1 && (
                      <div className="space-y-1.5">
                        <p className="label">Shares (for uneven splits)</p>
                        {assigned.map((a) => (
                          <div key={a.memberId} className="flex items-center gap-2">
                            <Avatar member={memberById[a.memberId]} size="sm" />
                            <span className="flex-1 text-sm">{memberById[a.memberId]?.name}</span>
                            <button className="btn-secondary h-8 w-8 p-0" onClick={() => setShares(it.id, a.memberId, a.shares - 1)}>−</button>
                            <span className="w-6 text-center font-semibold tabular-nums">{a.shares}</span>
                            <button className="btn-secondary h-8 w-8 p-0" onClick={() => setShares(it.id, a.memberId, a.shares + 1)}>+</button>
                          </div>
                        ))}
                      </div>
                    )}
                    <div className="flex flex-wrap gap-2">
                      <button className="btn-secondary px-3 py-2 text-sm" onClick={() => everyone(it.id)}>Everyone</button>
                      <button className="btn-secondary px-3 py-2 text-sm" onClick={() => updateItem(it.id, () => [])}>Clear</button>
                      {it.quantity > 1 && Number.isInteger(it.quantity) && it.quantity <= 30 && (
                        <button className="btn-secondary px-3 py-2 text-sm" onClick={() => { splitQuantity(it); setSelectedItem(null); }}>
                          Split into {it.quantity} lines
                        </button>
                      )}
                      <button className="btn-ghost ml-auto px-3 py-2 text-sm" onClick={() => setSelectedItem(null)}>Close</button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ul>
      </Page>

      <div className="safe-bottom fixed inset-x-0 bottom-0 z-30 border-t border-stone-200 bg-white/95 backdrop-blur dark:border-stone-800 dark:bg-stone-900/95">
        <div data-no-swipe className="mx-auto flex max-w-lg gap-2 overflow-x-auto px-3 py-3">
          {members.map((m) => {
            const on = selectedItem
              ? r.items.find((i) => i.id === selectedItem)?.assignedTo.some((a) => a.memberId === m.id)
              : activeMember === m.id;
            return (
              <button
                key={m.id}
                onClick={() => onChip(m.id)}
                className={`flex shrink-0 items-center gap-2 rounded-full py-1 pl-1 pr-3 text-sm font-semibold ring-2 transition ${
                  on ? "text-white" : "bg-white ring-stone-200 dark:bg-stone-900 dark:ring-stone-700"
                }`}
                style={on ? { backgroundColor: m.color, boxShadow: `0 0 0 2px ${m.color}` } : undefined}
              >
                <Avatar member={on ? { ...m, color: "rgba(255,255,255,0.25)" } : m} size="sm" />
                {m.name}
              </button>
            );
          })}
        </div>
      </div>
    </div>
  );
}
