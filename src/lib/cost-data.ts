import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { PriceMap } from "@/lib/cost";
import { normalizeKey } from "@/lib/grocery";
import { canonicalItem } from "@/lib/ingredient-canon";

export async function loadPrices(householdId: string): Promise<PriceMap> {
  const sb = getSupabaseAdmin();
  const map: PriceMap = new Map();
  for (let from = 0; ; from += 1000) {
    const { data } = await sb
      .from("ingredient_prices")
      .select("item_key,unit_price")
      .eq("household_id", householdId)
      .order("item_key")
      .range(from, from + 999);
    const batch = (data ?? []) as { item_key: string; unit_price: number }[];
    for (const r of batch) map.set(r.item_key, Number(r.unit_price));
    if (batch.length < 1000) break;
  }
  return map;
}

// Prices for just these catalog keys. The whole catalog is thousands of rows;
// a week or a recipe needs a few dozen.
export async function loadPricesByKey(householdId: string, allKeys: string[]): Promise<PriceMap> {
  // Quotes and backslashes can't go in a key filter; such keys are never priced.
  const keys = [...new Set(allKeys)].filter((k) => !/["\\]/.test(k));
  const sb = getSupabaseAdmin();
  const map: PriceMap = new Map();
  const chunks: string[][] = [];
  for (let i = 0; i < keys.length; i += 80) chunks.push(keys.slice(i, i + 80));
  const results = await Promise.all(
    chunks.map((c) => sb.from("ingredient_prices").select("item_key,unit_price").eq("household_id", householdId).in("item_key", c)),
  );
  if (results.some((r) => r.error)) return loadPrices(householdId); // a key the filter can't express
  for (const r of results) {
    for (const row of (r.data ?? []) as { item_key: string; unit_price: number }[]) map.set(row.item_key, Number(row.unit_price));
  }
  return map;
}

// Prices for costing these ingredients as written (see recipeCost).
export function loadPricesFor(householdId: string, ings: { item: string; unit: string | null }[]): Promise<PriceMap> {
  return loadPricesByKey(householdId, ings.map((i) => normalizeKey(canonicalItem(i.item), i.unit ?? "")));
}

export type Budgets = { dinner: number; lunch: number };

export async function loadBudgets(householdId: string): Promise<Budgets> {
  const sb = getSupabaseAdmin();
  const { data } = await sb
    .from("app_settings")
    .select("key,value")
    .eq("household_id", householdId)
    .in("key", ["weekly_dinner_budget", "weekly_lunch_budget"]);
  const get = (k: string, fallback: number) => {
    const v = (data ?? []).find((r) => r.key === k)?.value;
    const n = v == null ? NaN : Number(v);
    return Number.isFinite(n) ? n : fallback;
  };
  return { dinner: get("weekly_dinner_budget", 150), lunch: get("weekly_lunch_budget", 60) };
}
