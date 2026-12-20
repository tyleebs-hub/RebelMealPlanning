import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { Who } from "@/lib/auth";

export type RatingEntry = { who: Who; stars: number };

// Every household member's star rating for the given recipes.
export async function loadRatings(recipeIds: string[]): Promise<Map<string, RatingEntry[]>> {
  const out = new Map<string, RatingEntry[]>();
  if (recipeIds.length === 0) return out;
  const sb = getSupabaseAdmin();
  for (let i = 0; i < recipeIds.length; i += 150) {
    const { data, error } = await sb
      .from("ratings")
      .select("recipe_id,who,stars")
      .in("recipe_id", recipeIds.slice(i, i + 150));
    if (error) throw new Error(`Loading ratings failed: ${error.message}`);
    for (const r of (data ?? []) as { recipe_id: string; who: Who; stars: number }[]) {
      (out.get(r.recipe_id) ?? out.set(r.recipe_id, []).get(r.recipe_id)!).push({ who: r.who, stars: r.stars });
    }
  }
  return out;
}

// Average stars across everyone who rated, or null if nobody has.
export function averageStars(entries: RatingEntry[] | undefined): number | null {
  if (!entries?.length) return null;
  return entries.reduce((s, e) => s + e.stars, 0) / entries.length;
}

// Dinners cooked in the week starting `start` that this person hasn't rated yet.
// Typed-in nights ("Custom") are skipped: there's no recipe to rate.
export async function loadDinnersToRate(
  household: string,
  start: string,
  who: Who,
): Promise<{ id: string; title: string; image_path: string | null }[]> {
  const sb = getSupabaseAdmin();
  const { data, error } = await sb
    .from("cook_events")
    .select("week:weeks!inner(household_id,start_date),recipe:recipes!inner(id,title,image_path,source_name)")
    .eq("week.household_id", household)
    .eq("week.start_date", start)
    .eq("kind", "dinner");
  if (error) throw new Error(`Loading last week failed: ${error.message}`);
  type Row = { recipe: { id: string; title: string; image_path: string | null; source_name: string | null } };
  const dishes = new Map(
    ((data ?? []) as unknown as Row[]).filter((r) => r.recipe.source_name !== "Custom").map((r) => [r.recipe.id, r.recipe]),
  );
  if (dishes.size === 0) return [];
  const { data: rated } = await sb.from("ratings").select("recipe_id").eq("who", who).in("recipe_id", [...dishes.keys()]);
  for (const r of (rated ?? []) as { recipe_id: string }[]) dishes.delete(r.recipe_id);
  return [...dishes.values()];
}
