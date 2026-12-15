import { useLiveQuery } from "dexie-react-hooks";
import { useState } from "react";
import { DEFAULT_SETTINGS, db, updateSettings } from "../lib/db";
import { BILLING_URL } from "../lib/parser";

/** Rough cost of one scan before any real scans have been measured. */
const TYPICAL_SCAN_USD = 0.015;

const usd = (v: number) =>
  v < 0.1 && v > 0 ? `$${v.toFixed(3)}` : new Intl.NumberFormat(undefined, { style: "currency", currency: "USD" }).format(v);

export default function UsageSection() {
  const settings = useLiveQuery(async () => (await db.settings.get("settings")) ?? DEFAULT_SETTINGS);
  const [balanceText, setBalanceText] = useState("");
  if (!settings) return null;

  const u = settings.usage ?? { scans: 0, inputTokens: 0, outputTokens: 0, costUsd: 0 };
  const avg = u.scans > 0 ? u.costUsd / u.scans : TYPICAL_SCAN_USD;
  const b = settings.balance;
  const remaining = b ? Math.max(0, b.amountUsd - (u.costUsd - b.costAtSet)) : null;
  const scansLeft = remaining !== null ? Math.floor(remaining / avg) : null;

  async function saveBalance() {
    const v = parseFloat(balanceText.replace(/[^\d.]/g, ""));
    if (!(v >= 0)) return;
    await updateSettings({ balance: { amountUsd: v, setAt: Date.now(), costAtSet: u.costUsd } });
    setBalanceText("");
  }

  return (
    <section className="card space-y-3">
      <h2 className="font-bold">API credits</h2>

      {remaining !== null && scansLeft !== null ? (
        <div className="rounded-xl bg-brand/10 px-3 py-3">
          <p className="text-2xl font-bold tabular-nums">≈ {scansLeft.toLocaleString()} scans left</p>
          <p className="text-sm text-stone-600 dark:text-stone-300">
            About {usd(remaining)} of credit left. Based on the {usd(b!.amountUsd)} balance you entered{" "}
            {new Date(b!.setAt).toLocaleDateString(undefined, { month: "short", day: "numeric" })}, minus scans since then.
          </p>
        </div>
      ) : (
        <p className="text-sm text-stone-500">
          Anthropic doesn't let apps read your credit balance with a regular API key. Enter the balance shown on your billing page and the app will count down from it as you
          scan.
        </p>
      )}

      <div className="grid grid-cols-3 gap-2 text-center">
        <Stat label="Scans" value={u.scans.toLocaleString()} />
        <Stat label="Spent" value={usd(u.costUsd)} />
        <Stat label="Per scan" value={u.scans ? usd(avg) : `~${usd(TYPICAL_SCAN_USD)}`} />
      </div>

      <div className="flex gap-2">
        <input
          className="input flex-1"
          inputMode="decimal"
          placeholder={b ? "Update balance (USD)" : "Current balance, e.g. 5.00"}
          value={balanceText}
          onChange={(e) => setBalanceText(e.target.value)}
        />
        <button className="btn-secondary px-4 text-sm" onClick={saveBalance} disabled={!balanceText.trim()}>
          Set
        </button>
      </div>

      <a href={BILLING_URL} target="_blank" rel="noopener noreferrer" className="btn-secondary w-full py-2.5 text-sm">
        Open Anthropic billing page ↗
      </a>
      <p className="text-xs text-stone-500">
        Spend is estimated on this phone from each scan's size, so it can drift a little from Anthropic's numbers. Scans on other phones aren't counted.
        {u.scans > 0 && (
          <>
            {" "}
            <button
              className="underline"
              onClick={() => confirm("Reset the scan counter?") && updateSettings({ usage: undefined, balance: undefined })}
            >
              Reset counter
            </button>
          </>
        )}
      </p>
    </section>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-xl bg-stone-100 px-2 py-2 dark:bg-stone-800">
      <p className="font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-stone-500">{label}</p>
    </div>
  );
}
