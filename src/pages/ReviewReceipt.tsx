import { useEffect, useMemo, useState } from "react";
import { useLocation, useNavigate, useParams } from "react-router-dom";
import { Money, MoneyInput, Page, Segmented } from "../components/ui";
import { computedReceiptTotal, receiptStatus } from "../lib/calc";
import { db, uid, updateSettings } from "../lib/db";
import type { TripData } from "../lib/hooks";
import { COMMON_CURRENCIES, decimalsFor } from "../lib/money";
import { parseDraft } from "../lib/receipts";
import type { LineItem, Receipt, SplitMode, TaxMode } from "../lib/types";

export default function ReviewReceipt({ data }: { data: TripData }) {
  const { id } = useParams();
  const nav = useNavigate();
  const loc = useLocation();
  const stored = data.receipts.find((r) => r.id === id);
  const [r, setR] = useState<Receipt | null>(null);
  const [error, setError] = useState<string>((loc.state as { error?: string } | null)?.error ?? "");
  const [parsing, setParsing] = useState(false);
  const [showPhoto, setShowPhoto] = useState(false);

  useEffect(() => {
    if (stored && !r) setR(stored);
  }, [stored, r]);

  const photoUrl = useMemo(() => (r?.imageBlob ? URL.createObjectURL(r.imageBlob) : null), [r?.imageBlob]);
  useEffect(() => () => void (photoUrl && URL.revokeObjectURL(photoUrl)), [photoUrl]);

  if (!stored && !r) return <Page title="Receipt" back="/"><p>Receipt not found.</p></Page>;
  if (!r) return null;

  const set = (patch: Partial<Receipt>) => setR({ ...r, ...patch });
  const setItem = (itemId: string, patch: Partial<LineItem>) => set({ items: r.items.map((i) => (i.id === itemId ? { ...i, ...patch } : i)) });
  const cur = r.currency;
  const computed = computedReceiptTotal(r);
  const diff = r.receiptTotal ? computed - r.receiptTotal : 0;

  function changeCurrency(next: string) {
    const f = 10 ** (decimalsFor(next) - decimalsFor(cur));
    const s = (v: number) => Math.round(v * f);
    set({
      currency: next,
      taxAmount: s(r!.taxAmount),
      serviceCharge: s(r!.serviceCharge),
      tip: s(r!.tip),
      discount: s(r!.discount),
      receiptTotal: s(r!.receiptTotal),
      items: r!.items.map((i) => ({ ...i, unitPrice: s(i.unitPrice), lineTotal: s(i.lineTotal) })),
    });
  }

  async function readReceipt() {
    setError("");
    setParsing(true);
    try {
      // Save edits first so nothing typed is lost, then parse.
      await db.receipts.put(r!);
      setR(await parseDraft(r!.id));
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setParsing(false);
    }
  }

  async function save() {
    const items = r!.items.filter((i) => i.originalName.trim() || i.lineTotal !== 0);
    const final: Receipt = { ...r!, items, status: receiptStatus({ items }) };
    if (!data.settings.saveReceiptImages) delete final.imageBlob;
    await db.receipts.put(final);
    await updateSettings({ lastCurrency: final.currency, lastPayerId: final.payerId });
    nav(items.length ? `/receipt/${final.id}/assign` : `/receipt/${final.id}`, { replace: true });
  }

  async function remove() {
    if (!confirm("Delete this receipt?")) return;
    await db.receipts.delete(r!.id);
    nav("/", { replace: true });
  }

  const splitOpts: { value: SplitMode; label: string }[] = [
    { value: "even", label: "Split evenly" },
    { value: "proportional", label: "By amount ordered" },
  ];

  return (
    <Page title="Review receipt" back={stored?.status === "draft" ? "/" : `/receipt/${r.id}`}>
      {parsing && (
        <div className="flex items-center gap-3 rounded-xl bg-brand/10 px-3 py-3 text-sm font-medium">
          <div className="h-5 w-5 animate-spin rounded-full border-2 border-brand/20 border-t-brand" /> Reading receipt…
        </div>
      )}
      {error && <p className="rounded-xl bg-rose-50 px-3 py-2 text-sm text-rose-800 dark:bg-rose-950 dark:text-rose-200">{error}</p>}

      {photoUrl && (
        <div className="card p-3">
          <div className="flex items-center gap-3">
            <button onClick={() => setShowPhoto(!showPhoto)} className="shrink-0">
              <img src={photoUrl} alt="Receipt" className="h-16 w-12 rounded-lg object-cover ring-1 ring-stone-200" />
            </button>
            <div className="flex-1 text-sm text-stone-500">{showPhoto ? "Tap the photo to hide it." : "Tap the photo to compare."}</div>
            <button className="btn-secondary px-3 py-2 text-sm" onClick={readReceipt} disabled={parsing}>
              {r.items.length ? "Read again" : "Read receipt"}
            </button>
          </div>
          {showPhoto && <img src={photoUrl} alt="Receipt full size" className="mt-3 w-full rounded-lg" />}
        </div>
      )}

      <div className="card space-y-3">
        <div>
          <label className="label" htmlFor="merchant">Place</label>
          <input id="merchant" className="input" placeholder="Restaurant name" value={r.merchantName} onChange={(e) => set({ merchantName: e.target.value })} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="date">Date</label>
            <input id="date" type="date" className="input" value={r.date} onChange={(e) => set({ date: e.target.value })} />
          </div>
          <div>
            <label className="label" htmlFor="currency">Currency</label>
            <select id="currency" className="input" value={cur} onChange={(e) => changeCurrency(e.target.value)}>
              {[...new Set([cur, ...COMMON_CURRENCIES])].map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
        </div>
        <div>
          <label className="label" htmlFor="payer">Paid by</label>
          <select id="payer" className="input" value={r.payerId} onChange={(e) => set({ payerId: e.target.value })}>
            {data.payers.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        </div>
      </div>

      <section className="space-y-2">
        <div className="flex items-baseline justify-between">
          <h2 className="font-bold">Items</h2>
          <span className="text-sm text-stone-500">{r.items.length}</span>
        </div>
        {r.items.map((it) => (
          <div key={it.id} className="card space-y-2 p-3">
            <div className="flex gap-2">
              <div className="flex-1 space-y-1">
                <input aria-label="Item name" className="input h-11 font-medium" placeholder="Item" value={it.originalName} onChange={(e) => setItem(it.id, { originalName: e.target.value })} />
                {(it.translatedName !== undefined || /[^\x00-\x7F]/.test(it.originalName)) && (
                  <input aria-label="English name" className="input h-10 text-sm" placeholder="English name (optional)" value={it.translatedName ?? ""} onChange={(e) => setItem(it.id, { translatedName: e.target.value })} />
                )}
              </div>
              <button aria-label="Delete item" className="self-start rounded-lg p-2 text-stone-400 hover:text-rose-600" onClick={() => set({ items: r.items.filter((i) => i.id !== it.id) })}>
                ✕
              </button>
            </div>
            <div className="flex items-center gap-2">
              <label className="text-xs text-stone-500" htmlFor={`q-${it.id}`}>Qty</label>
              <input
                id={`q-${it.id}`}
                inputMode="numeric"
                className="input h-11 w-16 text-center"
                value={it.quantity}
                onChange={(e) => {
                  const q = Math.max(1, parseInt(e.target.value) || 1);
                  setItem(it.id, { quantity: q, lineTotal: it.unitPrice * q });
                }}
              />
              <span className="flex-1" />
              <MoneyInput
                ariaLabel="Line total"
                className="h-11 w-32"
                value={it.lineTotal}
                currency={cur}
                onChange={(v) => setItem(it.id, { lineTotal: v, unitPrice: Math.round(v / (it.quantity || 1)) })}
              />
            </div>
          </div>
        ))}
        <button
          className="btn-secondary w-full"
          onClick={() => set({ items: [...r.items, { id: uid(), originalName: "", quantity: 1, unitPrice: 0, lineTotal: 0, assignedTo: [] }] })}
        >
          + Add item
        </button>
      </section>

      <section className="card space-y-3">
        <h2 className="font-bold">Tax and extras</h2>
        <div>
          <p className="label">Tax</p>
          <Segmented<TaxMode>
            value={r.taxMode}
            onChange={(v) => set({ taxMode: v })}
            options={[
              { value: "inclusive", label: "In prices" },
              { value: "exclusive", label: "Added on top" },
              { value: "none", label: "None" },
            ]}
          />
          <p className="mt-1 text-xs text-stone-500">
            {r.taxMode === "inclusive"
              ? "Most Japanese receipts (税込 / 内税). Prices already include tax, so nothing extra is added."
              : r.taxMode === "exclusive"
                ? "Tax is added on top of item prices (外税 / 税抜, or most US receipts)."
                : "No tax on this receipt."}
          </p>
        </div>
        {r.taxMode !== "none" && <Row label={r.taxMode === "inclusive" ? "Tax included" : "Tax"} value={r.taxAmount} cur={cur} onChange={(v) => set({ taxAmount: v })} />}
        {r.taxMode === "exclusive" && r.taxAmount > 0 && (
          <Segmented value={r.splitMode.tax} options={splitOpts} onChange={(v) => set({ splitMode: { ...r.splitMode, tax: v } })} />
        )}
        <Row label="Service charge" value={r.serviceCharge} cur={cur} onChange={(v) => set({ serviceCharge: v })} />
        {r.serviceCharge > 0 && (
          <Segmented value={r.splitMode.serviceCharge} options={splitOpts} onChange={(v) => set({ splitMode: { ...r.splitMode, serviceCharge: v } })} />
        )}
        <Row label="Tip" value={r.tip} cur={cur} onChange={(v) => set({ tip: v })} />
        {r.tip > 0 && <Segmented value={r.splitMode.tip} options={splitOpts} onChange={(v) => set({ splitMode: { ...r.splitMode, tip: v } })} />}
        <Row label="Discount" value={r.discount} cur={cur} onChange={(v) => set({ discount: Math.abs(v) })} />
      </section>

      <section className="card space-y-3">
        <Row label="Total on receipt" value={r.receiptTotal} cur={cur} onChange={(v) => set({ receiptTotal: v })} bold />
        <div className="flex justify-between text-sm text-stone-500">
          <span>Items + extras add up to</span>
          <Money amount={computed} currency={cur} />
        </div>
        {r.receiptTotal === 0 ? null : diff === 0 ? (
          <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm font-medium text-emerald-800 dark:bg-emerald-950 dark:text-emerald-200">✓ Matches the receipt total</p>
        ) : (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
            Off by <Money amount={Math.abs(diff)} currency={cur} className="font-semibold" /> ({diff > 0 ? "items add up to more" : "items add up to less"}). Check for a missed
            item or wrong price. You can still save.
          </p>
        )}
      </section>

      <div className="space-y-2 pt-2">
        <button className="btn-primary w-full" onClick={save} disabled={parsing}>
          Save and assign items
        </button>
        <button className="btn-danger w-full" onClick={remove}>
          Delete receipt
        </button>
      </div>
    </Page>
  );
}

function Row({ label, value, cur, onChange, bold }: { label: string; value: number; cur: string; onChange: (v: number) => void; bold?: boolean }) {
  return (
    <div className="flex items-center gap-3">
      <span className={`min-w-0 flex-1 ${bold ? "font-bold" : "text-[15px]"}`}>{label}</span>
      <MoneyInput ariaLabel={label} className="h-11 w-32 shrink-0" value={value} currency={cur} onChange={onChange} />
    </div>
  );
}
