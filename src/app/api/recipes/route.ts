import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { currentHousehold } from "@/lib/session";
import { loadCookHistory } from "@/lib/cook-history";

export const dynamic = "force-dynamic";

// The household's whole recipe list, slimmed down for the "add a meal" search.
// Fetched once when that sheet first opens, so the week page itself (and every
// tap on it) doesn't carry thousands of recipes.
export async function GET() {
  const household = await currentHousehold();
  if (!household) return NextResponse.json({ error: "Not signed in" }, { status: 401 });

  const sb = getSupabaseAdmin();
  const page = (from: number) =>
    sb
      .from("recipes")
      .select("id,title,meal_types,is_component,total_min,kids_like,reheats_well")
      .eq("household_id", household)
      .order("title")
      .range(from, from + 999);
  const [{ count }, history] = await Promise.all([
    sb.from("recipes").select("id", { count: "exact", head: true }).eq("household_id", household),
    loadCookHistory(household),
  ]);
  const pages = await Promise.all(Array.from({ length: Math.ceil((count ?? 0) / 1000) }, (_, i) => page(i * 1000)));
  const times = new Map(history.map((h) => [h.id, h.times]));

  type Row = { id: string; title: string; meal_types: string[]; is_component: boolean; total_min: number | null; kids_like: boolean; reheats_well: boolean };
  const recipes = pages.flatMap((p) => (p.data ?? []) as Row[]).map((r) => ({
    id: r.id,
    title: r.title,
    meal_types: r.meal_types,
    isComponent: r.is_component,
    total_min: r.total_min,
    kids_like: r.kids_like,
    reheats_well: r.reheats_well,
    timesCooked: times.get(r.id) ?? 0,
  }));
  return NextResponse.json(recipes, { headers: { "Cache-Control": "private, max-age=60" } });
}
