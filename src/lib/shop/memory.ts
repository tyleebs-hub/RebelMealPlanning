// What the household has bought before, and what the shop screen learns from it.
// Pure: reading and saving it lives in memory-data.ts.
//
// Three things are remembered, all per household:
//  - picks: for each thing on a list, the product chosen at each store ("your usual")
//  - skips: how often a line was left out because it was already in the kitchen
//  - extras: things added by hand that no recipe asked for (milk, bananas), and when

import type { Product, StoreId } from "./types";

export type Pick = { id: string; name: string; size?: string | null; brand?: string | null; price?: number | null; image?: string | null; byWeight?: boolean; n: number; at: string; chosen?: boolean };
export type Extra = { name: string; dates: string[] }; // ISO dates it was bought, newest last, at most 12
export type Trip = { at: string; store: StoreId; items: number; total: number | null; week: string };

export type ShopMemory = {
  v: 1;
  picks: Partial<Record<StoreId, Record<string, Pick>>>;
  // bought/left per list line, so "you usually have this" needs both sides
  seen: Record<string, { bought: number; left: number; week?: string }>;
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

// A list line is remembered by what it is, not how much: "ground beef|oz" one
// week and "ground beef|lb" the next are the same thing to buy.
export const memKey = (key: string) => (key.startsWith("extra:") ? key : key.split("|")[0]);

// "Your usual" has to be earned: picked by hand, or bought twice running. One
// send of a product the app guessed doesn't make it a habit.
export function usual(m: ShopMemory, store: StoreId, key: string): Pick | null {
  const p = m.picks[store]?.[memKey(key)];
  return p && (p.chosen || p.n >= 2) ? p : null;
}

// Left off the last few lists more often than bought: it's usually in the kitchen.
export function usuallyHave(m: ShopMemory, key: string): boolean {
  const s = m.seen[memKey(key)];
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

export type Bought = { key: string; product: Product; count: number; chosen?: boolean };

// Fold a trip into memory. Sending again in the same week (a few things
// forgotten) is the same trip: nothing is counted twice.
//  - left: only lines the shopper said they have, never ones left out for them
//  - extras: only ones that had a product, so they were really bought
export function remember(
  m: ShopMemory,
  trip: { store: StoreId; today: string; week: string; bought: Bought[]; left: string[]; extras: { name: string; product?: Product | null; chosen?: boolean }[]; total: number | null },
): ShopMemory {
  const next: ShopMemory = { ...m, picks: { ...m.picks }, seen: { ...m.seen }, extras: { ...m.extras }, trips: [...m.trips], store: trip.store };
  const picks = { ...(next.picks[trip.store] ?? {}) };
  const again = m.trips.some((t) => t.week === trip.week && t.store === trip.store);
  const keep = (key: string, p: Product, chosen?: boolean) => {
    const prev = picks[key];
    const same = prev?.id === p.id;
    // a guess never replaces a real usual (it may only be standing in for it today)
    if (prev && !same && !chosen && (prev.chosen || prev.n >= 2)) return;
    picks[key] = {
      id: p.id, name: p.name, size: p.size, brand: p.brand, price: p.price, image: p.image, byWeight: p.byWeight,
      n: same ? prev.n + (again ? 0 : 1) : 1, at: trip.today, chosen: chosen || (same && prev.chosen) || undefined,
    };
  };
  const count = (key: string, bought: boolean) => {
    const s = next.seen[key] ?? { bought: 0, left: 0 };
    if (s.week === trip.week) return;
    // recent trips count for more: old habits fade
    next.seen[key] = bought
      ? { bought: Math.min(6, s.bought + 1), left: Math.max(0, s.left - 1), week: trip.week }
      : { bought: Math.max(0, s.bought - 1), left: Math.min(6, s.left + 1), week: trip.week };
  };
  for (const b of trip.bought) {
    keep(memKey(b.key), b.product, b.chosen);
    count(memKey(b.key), true);
  }
  for (const key of trip.left) count(memKey(key), false);
  let extras = 0;
  for (const x of trip.extras) {
    const key = extraKey(x.name);
    if (!key || !x.product) continue;
    extras++;
    const prev = next.extras[key];
    const dates = [...(prev?.dates ?? []).filter((d) => d !== trip.today), trip.today].slice(-12);
    next.extras[key] = { name: prev?.name ?? x.name.trim(), dates };
    keep(`extra:${key}`, x.product, true);
  }
  next.picks[trip.store] = picks;
  const entry: Trip = { at: trip.today, store: trip.store, items: trip.bought.length + extras, total: trip.total, week: trip.week };
  next.trips = [...next.trips.filter((t) => !(t.week === trip.week && t.store === trip.store)), entry].slice(-20);
  return next;
}
