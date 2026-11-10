"use server";

import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { currentSession } from "@/lib/session";
import { recipeCost } from "@/lib/cost";
import { normalizeKey } from "@/lib/grocery";
import { canonicalItem } from "@/lib/ingredient-canon";
import type { Ingredient, Recipe } from "@/lib/types";

export type RecipePreview = {
  recipe: Recipe;
  ingredients: Ingredient[];
  steps: string[];
  rating: { avg: number; count: number } | null;
  costPerServing: number | null; // base batch cost / base servings
  unpriced: number; // ingredient lines with a quantity but no price
};

// Everything the preview sheet shows for one library recipe, scoped to the
// caller's household. Prices are looked up only for this recipe's keys.
export async function recipePreview(
  recipeId: string,
): Promise<{ ok: true; preview: RecipePreview } | { ok: false; error: string }> {
  const session = await currentSession();
  if (!session) return { ok: false, error: "Not signed in." };
  const sb = getSupabaseAdmin();

  const [{ data: recipe }, { data: ings }, { data: steps }, { data: ratings }] = await Promise.all([
    sb.from("recipes").select("*").eq("id", recipeId).maybeSingle(),
    sb.from("ingredients").select("*").eq("recipe_id", recipeId).order("sort_order"),
    sb.from("steps").select("body").eq("recipe_id", recipeId).order("sort_order"),
    sb.from("ratings").select("stars").eq("recipe_id", recipeId),
  ]);
  const r = recipe as Recipe | null;
  if (!r || r.household_id !== session.household) return { ok: false, error: "Recipe not found." };

  const ingredients = (ings ?? []) as Ingredient[];
  let costPerServing: number | null = null;
  let unpriced = 0;
  if (r.flat_cost != null) {
    costPerServing = r.flat_cost / Math.max(1, r.base_servings);
  } else if (ingredients.length) {
    const keys = [...new Set(ingredients.map((i) => normalizeKey(canonicalItem(i.item), i.unit ?? "")))];
    const { data: priceRows } = await sb
      .from("ingredient_prices")
      .select("item_key,unit_price")
      .eq("household_id", session.household)
      .in("item_key", keys);
    const prices = new Map(((priceRows ?? []) as { item_key: string; unit_price: number }[]).map((p) => [p.item_key, p.unit_price]));
    const rc = recipeCost(ingredients, prices);
    unpriced = rc.unpriced;
    if (rc.cost > 0) costPerServing = rc.cost / Math.max(1, r.base_servings);
  }

  const stars = ((ratings ?? []) as { stars: number }[]).map((x) => x.stars);
  return {
    ok: true,
    preview: {
      recipe: r,
      ingredients,
      steps: ((steps ?? []) as { body: string }[]).map((s) => s.body).filter(Boolean),
      rating: stars.length ? { avg: stars.reduce((a, b) => a + b, 0) / stars.length, count: stars.length } : null,
      costPerServing,
      unpriced,
    },
  };
}
