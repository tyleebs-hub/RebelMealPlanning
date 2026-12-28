// How many of a product to buy for the amount a week of recipes needs.
// "2 lb ground beef" and a 1 lb package -> 2. "3 onions" and a 3 lb bag -> 1.

import type { Need, Product } from "./types";

const OZ: Record<string, number> = { oz: 1, ounce: 1, ounces: 1, lb: 16, lbs: 16, pound: 16, pounds: 16, g: 0.035274, gram: 0.035274, grams: 0.035274, kg: 35.274 };
// fluid ounces
const FLOZ: Record<string, number> = {
  "fl oz": 1, floz: 1, tsp: 1 / 6, tbsp: 0.5, cup: 8, cups: 8, pt: 16, pint: 16, pints: 16, qt: 32, quart: 32, quarts: 32,
  gal: 128, gallon: 128, gallons: 128, ml: 0.033814, l: 33.814, liter: 33.814, liters: 33.814,
};
const COUNT = /^(ct|count|pk|pack|each|ea|pc|pcs|pieces?|cans?|bunch|bunches|heads?|cloves?|stalks?|ears?|slices?|sticks?|loaf|loaves|rolls?|bags?)$/;

export type Size = { kind: "wt" | "vol" | "count"; amount: number };

// "16 oz", "1.5 lb", "12 fl oz", "1 gal", "12 ct", "2 lb bag", "6 x 12 fl oz", "1/2 gal", "each"
export function parseSize(text: string | null | undefined): Size | null {
  if (!text) return null;
  const t = text.toLowerCase().replace(/,/g, "").trim();
  if (/^(each|ea|1 each|per each)$/.test(t)) return { kind: "count", amount: 1 };
  const m = t.match(/(?:(\d+(?:\.\d+)?)\s*(?:x|×)\s*)?(\d+\s*\/\s*\d+|\d+(?:\.\d+)?)\s*-?\s*(fl\.?\s?oz\.?|[a-z]+)/);
  if (!m) return null;
  const mult = m[1] ? parseFloat(m[1]) : 1;
  const n = /\//.test(m[2]) ? Number(m[2].split("/")[0]) / Number(m[2].split("/")[1]) : parseFloat(m[2]);
  const u = m[3].replace(/\./g, "").replace(/^fl\s?oz$/, "fl oz");
  if (!Number.isFinite(n) || n <= 0) return null;
  if (u === "dozen" || u === "doz") return { kind: "count", amount: n * 12 * mult };
  if (u in FLOZ) return { kind: "vol", amount: n * FLOZ[u] * mult };
  if (u in OZ) return { kind: "wt", amount: n * OZ[u] * mult };
  if (COUNT.test(u)) return { kind: "count", amount: n * mult };
  return null;
}

// The list's own amount in the same terms.
function needSize(need: Need): Size | null {
  if (need.qty == null || need.qty <= 0) return null;
  const u = (need.unit ?? "").toLowerCase().trim();
  if (!u) return { kind: "count", amount: need.qty };
  if (u in OZ) return { kind: "wt", amount: need.qty * OZ[u] };
  if (u in FLOZ) return { kind: "vol", amount: need.qty * FLOZ[u] };
  if (COUNT.test(u)) return { kind: "count", amount: need.qty };
  return null;
}

// Things counted in a recipe but sold by weight, and roughly what one weighs (oz).
const EACH_OZ: [RegExp, number][] = [
  [/\bsweet potato/, 10], [/\bonion/, 8], [/\bpotato/, 7], [/\bcarrot/, 2.5], [/\btomato/, 5], [/\bapple/, 6.5],
  [/\blemon/, 4], [/\blime/, 2.5], [/\bjalape/, 0.6], [/\bbell pepper|\bpeppers?\b/, 6], [/\bzucchini/, 7], [/\bbanana/, 4.5],
  [/\bchicken breast/, 8], [/\bchicken thigh/, 4.5], [/\bgarlic/, 0.18], [/\bavocado/, 6], [/\bcucumber/, 10],
];
const SMALL = /\b(cherry|grape|baby|mini|green onion|scallion|pearl)\b/;
const eachOz = (name: string) => (SMALL.test(name.toLowerCase()) ? null : (EACH_OZ.find(([re]) => re.test(name.toLowerCase()))?.[1] ?? null));

const LIQUID = /\b(broth|stock|milk|cream|half & half|juice|water|wine|vinegar|oil|sauce|buttermilk)\b/i;

export type Buy = { count: number; sure: boolean }; // sure = worked out from the sizes, not a guess of 1

export function howMany(need: Need, product: Product): Buy {
  const want = needSize(need);
  const size = parseSize(product.size);
  if (!want) return { count: 1, sure: false };
  // Parts of a thing sold whole: a head of garlic is about ten cloves, a bunch
  // of celery about eight stalks. "6 cloves" is one head, not six.
  const u = need.unit ?? "";
  const part = /^cloves?$/i.test(u) ? 10 : /^(stalks?|ribs?)$/i.test(u) ? 8 : /^(sprigs?|leaves|leaf)$/i.test(u) ? 20 : 0;
  // Sold by the bunch: one covers what a week of recipes asks for.
  if (/\bbunch\b/i.test(product.size ?? "") && !/^bunch(es)?$/i.test(u)) return { count: 1, sure: true };
  if (part && !product.byWeight && (!size || size.kind === "count")) return { count: Math.max(1, Math.ceil(need.qty! / part)), sure: true };

  // Sold by the pound: the count is pounds.
  if (product.byWeight) {
    const halves = (oz: number) => Math.max(0.5, Math.ceil((oz / 16) * 2) / 2);
    if (want.kind === "wt") return { count: halves(want.amount), sure: true };
    const each = want.kind === "count" ? eachOz(need.name) : null;
    if (each) return { count: halves(want.amount * each), sure: true };
    // a few spoonfuls of something sold by the pound (ginger): the least you can buy
    return { count: want.kind === "vol" && want.amount <= 4 ? 0.5 : 1, sure: false };
  }
  if (!size) return { count: want.kind === "count" && !need.unit ? Math.max(1, Math.ceil(want.amount)) : 1, sure: false };

  // a hair over one package isn't worth a second: a 14 oz package covers a pound
  const packs = (amount: number) => Math.max(1, Math.ceil(amount / size.amount - 0.15));
  if (want.kind === "vol" && size.kind === "wt" && LIQUID.test(`${need.name} ${product.name}`)) return { count: packs(want.amount), sure: true };
  if (want.kind === size.kind) {
    // "3 cans" against a "15 oz" can never gets here; "3 cans" against "4 ct" does
    return { count: packs(want.amount), sure: true };
  }
  // "3 onions" against a 3 lb bag
  if (want.kind === "count" && size.kind === "wt" && !need.unit) {
    const each = eachOz(need.name);
    if (each) return { count: packs(want.amount * each), sure: true };
  }
  // "3 cans of beans" against a 15 oz can: three of them ("Green chiles, 4.5 oz can" x 2 as well)
  if (want.kind === "count" && (need.unit ? /^(cans?|jars?|bottles?|packages?|bags?|boxes?)$/.test(need.unit.toLowerCase()) : /\b(can|jar|bottle|package|box)\b/i.test(need.name))) {
    return { count: Math.max(1, Math.ceil(want.amount)), sure: true };
  }
  // A cup of something sold by weight (flour, cheese, rice): one package nearly always covers it.
  return { count: 1, sure: false };
}

export const lineTotal = (p: Product, count: number) => (p.price != null ? Math.round(p.price * count * 100) / 100 : null);
