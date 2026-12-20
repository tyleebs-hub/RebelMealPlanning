"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Recipe } from "@/lib/types";
import { TileMeta } from "@/components/recipe-meta";
import { publicImageUrl } from "@/lib/storage";
import { DishArt } from "@/components/DishArt";
import { hueForRecipe } from "@/lib/hues";
import { RecipeFilterBar } from "@/components/RecipeFilterBar";
import { QuickAddButton } from "@/components/week/QuickAdd";
import { MEAL_TYPES, matchesFilters, type RecipeFilters } from "@/lib/recipe-filter";
import { RETURN_KEY } from "@/lib/library-return";
import type { MealType } from "@/lib/types";

// Render a page at a time so a 2,000-recipe library doesn't mount thousands of
// image cards at once.
const PAGE_SIZE = 60;

// Search, filters, and how far you've paged live in the URL (q, meals, time,
// kids, reheats, n), so leaving for a recipe and coming back restores them.
function filtersFromParams(sp: URLSearchParams): RecipeFilters {
  const time = Number(sp.get("time"));
  return {
    q: sp.get("q") ?? "",
    meals: (sp.get("meals") ?? "").split(",").filter((m): m is MealType => (MEAL_TYPES as string[]).includes(m)),
    maxTime: Number.isFinite(time) && time > 0 ? time : null,
    kids: sp.get("kids") === "1",
    reheats: sp.get("reheats") === "1",
    cooked: sp.get("cooked") === "1",
  };
}

function paramsFrom(f: RecipeFilters, limit: number): string {
  const sp = new URLSearchParams();
  if (f.q) sp.set("q", f.q);
  if (f.meals.length) sp.set("meals", f.meals.join(","));
  if (f.maxTime != null) sp.set("time", String(f.maxTime));
  if (f.kids) sp.set("kids", "1");
  if (f.reheats) sp.set("reheats", "1");
  if (f.cooked) sp.set("cooked", "1");
  if (limit > PAGE_SIZE) sp.set("n", String(limit));
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export function RecipeLibraryGrid({
  recipes,
  timesCooked,
  tz,
}: {
  recipes: Recipe[]; // A to Z
  timesCooked: Record<string, number>;
  tz: string;
}) {
  const searchParams = useSearchParams();
  const [filters, setFilters] = useState<RecipeFilters>(() => filtersFromParams(searchParams));
  const [limit, setLimit] = useState(() => Math.max(PAGE_SIZE, Number(searchParams.get("n")) || PAGE_SIZE));

  // A new filter set starts the list back at the first page.
  const changeFilters = (f: RecipeFilters) => {
    setFilters(f);
    setLimit(PAGE_SIZE);
  };

  // Mirror state into the URL without a navigation or server round-trip.
  useEffect(() => {
    const next = `${window.location.pathname}${paramsFrom(filters, limit)}`;
    if (next !== `${window.location.pathname}${window.location.search}`) window.history.replaceState(null, "", next);
  }, [filters, limit]);

  // Coming back from a recipe: return to where you were scrolled.
  useEffect(() => {
    try {
      const saved = JSON.parse(sessionStorage.getItem(RETURN_KEY) ?? "null") as { search: string; y: number } | null;
      if (!saved || saved.search !== window.location.search) return;
      const go = () => window.scrollTo(0, saved.y);
      requestAnimationFrame(go);
      setTimeout(go, 120); // again, in case navigation scrolled to the top after us
    } catch {
      // storage unavailable; nothing to restore
    }
  }, []);

  // Remember this exact view before opening a recipe.
  const rememberPlace = () => {
    try {
      sessionStorage.setItem(
        RETURN_KEY,
        JSON.stringify({ search: window.location.search, y: window.scrollY, url: window.location.pathname + window.location.search }),
      );
    } catch {
      // storage unavailable; the URL still restores filters
    }
  };

  // What this household actually makes comes first, most-made at the top;
  // everything else follows A to Z.
  const ordered = useMemo(
    () =>
      recipes
        .map((r) => ({ ...r, timesCooked: timesCooked[r.id] ?? 0 }))
        .sort((a, b) => b.timesCooked - a.timesCooked),
    [recipes, timesCooked],
  );
  const shown = useMemo(() => ordered.filter((r) => matchesFilters(r, filters)), [ordered, filters]);

  const visible = shown.slice(0, limit);

  return (
    <>
      <div className="mb-5">
        <RecipeFilterBar filters={filters} onChange={changeFilters} resultCount={shown.length} />
      </div>

      {shown.length === 0 ? (
        <div className="card p-6 text-center">
          <p className="font-medium">No recipes match</p>
          <p className="mt-1 text-sm text-ink2">Try a different word or clear a filter.</p>
        </div>
      ) : (
        <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3 sm:gap-4 lg:grid-cols-4">
          {visible.map((r) => (
            <li key={r.id} className="relative">
              <div className="absolute right-2 top-2 z-10">
                <QuickAddButton recipeId={r.id} recipeTitle={r.title} tz={tz} />
              </div>
              <Link
                href={`/recipes/${r.id}`}
                onClick={rememberPlace}
                className="card group block h-full overflow-hidden"
              >
                <DishArt imageUrl={publicImageUrl(r.image_path)} title={r.title} hue={hueForRecipe(r.id)} mealTypes={r.meal_types} />
                <div className="p-3 sm:p-4">
                  <h2 className="line-clamp-3 text-[0.9375rem] font-semibold leading-snug group-hover:text-go">{r.title}</h2>
                  <div className="mt-1">
                    <TileMeta recipe={r} timesCooked={r.timesCooked} />
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {shown.length > limit && (
        <div className="mt-8 flex flex-col items-center gap-2">
          <button type="button" onClick={() => setLimit((n) => n + PAGE_SIZE)} className="btn">Show more</button>
          <span className="text-sm text-ink2">
            {visible.length} of {shown.length.toLocaleString("en-US")}
          </span>
        </div>
      )}
    </>
  );
}
