import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { useLiveQuery } from "dexie-react-hooks";
import { createTrip, db, importTrip, updateSettings } from "../lib/db";
import { COMMON_CURRENCIES } from "../lib/money";

export default function Welcome() {
  const nav = useNavigate();
  const [name, setName] = useState("");
  const [home, setHome] = useState("USD");
  const [receiptCur, setReceiptCur] = useState("JPY");
  const [error, setError] = useState("");
  const trips = useLiveQuery(() => db.trips.orderBy("createdAt").toArray()) ?? [];

  async function start() {
    await createTrip(name.trim() || "My trip", home);
    await updateSettings({ lastCurrency: receiptCur });
    nav("/people?setup=1", { replace: true });
  }

  async function onImport(file: File) {
    try {
      await importTrip(JSON.parse(await file.text()));
      nav("/", { replace: true });
    } catch (e) {
      setError((e as Error).message);
    }
  }

  return (
    <div className="safe-top mx-auto flex min-h-full max-w-lg flex-col px-5 pb-10">
      <div className="pb-8 pt-14 text-center">
        <div className="mx-auto mb-4 flex h-16 w-16 items-center justify-center rounded-2xl bg-brand text-3xl shadow-lg">🧾</div>
        <h1 className="text-2xl font-bold">Receipt Splitter</h1>
        <p className="mt-2 text-stone-500">Scan group meal receipts now. Figure out who owes what later.</p>
      </div>

      <div className="card space-y-4">
        <div>
          <label className="label" htmlFor="trip-name">Trip name</label>
          <input id="trip-name" className="input" placeholder="Japan 2026" value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        <div className="grid grid-cols-2 gap-3">
          <div>
            <label className="label" htmlFor="receipt-cur">Receipts in</label>
            <select id="receipt-cur" className="input" value={receiptCur} onChange={(e) => setReceiptCur(e.target.value)}>
              {COMMON_CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          <div>
            <label className="label" htmlFor="home-cur">Home currency</label>
            <select id="home-cur" className="input" value={home} onChange={(e) => setHome(e.target.value)}>
              {COMMON_CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
        </div>
        <button className="btn-primary w-full" onClick={start}>Start trip</button>
      </div>

      {trips.length > 0 && (
        <div className="mt-6 space-y-2">
          <p className="label text-center">Or open a trip</p>
          {trips.map((t) => (
            <button key={t.id} className="btn-secondary w-full" onClick={() => updateSettings({ activeTripId: t.id }).then(() => nav("/", { replace: true }))}>
              {t.name}
            </button>
          ))}
        </div>
      )}

      <label className="btn-ghost mx-auto mt-6 cursor-pointer text-sm">
        Restore from a backup file
        <input type="file" accept="application/json,.json" className="hidden" onChange={(e) => e.target.files?.[0] && onImport(e.target.files[0])} />
      </label>
      {error && <p className="mt-2 text-center text-sm text-rose-600">{error}</p>}
    </div>
  );
}
