const ZERO_DECIMAL = new Set([
  "JPY", "KRW", "VND", "CLP", "ISK", "PYG", "UGX", "XAF", "XOF", "TWD", "HUF", "IDR",
]);
// TWD, HUF and IDR technically have 2 decimals in ISO 4217, but cash prices are whole numbers.

export function decimalsFor(currency: string): number {
  const c = currency.toUpperCase();
  if (ZERO_DECIMAL.has(c)) return 0;
  if (["BHD", "KWD", "OMR", "JOD", "TND"].includes(c)) return 3;
  return 2;
}

export function toMinor(major: number, currency: string): number {
  return Math.round(major * 10 ** decimalsFor(currency));
}

export function toMajor(minor: number, currency: string): number {
  return minor / 10 ** decimalsFor(currency);
}

export function formatMoney(minor: number, currency: string): string {
  const d = decimalsFor(currency);
  try {
    return new Intl.NumberFormat(undefined, {
      style: "currency",
      currency,
      minimumFractionDigits: d,
      maximumFractionDigits: d,
    }).format(toMajor(minor, currency));
  } catch {
    return `${toMajor(minor, currency).toFixed(d)} ${currency}`;
  }
}

/** Parse what a person typed into a price field. Returns minor units, or null. */
export function parseMoneyInput(text: string, currency: string): number | null {
  const cleaned = text.replace(/[^\d.\-]/g, "");
  if (cleaned === "" || cleaned === "-" || cleaned === ".") return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  return toMinor(n, currency);
}

export const COMMON_CURRENCIES = [
  "JPY", "USD", "EUR", "GBP", "KRW", "TWD", "CNY", "HKD", "SGD", "THB", "VND",
  "AUD", "CAD", "MXN", "CHF", "NZD", "PHP", "IDR", "MYR", "INR",
];
