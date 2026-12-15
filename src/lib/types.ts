export interface Trip {
  id: string;
  name: string;
  homeCurrency: string;
  createdAt: number;
}

export interface Member {
  id: string;
  tripId: string;
  name: string;
  isPayer: boolean;
  color: string;
  createdAt: number;
}

export type SplitMode = "proportional" | "even";
export type TaxMode = "inclusive" | "exclusive" | "none";
export type ReceiptStatus = "draft" | "unassigned" | "complete";

export interface Assignment {
  memberId: string;
  shares: number;
}

/** All money amounts are integers in minor units (yen for JPY, cents for USD). */
export interface LineItem {
  id: string;
  originalName: string;
  translatedName?: string;
  quantity: number;
  unitPrice: number;
  lineTotal: number;
  assignedTo: Assignment[];
}

export interface Receipt {
  id: string;
  tripId: string;
  payerId: string;
  merchantName: string;
  date: string;
  currency: string;
  taxMode: TaxMode;
  taxAmount: number;
  serviceCharge: number;
  tip: number;
  discount: number;
  receiptTotal: number;
  splitMode: { tax: SplitMode; serviceCharge: SplitMode; tip: SplitMode };
  items: LineItem[];
  imageBlob?: Blob;
  notes?: string;
  status: ReceiptStatus;
  createdAt: number;
}

export interface Settings {
  id: "settings";
  anthropicApiKey?: string;
  defaultTaxSplit: SplitMode;
  saveReceiptImages: boolean;
  exchangeRates: Record<string, number>;
  activeTripId?: string;
  lastPayerId?: string;
  lastCurrency?: string;
  usage?: ApiUsage;
  /** Balance the person typed in from the Anthropic billing page, with spend at that moment. */
  balance?: { amountUsd: number; setAt: number; costAtSet: number };
}

export interface ApiUsage {
  scans: number;
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}
