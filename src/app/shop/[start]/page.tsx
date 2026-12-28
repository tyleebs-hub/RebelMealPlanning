import Link from "next/link";
import { notFound, redirect } from "next/navigation";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { loadWeek } from "@/lib/week-data";
import { formatWeekRange, isWeekStart, todayIso, tzFor, weekStartOfToday } from "@/lib/week";
import { buildGroceryList, qtyText, type GroceryIngredient, type GroceryLine } from "@/lib/grocery";
import { currentSession } from "@/lib/session";
import { Icon } from "@/components/Icon";
import { ShopScreen, type ShopProps } from "@/components/shop/ShopScreen";
import { krogerConfigured, krogerConnected, krogerStore } from "@/lib/shop/kroger";
import { extraKey, suggestExtras, usuallyHave } from "@/lib/shop/memory";
import { loadMemory, loadSent, sentKey } from "@/lib/shop/shop-data";
import type { Need, StoreId } from "@/lib/shop/types";

export const dynamic = "force-dynamic";
export const metadata = { title: "Shop" };

const FM_NOTE: Record<string, string> = {
  connected: "Fred Meyer is connected.",
  cancelled: "Fred Meyer sign-in was cancelled.",
  failed: "Fred Meyer sign-in didn't go through. Try again.",
};

const lastAt = (trips: { at: string }[]) => trips[trips.length - 1]?.at ?? "";

export default async function ShopPage({ params, searchParams }: { params: Promise<{ start: string }>; searchParams: Promise<{ fm?: string }> }) {
  const [{ start }, { fm }] = await Promise.all([params, searchParams]);
  const session = await currentSession();
  if (!session) redirect("/login");
  // Shopping is the Leber household's only.
  if (session.household !== "leber") notFound();
  const household = session.household;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !isWeekStart(start)) redirect(`/shop/${weekStartOfToday(tzFor(household))}`);

  const live = krogerConfigured();
  const main: StoreId = live ? "fredmeyer" : "sample";
  const sb = getSupabaseAdmin();
  const [{ weekId, cookEvents }, memory, walmart, sent, connected, where] = await Promise.all([
    loadWeek(start, household),
    loadMemory(household, main),
    loadMemory(household, "walmart"),
    loadSent(household),
    live ? krogerConnected(household) : false,
    live ? krogerStore(household) : null,
  ]);

  const recipeIds = [...new Set(cookEvents.map((c) => c.recipe_id))];
  const byRecipe: Record<string, GroceryIngredient[]> = {};
  const [ings, checks] = await Promise.all([
    recipeIds.length ? sb.from("ingredients").select("recipe_id,qty,unit,item,aisle,is_pantry_staple").in("recipe_id", recipeIds).order("sort_order") : { data: [] },
    sb.from("grocery_checks").select("item_key,checked").eq("week_id", weekId),
  ]);
  for (const ing of (ings.data ?? []) as GroceryIngredient[]) (byRecipe[ing.recipe_id] ??= []).push(ing);
  const got = new Set(((checks.data ?? []) as { item_key: string; checked: boolean }[]).filter((c) => c.checked).map((c) => c.item_key));

  const events = cookEvents.map((c) => ({ id: c.id, recipe_id: c.recipe_id, multiplier: c.multiplier, title: c.recipe.title }));
  const built = buildGroceryList(events, byRecipe, new Set(events.map((e) => e.id)));
  const need = (l: GroceryLine, staple: boolean): Need & { aisle: string; got: boolean } => ({
    key: l.key, name: l.name, qty: l.qty, unit: l.unit, amount: qtyText(l), from: l.from, staple, aisle: l.aisle, got: got.has(l.key),
  });
  const needs = [...built.groups.flatMap((g) => g.lines.map((l) => need(l, false))), ...built.staples.map((l) => need(l, true))];

  const today = todayIso(tzFor(household));
  const onList = new Set(needs.map((n) => extraKey(n.name)));
  const walmartPicks = walmart.picks.walmart ?? {};
  const side = (store: StoreId, m: typeof memory): ShopProps["sides"][number] => ({
    store,
    have: needs.filter((n) => usuallyHave(m, n.key)).map((n) => n.key),
    suggestions: suggestExtras(m, today, onList),
    sent: sent[sentKey(start, store)] ?? null,
    trips: m.trips.length,
    // Walmart: the product saved for a line, keyed by what the line is (not its amount)
    saved: store === "walmart" ? Object.fromEntries(Object.entries(walmartPicks).map(([k, p]) => [k, { id: p.id, name: p.name, url: `https://www.walmart.com/ip/${p.id}` }])) : {},
  });
  // Meals with nothing to shop from: a typed-in night, or a recipe with no ingredient list.
  const unlisted = events.filter((e) => !(byRecipe[e.recipe_id] ?? []).length).map((e) => e.title);

  return (
    <main className="mx-auto w-full max-w-2xl px-4 pb-40 pt-5 sm:pb-28 sm:pt-8">
      <header className="flex items-end justify-between gap-3">
        <div>
          <p className="label">{formatWeekRange(start)}</p>
          <h1 className="page-title mt-0.5">Shop</h1>
        </div>
        <Link href={`/week/${start}/grocery`} className="link pb-1 text-sm">Grocery list</Link>
      </header>

      {needs.length === 0 ? (
        <div className="card mt-4 p-6 text-center">
          <p className="font-medium">Nothing to shop for yet</p>
          <p className="mt-1 text-sm text-ink2">Plan some meals and the cart builds itself.</p>
          <Link href={`/week/${start}`} className="btn btn-primary mt-4"><Icon name="week" size={18} />Plan this week</Link>
        </div>
      ) : (
        <ShopScreen
          key={start}
          start={start}
          needs={needs}
          meals={events.length - unlisted.length}
          unlisted={[...new Set(unlisted)]}
          main={main}
          fredMeyer={{ live, connected, store: where }}
          note={fm ? (FM_NOTE[fm] ?? null) : null}
          first={lastAt(walmart.trips.filter((t) => t.store === "walmart")) > lastAt(memory.trips.filter((t) => t.store === main)) ? "walmart" : main}
          sides={[side(main, memory), side("walmart", walmart)]}
        />
      )}
    </main>
  );
}
