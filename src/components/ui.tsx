import { useEffect, useState, type ReactNode } from "react";
import { useNavigate } from "react-router-dom";
import { formatMoney, parseMoneyInput, toMajor, decimalsFor } from "../lib/money";
import type { Member } from "../lib/types";

export function Page({ title, back, action, children }: { title: string; back?: boolean | string; action?: ReactNode; children: ReactNode }) {
  const nav = useNavigate();
  return (
    <div className="mx-auto flex min-h-full w-full min-w-0 max-w-lg flex-col">
      <header className="safe-top sticky top-0 z-20 border-b border-stone-200/70 bg-stone-50 dark:border-stone-800/70 dark:bg-stone-950">
        <div className="flex h-14 items-center gap-2 px-3">
          {back && (
            <button
              aria-label="Back"
              className="-ml-1 rounded-full p-2 text-2xl leading-none text-stone-600 hover:bg-stone-200 dark:text-stone-300 dark:hover:bg-stone-800"
              onClick={() => (typeof back === "string" ? nav(back) : nav(-1))}
            >
              ‹
            </button>
          )}
          <h1 className={`flex-1 truncate text-lg font-bold ${back ? "" : "pl-1"}`}>{title}</h1>
          {action}
        </div>
      </header>
      <main className="flex-1 space-y-4 px-4 pb-28 pt-4">{children}</main>
    </div>
  );
}

export function Money({ amount, currency, className = "" }: { amount: number; currency: string; className?: string }) {
  return <span className={`tabular-nums ${className}`}>{formatMoney(amount, currency)}</span>;
}

/** Text field for money. Holds what the person types and commits minor units on blur. */
export function MoneyInput({
  value,
  currency,
  onChange,
  className = "",
  placeholder = "0",
  ariaLabel,
}: {
  value: number;
  currency: string;
  onChange: (minor: number) => void;
  className?: string;
  placeholder?: string;
  ariaLabel?: string;
}) {
  const fmt = (v: number) => (v === 0 ? "" : toMajor(v, currency).toFixed(decimalsFor(currency)));
  const [text, setText] = useState(fmt(value));
  const [focused, setFocused] = useState(false);
  useEffect(() => {
    if (!focused) setText(fmt(value));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [value, currency, focused]);
  return (
    <input
      aria-label={ariaLabel}
      inputMode={decimalsFor(currency) === 0 ? "numeric" : "decimal"}
      className={`input text-right tabular-nums ${className}`}
      placeholder={placeholder}
      value={text}
      onFocus={(e) => {
        setFocused(true);
        e.currentTarget.select();
      }}
      onChange={(e) => {
        setText(e.target.value);
        const v = parseMoneyInput(e.target.value, currency);
        onChange(v ?? 0);
      }}
      onBlur={() => setFocused(false)}
    />
  );
}

export function Avatar({ member, size = "md" }: { member: Pick<Member, "name" | "color">; size?: "sm" | "md" | "lg" }) {
  const s = size === "sm" ? "h-6 w-6 text-[11px]" : size === "lg" ? "h-11 w-11 text-base" : "h-8 w-8 text-sm";
  return (
    <span className={`inline-flex shrink-0 items-center justify-center rounded-full font-bold text-white ${s}`} style={{ backgroundColor: member.color }}>
      {initials(member.name)}
    </span>
  );
}

export function initials(name: string) {
  const parts = name.trim().split(/\s+/);
  if (parts.length === 1) return [...parts[0]].slice(0, 2).join("").toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

export function Segmented<T extends string>({ value, options, onChange }: { value: T; options: { value: T; label: string }[]; onChange: (v: T) => void }) {
  return (
    <div className="flex rounded-xl bg-stone-200 p-1 dark:bg-stone-800">
      {options.map((o) => (
        <button
          key={o.value}
          type="button"
          onClick={() => onChange(o.value)}
          className={`flex-1 rounded-lg px-2 py-1.5 text-sm font-medium transition ${
            value === o.value ? "bg-white shadow-sm dark:bg-stone-700" : "text-stone-600 dark:text-stone-400"
          }`}
        >
          {o.label}
        </button>
      ))}
    </div>
  );
}

export function Empty({ title, body, children }: { title: string; body?: string; children?: ReactNode }) {
  return (
    <div className="card py-10 text-center">
      <p className="font-semibold">{title}</p>
      {body && <p className="mt-1 text-sm text-stone-500">{body}</p>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  );
}

export function StatusBadge({ status }: { status: "draft" | "unassigned" | "complete" }) {
  const map = {
    draft: "bg-stone-200 text-stone-700 dark:bg-stone-800 dark:text-stone-300",
    unassigned: "bg-amber-100 text-amber-800 dark:bg-amber-950 dark:text-amber-300",
    complete: "bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300",
  };
  const label = { draft: "Draft", unassigned: "Needs assigning", complete: "Done" };
  return <span className={`rounded-full px-2 py-0.5 text-xs font-medium ${map[status]}`}>{label[status]}</span>;
}

export function MoneyByCurrency({ values, className = "" }: { values: Record<string, number>; className?: string }) {
  const entries = Object.entries(values).filter(([, v]) => v !== 0);
  if (entries.length === 0) return <span className={`tabular-nums ${className}`}>—</span>;
  return (
    <span className={`flex flex-col items-end ${className}`}>
      {entries.map(([c, v]) => (
        <Money key={c} amount={v} currency={c} />
      ))}
    </span>
  );
}

export function convertTotal(values: Record<string, number>, home: string, rates: Record<string, number>): number | null {
  let total = 0;
  for (const [cur, minor] of Object.entries(values)) {
    if (cur === home) {
      total += toMajor(minor, cur);
      continue;
    }
    const rate = rates[cur];
    if (!rate) return null;
    total += toMajor(minor, cur) * rate;
  }
  return Math.round(total * 10 ** decimalsFor(home));
}
