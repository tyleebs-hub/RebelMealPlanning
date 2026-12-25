"use server";

import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { currentSession } from "@/lib/session";
import type { CookRecipe } from "@/lib/cooking";

// The recipes on the cooking screen, in full, for the caller's household only.
// An id that isn't theirs (or was deleted) simply isn't in the answer.
export async function cookRecipes(ids: string[]): Promise<{ ok: true; recipes: CookRecipe[] } | { ok: false }> {
  const session = await currentSession();
  if (!session) return { ok: false };
  const want = [...new Set(ids)].filter((id) => /^[0-9a-f-]{36}$/i.test(id)).slice(0, 3);
  if (!want.length) return { ok: true, recipes: [] };
  const sb = getSupabaseAdmin();
  const [{ data: recs }, { data: ings }, { data: steps }] = await Promise.all([
    sb.from("recipes").select("id,title,base_servings,household_id").in("id", want).eq("household_id", session.household),
    sb.from("ingredients").select("id,recipe_id,qty,unit,item,raw_text,is_pantry_staple").in("recipe_id", want).order("sort_order"),
    sb.from("steps").select("recipe_id,body").in("recipe_id", want).order("sort_order"),
  ]);
  const recipes = ((recs ?? []) as { id: string; title: string; base_servings: number }[]).map((r) => ({
    id: r.id,
    title: r.title,
    base_servings: r.base_servings,
    ingredients: ((ings ?? []) as (CookRecipe["ingredients"][number] & { recipe_id: string })[])
      .filter((i) => i.recipe_id === r.id)
      .map(({ id, qty, unit, item, raw_text, is_pantry_staple }) => ({ id, qty, unit, item, raw_text, is_pantry_staple })),
    steps: ((steps ?? []) as { recipe_id: string; body: string | null }[]).filter((s) => s.recipe_id === r.id && s.body).map((s) => s.body!),
  }));
  return { ok: true, recipes };
}
