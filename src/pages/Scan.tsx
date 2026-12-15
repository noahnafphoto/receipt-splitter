import { useState } from "react";
import { Link, useNavigate } from "react-router-dom";
import { Avatar, Page } from "../components/ui";
import { db, updateSettings } from "../lib/db";
import type { TripData } from "../lib/hooks";
import { compressImage } from "../lib/parser";
import { newReceipt, parseDraft } from "../lib/receipts";

export default function Scan({ data }: { data: TripData }) {
  const nav = useNavigate();
  const { trip, payers, settings } = data;
  const defaultPayer = payers.find((p) => p.id === settings.lastPayerId)?.id ?? payers[0]?.id;
  const [payerId, setPayerId] = useState(defaultPayer);
  const [busy, setBusy] = useState<string | null>(null);
  if (!trip) return null;
  const currency = settings.lastCurrency ?? "JPY";

  async function create(file?: File) {
    if (!payerId || !trip) return;
    await updateSettings({ lastPayerId: payerId });
    const r = newReceipt(trip.id, payerId, currency, settings);
    if (!file) {
      await db.receipts.add(r);
      nav(`/receipt/${r.id}/edit`, { replace: true });
      return;
    }
    setBusy("Preparing photo…");
    r.imageBlob = await compressImage(file);
    await db.receipts.add(r);
    if (!settings.anthropicApiKey || !navigator.onLine) {
      nav(`/receipt/${r.id}/edit`, { replace: true });
      return;
    }
    setBusy("Reading receipt…");
    try {
      await parseDraft(r.id);
      nav(`/receipt/${r.id}/edit`, { replace: true });
    } catch (e) {
      nav(`/receipt/${r.id}/edit`, { replace: true, state: { error: (e as Error).message } });
    }
  }

  if (busy) {
    return (
      <div className="flex min-h-full flex-col items-center justify-center gap-4 p-8 text-center">
        <div className="h-12 w-12 animate-spin rounded-full border-4 border-brand/20 border-t-brand" />
        <p className="font-semibold">{busy}</p>
        <p className="text-sm text-stone-500">This usually takes 5 to 15 seconds.</p>
      </div>
    );
  }

  return (
    <Page title="New receipt" back="/">
      <section>
        <p className="label">Who paid?</p>
        <div className="flex flex-wrap gap-2">
          {payers.map((p) => (
            <button
              key={p.id}
              onClick={() => setPayerId(p.id)}
              className={`flex items-center gap-2 rounded-full py-1 pl-1 pr-4 font-medium ring-2 transition ${
                payerId === p.id ? "bg-brand/10 ring-brand" : "bg-white ring-stone-200 dark:bg-stone-900 dark:ring-stone-800"
              }`}
            >
              <Avatar member={p} /> {p.name}
            </button>
          ))}
        </div>
      </section>

      {!settings.anthropicApiKey && (
        <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">
          To read receipts automatically, add an Anthropic API key in <Link to="/settings" className="font-semibold underline">Settings</Link>. Until then, photos are saved and you can type the items in.
        </p>
      )}

      <div className="space-y-3 pt-2">
        <label className="btn-primary w-full cursor-pointer py-5 text-lg">
          <span className="text-2xl">📷</span> Take photo
          <input type="file" accept="image/*" capture="environment" className="hidden" onChange={(e) => e.target.files?.[0] && create(e.target.files[0])} />
        </label>
        <label className="btn-secondary w-full cursor-pointer">
          Choose from photos
          <input type="file" accept="image/*" className="hidden" onChange={(e) => e.target.files?.[0] && create(e.target.files[0])} />
        </label>
        <button className="btn-ghost w-full" onClick={() => create()}>
          Enter items by hand
        </button>
      </div>

      <p className="pt-2 text-center text-xs text-stone-500">Tip: lay the receipt flat in good light and fill the frame.</p>
    </Page>
  );
}
