// Grocery list generation. See CLAUDE.md > Grocery list.
// Merge ingredients across selected cook events by canonical item|unit, scaling
// each by its cook event's multiplier. Group by aisle; pantry staples separate.

import { inferAisleAndStaple } from "@/lib/aisle";
import { canonicalItem } from "@/lib/ingredient-canon";

export type GroceryIngredient = {
  recipe_id: string;
  qty: number | null;
  unit: string | null;
  item: string;
  aisle: string | null;
  is_pantry_staple: boolean;
};

export type GroceryEvent = { id: string; recipe_id: string; multiplier: number; title?: string };

export type GroceryLine = {
  key: string; // item|unit, normalized
  item: string; // as the recipe wrote it (kept for the price catalog)
  name: string; // what to look for on the shelf
  unit: string | null;
  aisle: string;
  from: string[]; // the meals it's for
  qty: number | null; // summed known quantity (null if nothing was parseable)
  hasUnspecified: boolean; // some contributing lines had no quantity
};

export type GroceryGroup = { aisle: string; lines: GroceryLine[] };

// The order you walk a Walmart or Fred Meyer: produce at the door, bakery and
// meat around the edge, the middle aisles, then cold things last.
export const AISLE_ORDER = ["Produce", "Bakery", "Meat", "Pantry", "Dairy", "Frozen", "Other"];

// Recipe sub-headings ("MEAT FILLING:", "_Alfredo Sauce_", "Toppings") are
// stored as ingredient lines. They aren't things to buy.
export function isHeadingLine(ing: { item: string; qty: number | null }): boolean {
  const s = ing.item.trim();
  if (/^_.+_:?$/.test(s) || /:$/.test(s)) return true;
  if (ing.qty != null) return false;
  return /^(toppings?|garnish(es)?|for serving|to serve|optional|sauce|filling|dressing|marinade|glaze)$/i.test(s) || (s.length > 3 && s === s.toUpperCase() && /[A-Z]/.test(s));
}

const LEAD_PREP = new Set("chopped minced diced sliced cubed peeled halved quartered finely freshly thinly roughly coarsely packed uncooked pressed trimmed rinsed drained crushed mashed melted softened".split(" "));
const TAIL_PREP = new Set([...LEAD_PREP, ..."grated shredded divided optional and".split(" ")]);
const SIZE = /^\(\s*(\d+(?:\.\d+)?)[\s-]*(ounces?|oz|lbs?|pounds?|g|grams?)\.?\s*\)/i;

