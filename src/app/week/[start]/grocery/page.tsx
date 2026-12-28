import Link from "next/link";
import { redirect } from "next/navigation";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { loadWeek } from "@/lib/week-data";
import { addDaysIso, dayIndex, dayLabel, formatWeekRange, isWeekStart, weekStartOfToday, tzFor, type Day } from "@/lib/week";
import { listPriceKeys, type GroceryIngredient } from "@/lib/grocery";
import { loadPricesByKey } from "@/lib/cost-data";
import { GroceryList } from "@/components/week/GroceryList";
import { Icon } from "@/components/Icon";
import { currentHousehold } from "@/lib/session";

export const dynamic = "force-dynamic";

export default async function GroceryPage({ params }: { params: Promise<{ start: string }> }) {
  const { start } = await params;
  const household = (await currentHousehold()) ?? "leber";
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !isWeekStart(start)) {
    redirect(`/week/${weekStartOfToday(tzFor(household))}/grocery`);
  }

  const { weekId, cookEvents } = await loadWeek(start, household);
  const sb = getSupabaseAdmin();

  const recipeIds = [...new Set(cookEvents.map((c) => c.recipe_id))];
  const ingredientsByRecipe: Record<string, GroceryIngredient[]> = {};
  if (recipeIds.length > 0) {
    const { data } = await sb
      .from("ingredients")
      .select("recipe_id,qty,unit,item,aisle,is_pantry_staple")
      .in("recipe_id", recipeIds)
      .order("sort_order");
    for (const ing of (data ?? []) as GroceryIngredient[]) {
      (ingredientsByRecipe[ing.recipe_id] ??= []).push(ing);
    }
  }

  const { data: checkData } = await sb
    .from("grocery_checks")
    .select("item_key,checked")
    .eq("week_id", weekId);
  const initialChecks: Record<string, boolean> = {};
  for (const c of (checkData ?? []) as { item_key: string; checked: boolean }[]) {
    initialChecks[c.item_key] = c.checked;
  }

  const priceMap = await loadPricesByKey(household, listPriceKeys(Object.values(ingredientsByRecipe).flat()));
  const initialPrices: Record<string, number> = Object.fromEntries(priceMap);

  const events = [...cookEvents]
    .sort((a, b) => dayIndex(a.day as Day) - dayIndex(b.day as Day))
    .map((c) => ({
      id: c.id,
      recipe_id: c.recipe_id,
      multiplier: c.multiplier,
      title: c.recipe.title,
      kind: c.kind,
      day: c.day ? dayLabel(c.day as Day).slice(0, 3) : null,
      listed: (ingredientsByRecipe[c.recipe_id] ?? []).length > 0,
    }));

  return (
    <main className="mx-auto w-full max-w-5xl px-4 py-5 sm:py-8">
      <header className="flex items-center justify-between gap-2">
        <div>
          <p className="label">{formatWeekRange(start)}</p>
          <h1 className="page-title mt-0.5">Groceries</h1>
        </div>
        <div className="flex items-center">
          <Link href={`/week/${addDaysIso(start, -7)}/grocery`} className="icon-btn" aria-label="Previous week"><Icon name="left" /></Link>
          <Link href={`/week/${addDaysIso(start, 7)}/grocery`} className="icon-btn -mr-2" aria-label="Next week"><Icon name="right" /></Link>
        </div>
      </header>

      {household === "leber" && events.length > 0 && (
        <Link href={`/shop/${start}`} className="card mt-4 flex items-center justify-between gap-3 px-4 py-3">
          <span>
            <span className="block font-semibold">Order it instead</span>
            <span className="block text-sm text-ink2">Put this list in your Fred Meyer or Walmart cart.</span>
          </span>
          <Icon name="right" size={18} className="shrink-0 text-ink2" />
        </Link>
      )}

      {events.length === 0 ? (
        <div className="card mt-4 p-6 text-center">
          <p className="font-medium">Nothing to shop for yet</p>
          <p className="mt-1 text-sm text-ink2">Plan some meals and the list builds itself.</p>
          <Link href={`/week/${start}`} className="btn btn-primary mt-4">Plan this week</Link>
        </div>
      ) : (
        <GroceryList
          key={start}
          start={start}
          events={events}
          ingredientsByRecipe={ingredientsByRecipe}
          initialChecks={initialChecks}
          initialPrices={initialPrices}
        />
      )}
    </main>
  );
}
