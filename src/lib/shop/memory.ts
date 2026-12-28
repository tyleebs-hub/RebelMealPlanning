// What the household has bought before, and what the shop screen learns from it.
// Pure: reading and saving it lives in memory-data.ts.
//
// Three things are remembered, all per household:
//  - picks: for each thing on a list, the product chosen at each store ("your usual")
//  - skips: how often a line was left out because it was already in the kitchen
//  - extras: things added by hand that no recipe asked for (milk, bananas), and when

import type { Product, StoreId } from "./types";

export type Pick = { id: string; name: string; size?: string | null; brand?: string | null; price?: number | null; image?: string | null; byWeight?: boolean; n: number; at: string };
export type Extra = { name: string; dates: string[] }; // ISO dates it was bought, newest last, at most 12
export type Trip = { at: string; store: StoreId; items: number; total: number | null; week: string };

export type ShopMemory = {
  v: 1;
  picks: Partial<Record<StoreId, Record<string, Pick>>>;
  // bought/left per list line, so "you usually have this" needs both sides
  seen: Record<string, { bought: number; left: number }>;
  extras: Record<string, Extra>;
  trips: Trip[];
  store?: StoreId; // last store shopped
};

export const emptyMemory = (): ShopMemory => ({ v: 1, picks: {}, seen: {}, extras: {}, trips: [] });

export function parseMemory(raw: string | null | undefined): ShopMemory {
  if (!raw) return emptyMemory();
  try {
    const m = JSON.parse(raw) as ShopMemory;
    return m && m.v === 1 ? { ...emptyMemory(), ...m } : emptyMemory();
  } catch {
    return emptyMemory();
  }
}

export const extraKey = (name: string) => name.trim().toLowerCase().replace(/\s+/g, " ");

export function usual(m: ShopMemory, store: StoreId, key: string): Pick | null {
  return m.picks[store]?.[key] ?? null;
}

// Left off the last few lists more often than bought: it's usually in the kitchen.
export function usuallyHave(m: ShopMemory, key: string): boolean {
  const s = m.seen[key];
  return !!s && s.left >= 2 && s.left > s.bought;
}

const DAY = 86_400_000;
const days = (a: string, b: string) => Math.round((Date.parse(b) - Date.parse(a)) / DAY);

export type Suggestion = { key: string; name: string; times: number; due: boolean; why: string };

// Things bought by hand before that no recipe covers, most worth offering first.
// "Due" means the usual gap between buys has gone by.
export function suggestExtras(m: ShopMemory, today: string, onList: Set<string>, limit = 8): Suggestion[] {
  const out: (Suggestion & { score: number })[] = [];
  for (const [key, e] of Object.entries(m.extras)) {
    if (onList.has(key) || e.dates.length === 0) continue;
    const last = e.dates[e.dates.length - 1];
    const since = days(last, today);
    if (since < 2) continue; // just bought
    const gaps = e.dates.slice(1).map((d, i) => days(e.dates[i], d)).filter((g) => g > 0);
    const usualGap = gaps.length ? gaps.sort((a, b) => a - b)[Math.floor(gaps.length / 2)] : null;
    const due = usualGap != null ? since >= usualGap * 0.8 : false;
    // bought once and not for two months: stop offering
    if (e.dates.length === 1 && since > 60) continue;
    if (usualGap != null && since > Math.max(usualGap * 6, 90)) continue;
    const every = usualGap == null ? "" : usualGap <= 9 ? "most weeks" : usualGap <= 18 ? "every couple of weeks" : "about once a month";
    out.push({
      key, name: e.name, times: e.dates.length, due,
      why: every ? `You get this ${every}` : "You got this last time",
      score: (due ? 100 : 0) + e.dates.length * 5 - since / 7,
    });
  }
  return out.sort((a, b) => b.score - a.score).slice(0, limit).map((x) => ({ key: x.key, name: x.name, times: x.times, due: x.due, why: x.why }));
}

export type Bought = { key: string; product: Product; count: number };

// Fold a finished trip into memory.
export function remember(
  m: ShopMemory,
  trip: { store: StoreId; today: string; week: string; bought: Bought[]; left: string[]; extras: { name: string; product?: Product | null }[]; total: number | null },
): ShopMemory {
  const next: ShopMemory = { ...m, picks: { ...m.picks }, seen: { ...m.seen }, extras: { ...m.extras }, trips: [...m.trips], store: trip.store };
  const picks = { ...(next.picks[trip.store] ?? {}) };
  const keep = (key: string, p: Product) => {
    const prev = picks[key];
    picks[key] = { id: p.id, name: p.name, size: p.size, brand: p.brand, price: p.price, image: p.image, byWeight: p.byWeight, n: prev?.id === p.id ? prev.n + 1 : 1, at: trip.today };
  };
  for (const b of trip.bought) {
    keep(b.key, b.product);
    const s = next.seen[b.key] ?? { bought: 0, left: 0 };
    // recent trips count for more: old habits fade
    next.seen[b.key] = { bought: Math.min(6, s.bought + 1), left: Math.max(0, s.left - 1) };
  }
  for (const key of trip.left) {
    const s = next.seen[key] ?? { bought: 0, left: 0 };
    next.seen[key] = { bought: Math.max(0, s.bought - 1), left: Math.min(6, s.left + 1) };
  }
  for (const x of trip.extras) {
    const key = extraKey(x.name);
    if (!key) continue;
    const prev = next.extras[key];
    const dates = [...(prev?.dates ?? []).filter((d) => d !== trip.today), trip.today].slice(-12);
    next.extras[key] = { name: prev?.name ?? x.name.trim(), dates };
    if (x.product) keep(`extra:${key}`, x.product);
  }
  next.picks[trip.store] = picks;
  next.trips = [...next.trips, { at: trip.today, store: trip.store, items: trip.bought.length + trip.extras.length, total: trip.total, week: trip.week }].slice(-20);
  return next;
}
