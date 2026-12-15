import Dexie, { type EntityTable } from "dexie";
import type { Member, Receipt, Settings, Trip } from "./types";

export const db = new Dexie("receipt-splitter") as Dexie & {
  trips: EntityTable<Trip, "id">;
  members: EntityTable<Member, "id">;
  receipts: EntityTable<Receipt, "id">;
  settings: EntityTable<Settings, "id">;
};

db.version(1).stores({
  trips: "id, createdAt",
  members: "id, tripId, createdAt",
  receipts: "id, tripId, payerId, createdAt",
  settings: "id",
});

export const uid = () =>
  typeof crypto !== "undefined" && "randomUUID" in crypto
    ? crypto.randomUUID()
    : Math.random().toString(36).slice(2) + Date.now().toString(36);

export const DEFAULT_SETTINGS: Settings = {
  id: "settings",
  defaultTaxSplit: "even",
  saveReceiptImages: true,
  exchangeRates: {},
};

export async function getSettings(): Promise<Settings> {
  return (await db.settings.get("settings")) ?? DEFAULT_SETTINGS;
}

export async function updateSettings(patch: Partial<Settings>) {
  const cur = await getSettings();
  await db.settings.put({ ...cur, ...patch, id: "settings" });
}

const COLORS = ["#0f766e", "#c2410c", "#7c3aed", "#be123c", "#1d4ed8", "#a16207", "#15803d", "#db2777", "#0369a1", "#4d7c0f"];

export async function nextColor(tripId: string) {
  const count = await db.members.where("tripId").equals(tripId).count();
  return COLORS[count % COLORS.length];
}

export async function createTrip(name: string, homeCurrency: string) {
  const trip: Trip = { id: uid(), name, homeCurrency, createdAt: Date.now() };
  await db.trips.add(trip);
  await updateSettings({ activeTripId: trip.id });
  return trip;
}

export async function addMember(tripId: string, name: string, isPayer: boolean) {
  const m: Member = { id: uid(), tripId, name: name.trim(), isPayer, color: await nextColor(tripId), createdAt: Date.now() };
  await db.members.add(m);
  return m;
}

export async function memberInUse(memberId: string) {
  const rs = await db.receipts.toArray();
  return rs.some((r) => r.payerId === memberId || r.items.some((i) => i.assignedTo.some((a) => a.memberId === memberId)));
}

// ---------- export / import ----------

async function blobToDataUrl(b: Blob): Promise<string> {
  return new Promise((res, rej) => {
    const fr = new FileReader();
    fr.onload = () => res(fr.result as string);
    fr.onerror = rej;
    fr.readAsDataURL(b);
  });
}

async function dataUrlToBlob(s: string): Promise<Blob> {
  return (await fetch(s)).blob();
}

export async function exportTrip(tripId: string, includeImages: boolean) {
  const trip = await db.trips.get(tripId);
  const members = await db.members.where("tripId").equals(tripId).toArray();
  const receipts = await db.receipts.where("tripId").equals(tripId).toArray();
  const out = await Promise.all(
    receipts.map(async (r) => {
      const { imageBlob, ...rest } = r;
      return includeImages && imageBlob ? { ...rest, imageDataUrl: await blobToDataUrl(imageBlob) } : rest;
    }),
  );
  return { app: "receipt-splitter", version: 1, exportedAt: new Date().toISOString(), trip, members, receipts: out };
}

export async function importTrip(json: unknown) {
  const data = json as {
    app?: string;
    trip: Trip;
    members: Member[];
    receipts: (Receipt & { imageDataUrl?: string })[];
  };
  if (data?.app !== "receipt-splitter" || !data.trip) throw new Error("This file isn't a Receipt Splitter export.");
  const receipts: Receipt[] = await Promise.all(
    data.receipts.map(async ({ imageDataUrl, ...r }) => (imageDataUrl ? { ...r, imageBlob: await dataUrlToBlob(imageDataUrl) } : r)),
  );
  await db.transaction("rw", db.trips, db.members, db.receipts, async () => {
    await db.trips.put(data.trip);
    await db.members.bulkPut(data.members);
    await db.receipts.bulkPut(receipts);
  });
  await updateSettings({ activeTripId: data.trip.id });
  return data.trip;
}
