import { useLiveQuery } from "dexie-react-hooks";
import { useMemo } from "react";
import { db, DEFAULT_SETTINGS } from "./db";
import type { Member, Receipt, Settings, Trip } from "./types";

export interface TripData {
  loading: boolean;
  settings: Settings;
  trip?: Trip;
  members: Member[];
  payers: Member[];
  receipts: Receipt[];
  memberOrder: string[];
  memberById: Record<string, Member>;
}

export function useTripData(): TripData {
  const settings = useLiveQuery(async () => (await db.settings.get("settings")) ?? DEFAULT_SETTINGS);
  const tripId = settings?.activeTripId;
  const trip = useLiveQuery(async () => (tripId ? (await db.trips.get(tripId)) ?? null : null), [tripId]);
  const members = useLiveQuery(
    async () => (tripId ? (await db.members.where("tripId").equals(tripId).sortBy("createdAt")) : []),
    [tripId],
  );
  const receipts = useLiveQuery(
    async () => (tripId ? (await db.receipts.where("tripId").equals(tripId).toArray()) : []),
    [tripId],
  );

  return useMemo(() => {
    const ms = members ?? [];
    const rs = [...(receipts ?? [])].sort((a, b) => b.date.localeCompare(a.date) || b.createdAt - a.createdAt);
    return {
      loading: settings === undefined || trip === undefined || members === undefined || receipts === undefined,
      settings: settings ?? DEFAULT_SETTINGS,
      trip: trip ?? undefined,
      members: ms,
      payers: ms.filter((m) => m.isPayer),
      receipts: rs,
      memberOrder: ms.map((m) => m.id),
      memberById: Object.fromEntries(ms.map((m) => [m.id, m])),
    };
  }, [settings, trip, members, receipts]);
}