// A recipe line trimmed down to what you'd look for in the store:
// "garlic cloves -minced" -> "Garlic cloves", "basil pesto, homemade or
// store-bought" -> "Basil pesto". Display only; keys and prices use canonicalItem.
export function shopName(raw: string): string {
  const fallback = raw.trim();
  let s = fallback.replace(/[*_]+/g, " ").replace(/^[\s\-–•]+/, "").replace(/^optional(\s+for\s+\w+)?\s*:\s*/i, "");

  // A can or package size up front is worth keeping: "(14 ounce) cans ...".
  let size = "";
  const m = s.match(SIZE);
  if (m) {
    size = `${m[1]} ${/^(ounces?|oz)$/i.test(m[2]) ? "oz" : m[2].toLowerCase()}`;
    s = s.slice(m[0].length).trim();
    const pack = s.match(/^(can|jar|package|pkg|bag|box|bottle|container|carton)(?:e?s)?\b(?:\s+of)?\s*/i);
    if (pack) {
      size += ` ${pack[1].toLowerCase()}`;
      s = s.slice(pack[0].length);
    }
  }

  // Drop parentheticals, keeping the innermost text in case that's all there is.
  let inner = "";
  for (let prev = ""; prev !== s; ) {
    prev = s;
    s = s.replace(/\(([^()]*)\)/, (_, x: string) => { inner ||= x; return " "; });
  }
  s = s.replace(/\(.*$/, " ");

  const tidy = (x: string) => {
    let words = x
      .split(/,|;| -| – | — /)[0]
      .replace(/\b(for serving|for garnish|to garnish|for topping|to taste|to serve|plus more.*|such as.*|as needed|do not drain|if needed)\b.*/i, "")
      .trim()
      .split(/\s+/)
      .filter(Boolean);
    // "sliced or diced carrots" -> "carrots"; "grated parmesan" stays.
    while (words.length > 1 && (LEAD_PREP.has(words[0].toLowerCase()) || (/^(or|and)$/i.test(words[0])))) words = words.slice(1);
    while (words.length > 1 && TAIL_PREP.has(words[words.length - 1].toLowerCase())) words = words.slice(0, -1);
    return words.join(" ").replace(/[.:]+$/, "");
  };

  let out = tidy(s);
  if (!/[a-z]{3}/i.test(out) || LEAD_PREP.has(out.toLowerCase()) || /^(boneless|skinless|fresh|large|small|medium)$/i.test(out)) {
    out = [out, tidy(inner)].filter(Boolean).join(" ");
  }
  if (!/[a-z]{3}/i.test(out)) return fallback;
  out = out[0].toUpperCase() + out.slice(1);
  return size ? `${out}, ${size}` : out;
}

// Where it lives in the store. The aisle saved with a recipe is often a rough
// guess from import, so the item's own name gets the first say.
function aisleFor(ing: GroceryIngredient, name: string): { aisle: string; staple: boolean } {
  const guess = inferAisleAndStaple(name);
  return { aisle: guess.aisle ?? ing.aisle?.trim() ?? "Other", staple: ing.is_pantry_staple || guess.staple };
}

// Every catalog key a list built from these ingredients could ask for. The
// list re-expresses volumes and weights, so cover each unit it can land on.
export function listPriceKeys(ings: { item: string; unit: string | null }[]): string[] {
  const keys = new Set<string>();
  for (const ing of ings) {
    const canon = canonicalItem(ing.item.trim());
    const conv = unitConversion(ing.unit?.trim() || null);
    const units = conv?.cat === "vol" ? ["cups", "tbsp", "tsp"] : conv?.cat === "wt" ? ["lb", "oz"] : [ing.unit?.trim() || null];
    for (const u of units) keys.add(normalizeKey(canon, u));
  }
  return [...keys];
}

export function normalizeKey(item: string, unit: string | null): string {
  return `${item.trim().toLowerCase()}|${(unit ?? "").trim().toLowerCase()}`;
}

export function formatQty(n: number): string {
  const r = Math.round(n * 100) / 100;
  return Number.isInteger(r) ? String(r) : String(r);
}

// Cross-unit aggregation: same item, compatible units combine. Volume units all
// convert to cups; weight units to ounces. Count/each units (clove, can, "") only
// merge when identical. Lax by design — unknown units stay their own line.
const VOL_TO_CUPS: Record<string, number> = {
  tsp: 1 / 48, teaspoon: 1 / 48, teaspoons: 1 / 48,
  tbsp: 1 / 16, tbs: 1 / 16, tablespoon: 1 / 16, tablespoons: 1 / 16,
  cup: 1, cups: 1,
  "fl oz": 1 / 8, "fluid ounce": 1 / 8, "fluid ounces": 1 / 8,
  pint: 2, pints: 2, quart: 4, quarts: 4,
  ml: 0.00422675, milliliter: 0.00422675, milliliters: 0.00422675,
  l: 4.22675, liter: 4.22675, liters: 4.22675,
};
const WT_TO_OZ: Record<string, number> = {
  oz: 1, ounce: 1, ounces: 1,
  lb: 16, lbs: 16, pound: 16, pounds: 16,
  g: 0.035274, gram: 0.035274, grams: 0.035274,
  kg: 35.274, kilogram: 35.274, kilograms: 35.274,
};
function unitConversion(unit: string | null): { cat: "vol" | "wt"; factor: number } | null {
  if (!unit) return null;
  const u = unit.toLowerCase();
  if (u in VOL_TO_CUPS) return { cat: "vol", factor: VOL_TO_CUPS[u] };
  if (u in WT_TO_OZ) return { cat: "wt", factor: WT_TO_OZ[u] };
  return null;
}
const round2 = (n: number) => Math.round(n * 100) / 100;
function fmtVolume(cups: number): { qty: number; unit: string } {
  const tbsp = cups * 16;
  if (cups >= 0.75) return { qty: round2(cups), unit: "cups" };
  if (tbsp >= 1) return { qty: round2(tbsp), unit: "tbsp" };
  return { qty: round2(tbsp * 3), unit: "tsp" };
}
function fmtWeight(oz: number): { qty: number; unit: string } {
  if (oz >= 16) return { qty: round2(oz / 16), unit: "lb" };
  return { qty: round2(oz), unit: "oz" };
}

type Built = { groups: GroceryGroup[]; staples: GroceryLine[] };

export function buildGroceryList(
  events: GroceryEvent[],
  ingredientsByRecipe: Record<string, GroceryIngredient[]>,
  selectedIds: Set<string>,
): Built {
  type Acc = {
    key: string; canon: string; item: string; name: string; aisle: string; staple: boolean; from: string[];
    cat: "vol" | "wt" | "raw"; unit: string | null;
    cups: number; oz: number; qty: number | null; hasUnspecified: boolean;
  };
  const acc = new Map<string, Acc>();

  for (const ev of events) {
    if (!selectedIds.has(ev.id)) continue;
    for (const ing of ingredientsByRecipe[ev.recipe_id] ?? []) {
      if (isHeadingLine(ing)) continue;
      const item = ing.item.trim();
      let unit = ing.unit?.trim() || null;
      const scaled = ing.qty != null ? ing.qty * ev.multiplier : null;
      const conv = unitConversion(unit);
      let canon = canonicalItem(item);
      let name = shopName(item);
      // "6 garlic cloves" and "6 cloves garlic" are one thing to buy.
      if (!unit && /^garlic cloves?$/.test(canon)) [canon, unit, name] = ["garlic", "cloves", "Garlic"];
      const mergeKey = conv ? `${canon}|__${conv.cat}` : normalizeKey(canon, unit);
      let e = acc.get(mergeKey);
      if (!e) {
        e = {
          key: mergeKey, canon, item, name, ...aisleFor(ing, name), from: [],
          cat: conv?.cat ?? "raw", unit: conv ? null : unit, cups: 0, oz: 0, qty: null, hasUnspecified: false,
        };
        acc.set(mergeKey, e);
      }
      if (ev.title && !e.from.includes(ev.title)) e.from.push(ev.title);
      if (scaled == null) { e.hasUnspecified = true; continue; }
      if (conv?.cat === "vol") e.cups += scaled * conv.factor;
      else if (conv?.cat === "wt") e.oz += scaled * conv.factor;
      else e.qty = (e.qty ?? 0) + scaled;
    }
  }

  // "Parsley, to garnish" with no amount folds into a parsley line that has one.
  for (const e of [...acc.values()]) {
    if (e.cat !== "raw" || e.qty != null || e.unit) continue;
    const other = [...acc.values()].find((o) => o !== e && o.canon === e.canon && (o.cat !== "raw" || o.qty != null));
    if (!other) continue;
    other.hasUnspecified = true;
    for (const f of e.from) if (!other.from.includes(f)) other.from.push(f);
    acc.delete(e.key);
  }

  const finalize = (e: Acc): GroceryLine & { staple: boolean } => {
    let qty: number | null;
    let unit: string | null;
    let key: string;
    if (e.cat === "vol") {
      const f = fmtVolume(e.cups);
      qty = e.cups > 0 ? f.qty : null;
      unit = f.unit;
      key = normalizeKey(canonicalItem(e.item), unit);
    } else if (e.cat === "wt") {
      const f = fmtWeight(e.oz);
      qty = e.oz > 0 ? f.qty : null;
      unit = f.unit;
      key = normalizeKey(canonicalItem(e.item), unit);
    } else {
      qty = e.qty;
      unit = e.unit;
      key = e.key;
    }
    return { key, item: e.item, name: e.name, unit, aisle: e.aisle, from: e.from, qty, hasUnspecified: e.hasUnspecified, staple: e.staple };
  };

  const all = [...acc.values()].map(finalize);
  const staples = all.filter((l) => l.staple).sort((a, b) => a.name.localeCompare(b.name));
  const rest = all.filter((l) => !l.staple);

  const byAisle = new Map<string, GroceryLine[]>();
  for (const l of rest) {
    const arr = byAisle.get(l.aisle) ?? [];
    arr.push(l);
    byAisle.set(l.aisle, arr);
  }

  const groups: GroceryGroup[] = [];
  const seen = new Set<string>();
  for (const aisle of AISLE_ORDER) {
    const lines = byAisle.get(aisle);
    if (lines && lines.length) {
      groups.push({ aisle, lines: lines.sort((a, b) => a.name.localeCompare(b.name)) });
      seen.add(aisle);
    }
  }
  // any aisle not in the canonical order
  for (const [aisle, lines] of byAisle) {
    if (!seen.has(aisle)) {
      groups.push({ aisle, lines: lines.sort((a, b) => a.name.localeCompare(b.name)) });
    }
  }

  return { groups, staples };
}

const FRACTIONS: [number, string][] = [[0.25, "¼"], [1 / 3, "⅓"], [0.5, "½"], [2 / 3, "⅔"], [0.75, "¾"]];

// 5.33 -> "5⅓", 0.5 -> "½"; anything that isn't a kitchen fraction stays decimal.
export function friendlyQty(n: number): string {
  const whole = Math.floor(n + 0.02);
  const rest = n - whole;
  if (Math.abs(rest) < 0.02) return String(whole);
  const f = FRACTIONS.find(([v]) => Math.abs(rest - v) < 0.02);
  return f ? `${whole || ""}${f[1]}` : formatQty(n);
}

// "2 lb", "½ cup", or "" when the recipe gave no amount.
export function qtyText(l: GroceryLine): string {
  if (l.qty == null) return "";
  const unit = l.unit === "cups" && l.qty <= 1 ? "cup" : l.unit;
  return `${friendlyQty(l.qty)}${unit ? " " + unit : ""}${l.hasUnspecified ? " + more" : ""}`;
}

export function lineText(l: GroceryLine): string {
  const q = qtyText(l);
  return q ? `${l.name} (${q})` : l.name;
}

export function toPlainText(built: Built): string {
  const out: string[] = [];
  for (const g of built.groups) {
    out.push(g.aisle.toUpperCase());
    for (const l of g.lines) out.push(`- ${lineText(l)}`);
    out.push("");
  }
  if (built.staples.length) {
    out.push("PANTRY STAPLES (probably have)");
    for (const l of built.staples) out.push(`- ${lineText(l)}`);
  }
  return out.join("\n").trim();
}
