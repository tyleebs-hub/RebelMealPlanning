import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { dateForDay, type Day } from "@/lib/week";

export type CookedRecipe = {
  id: string;
  title: string;
  image_path: string | null;
  total_min: number | null;
  times: number;
  lastMade: string | null; // YYYY-MM-DD
};

// Every recipe this household has put on a week, most-cooked first. The basis
// for "your regulars" in the picker and "made N times" in the library.
export async function loadCookHistory(household: string): Promise<CookedRecipe[]> {
  const { data, error } = await getSupabaseAdmin()
    .from("cook_events")
    .select("day,week:weeks!inner(household_id,start_date),recipe:recipes!inner(id,title,image_path,total_min)")
    .eq("week.household_id", household);
  if (error) throw new Error(`Loading cook history failed: ${error.message}`);

  type Row = { day: Day | null; week: { start_date: string }; recipe: Omit<CookedRecipe, "times" | "lastMade"> };
  const byId = new Map<string, CookedRecipe>();
  for (const r of (data ?? []) as unknown as Row[]) {
    const made = r.day ? dateForDay(r.week.start_date, r.day) : r.week.start_date;
    const e = byId.get(r.recipe.id) ?? { ...r.recipe, times: 0, lastMade: null };
    e.times++;
    if (!e.lastMade || made > e.lastMade) e.lastMade = made;
    byId.set(r.recipe.id, e);
  }
  return [...byId.values()].sort((a, b) => b.times - a.times || (b.lastMade ?? "").localeCompare(a.lastMade ?? ""));
}
