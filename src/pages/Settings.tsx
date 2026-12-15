import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { useNavigate } from "react-router-dom";
import { Page, Segmented } from "../components/ui";
import { db, exportTrip, importTrip, updateSettings } from "../lib/db";
import type { TripData } from "../lib/hooks";
import { COMMON_CURRENCIES } from "../lib/money";
import { CLAUDE_MODEL, testApiKey } from "../lib/parser";
import UsageSection from "../components/UsageSection";

function maskKey(k: string) {
  return k.length > 14 ? `${k.slice(0, 7)}…${k.slice(-4)}` : "•••";
}
import type { SplitMode } from "../lib/types";

export default function SettingsPage({ data }: { data: TripData }) {
  const nav = useNavigate();
  const { settings, trip, receipts } = data;
  const [key, setKey] = useState(settings.anthropicApiKey ?? "");
  const [showKey, setShowKey] = useState(false);
  const [msg, setMsg] = useState("");
  const trips = useLiveQuery(() => db.trips.orderBy("createdAt").toArray()) ?? [];

  const foreign = trip ? [...new Set(receipts.map((r) => r.currency))].filter((c) => c !== trip.homeCurrency) : [];

  const [test, setTest] = useState<{ state: "idle" | "testing" | "ok" | "error"; message?: string }>({ state: "idle" });

  async function saveKey() {
    await updateSettings({ anthropicApiKey: key.trim() || undefined });
    setMsg(key.trim() ? "API key saved on this device." : "API key removed.");
  }

  async function runTest() {
    setTest({ state: "testing" });
    try {
      if (!navigator.onLine) throw new Error("You're offline. Connect to the internet to test the key.");
      await testApiKey(key.trim());
      setTest({ state: "ok" });
      if (key.trim() !== settings.anthropicApiKey) await updateSettings({ anthropicApiKey: key.trim() });
    } catch (e) {
      const m = (e as Error).message;
      setTest({ state: "error", message: m === "Failed to fetch" ? "Couldn't reach Anthropic. Check your connection." : m });
    }
  }

  async function doExport(images: boolean) {
    if (!trip) return;
    const json = await exportTrip(trip.id, images);
    const blob = new Blob([JSON.stringify(json, null, 2)], { type: "application/json" });
    const a = document.createElement("a");
    a.href = URL.createObjectURL(blob);
    a.download = `${trip.name.replace(/[^\w\- ]+/g, "").trim() || "trip"} backup.json`;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 1000);
  }

  async function doImport(file: File) {
    try {
      const t = await importTrip(JSON.parse(await file.text()));
      setMsg(`Restored "${t.name}".`);
      nav("/");
    } catch (e) {
      setMsg((e as Error).message);
    }
  }

  async function deleteTrip() {
    if (!trip) return;
    if (!confirm(`Delete "${trip.name}" and all its receipts? This can't be undone. Export a backup first if you might need it.`)) return;
    await db.transaction("rw", db.trips, db.members, db.receipts, db.settings, async () => {
      await db.receipts.where("tripId").equals(trip.id).delete();
      await db.members.where("tripId").equals(trip.id).delete();
      await db.trips.delete(trip.id);
      const next = (await db.trips.orderBy("createdAt").last())?.id;
      await updateSettings({ activeTripId: next });
    });
    nav("/");
  }

  return (
    <Page title="Settings" back={trip ? undefined : "/"}>
      {msg && <p className="rounded-xl bg-brand/10 px-3 py-2 text-sm">{msg}</p>}

      <section className="card space-y-3">
        <h2 className="font-bold">Receipt scanning</h2>
        {settings.anthropicApiKey ? (
          <p className="rounded-xl bg-emerald-50 px-3 py-2 text-sm text-emerald-900 dark:bg-emerald-950 dark:text-emerald-200">
            ✓ Key saved: <span className="font-mono">{maskKey(settings.anthropicApiKey)}</span>
          </p>
        ) : (
          <p className="rounded-xl bg-amber-50 px-3 py-2 text-sm text-amber-900 dark:bg-amber-950 dark:text-amber-200">No API key saved yet.</p>
        )}
        <p className="text-sm text-stone-500">
          Receipts are read by Claude ({CLAUDE_MODEL}). The key is stored only on this device and is sent only to Anthropic.
        </p>
        <div className="flex gap-2">
          <input
            className="input flex-1 font-mono text-sm"
            type={showKey ? "text" : "password"}
            placeholder="sk-ant-..."
            autoComplete="off"
            value={key}
            onChange={(e) => {
              setKey(e.target.value);
              setTest({ state: "idle" });
            }}
          />
          <button className="btn-secondary px-3 text-sm" onClick={() => setShowKey(!showKey)}>{showKey ? "Hide" : "Show"}</button>
        </div>
        <div className="grid grid-cols-2 gap-2">
          <button className="btn-primary py-2.5" onClick={saveKey} disabled={key.trim() === (settings.anthropicApiKey ?? "")}>
            Save key
          </button>
          <button className="btn-secondary py-2.5" onClick={runTest} disabled={!key.trim() || test.state === "testing"}>
            {test.state === "testing" ? "Testing…" : "Test key"}
          </button>
        </div>
        {test.state === "ok" && <p className="text-sm font-medium text-emerald-700 dark:text-emerald-400">✓ The key works. You're ready to scan.</p>}
        {test.state === "error" && <p className="text-sm text-rose-600">{test.message}</p>}
      </section>

      <UsageSection />


      <section className="card space-y-3">
        <h2 className="font-bold">Splitting</h2>
        <div>
          <p className="label">Default for tax, service and tip</p>
          <Segmented<SplitMode>
            value={settings.defaultTaxSplit}
            onChange={(v) => updateSettings({ defaultTaxSplit: v })}
            options={[
              { value: "even", label: "Split evenly" },
              { value: "proportional", label: "By amount ordered" },
            ]}
          />
          <p className="mt-1 text-xs text-stone-500">Each receipt can override this. In Japan, tax is usually already in the prices, so this rarely matters there.</p>
        </div>
        <label className="flex items-center justify-between gap-3">
          <span className="text-sm">Keep receipt photos</span>
          <input type="checkbox" className="h-5 w-5 accent-brand" checked={settings.saveReceiptImages} onChange={(e) => updateSettings({ saveReceiptImages: e.target.checked })} />
        </label>
      </section>

      {trip && (
        <section className="card space-y-3">
          <h2 className="font-bold">Trip</h2>
          <div>
            <label className="label" htmlFor="tname">Name</label>
            <input id="tname" className="input" defaultValue={trip.name} onBlur={(e) => e.target.value.trim() && db.trips.update(trip.id, { name: e.target.value.trim() })} />
          </div>
          <div>
            <label className="label" htmlFor="home">Home currency</label>
            <select id="home" className="input" value={trip.homeCurrency} onChange={(e) => db.trips.update(trip.id, { homeCurrency: e.target.value })}>
              {COMMON_CURRENCIES.map((c) => <option key={c}>{c}</option>)}
            </select>
          </div>
          {foreign.length > 0 && (
            <div className="space-y-2">
              <p className="label">Exchange rates (optional, for the summary)</p>
              {foreign.map((c) => (
                <div key={c} className="flex items-center gap-2 text-sm">
                  <span className="w-20">1 {c} =</span>
                  <input
                    className="input flex-1 py-2"
                    inputMode="decimal"
                    defaultValue={settings.exchangeRates[c] ?? ""}
                    placeholder={c === "JPY" && trip.homeCurrency === "USD" ? "0.0067" : "rate"}
                    onBlur={(e) => {
                      const v = parseFloat(e.target.value);
                      const rates = { ...settings.exchangeRates };
                      if (v > 0) rates[c] = v;
                      else delete rates[c];
                      updateSettings({ exchangeRates: rates });
                    }}
                  />
                  <span>{trip.homeCurrency}</span>
                </div>
              ))}
            </div>
          )}
        </section>
      )}

      <section className="card space-y-2">
        <h2 className="font-bold">Backup</h2>
        <p className="text-sm text-stone-500">Everything is stored on this phone only. Export a backup to keep it safe or move it to another phone.</p>
        {trip && (
          <div className="grid grid-cols-2 gap-2">
            <button className="btn-secondary py-2.5 text-sm" onClick={() => doExport(false)}>Export</button>
            <button className="btn-secondary py-2.5 text-sm" onClick={() => doExport(true)}>Export with photos</button>
          </div>
        )}
        <label className="btn-secondary w-full cursor-pointer py-2.5 text-sm">
          Import backup
          <input type="file" accept="application/json,.json" className="hidden" onChange={(e) => e.target.files?.[0] && doImport(e.target.files[0])} />
        </label>
      </section>

      <section className="card space-y-2">
        <h2 className="font-bold">Trips</h2>
        {trips.length > 1 && (
          <select className="input" value={trip?.id} onChange={(e) => updateSettings({ activeTripId: e.target.value }).then(() => nav("/"))}>
            {trips.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
          </select>
        )}
        <button className="btn-secondary w-full py-2.5 text-sm" onClick={() => updateSettings({ activeTripId: undefined }).then(() => nav("/"))}>
          Start a new trip
        </button>
        {trip && <button className="btn-danger w-full py-2.5 text-sm" onClick={deleteTrip}>Delete this trip</button>}
      </section>

      <section className="space-y-1 px-1 pb-4 text-xs text-stone-500">
        <p><strong>Install on iPhone:</strong> open in Safari, tap Share, then Add to Home Screen.</p>
        <p><strong>Install on Android:</strong> open in Chrome, tap the menu, then Install app.</p>
      </section>
    </Page>
  );
}
