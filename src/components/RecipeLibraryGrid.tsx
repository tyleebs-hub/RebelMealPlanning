"use client";

import Link from "next/link";
import { useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import type { Recipe } from "@/lib/types";
import { MealTypeChips, RecipeBadges, TimeLine } from "@/components/recipe-meta";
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
  };
}

function paramsFrom(f: RecipeFilters, limit: number): string {
  const sp = new URLSearchParams();
  if (f.q) sp.set("q", f.q);
  if (f.meals.length) sp.set("meals", f.meals.join(","));
  if (f.maxTime != null) sp.set("time", String(f.maxTime));
  if (f.kids) sp.set("kids", "1");
  if (f.reheats) sp.set("reheats", "1");
  if (limit > PAGE_SIZE) sp.set("n", String(limit));
  const s = sp.toString();
  return s ? `?${s}` : "";
}

export function RecipeLibraryGrid({ recipes, tz }: { recipes: Recipe[]; tz: string }) {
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

  const shown = useMemo(
    () => recipes.filter((r) => matchesFilters(r, filters)),
    [recipes, filters],
  );

  const visible = shown.slice(0, limit);

  return (
    <>
      <div className="mb-5">
        <RecipeFilterBar filters={filters} onChange={changeFilters} resultCount={shown.length} />
      </div>

      {shown.length === 0 ? (
        <p className="rounded-xl border border-[var(--rule)] bg-[var(--card)] p-5 text-sm text-[var(--ink2)]">
          No recipes match these filters.
        </p>
      ) : (
        <ul className="grid gap-4 [grid-template-columns:repeat(auto-fill,minmax(180px,1fr))]">
          {visible.map((r) => (
            <li key={r.id} className="relative">
              <div className="absolute right-2 top-2 z-10">
                <QuickAddButton recipeId={r.id} recipeTitle={r.title} tz={tz} />
              </div>
              <Link
                href={`/recipes/${r.id}`}
                onClick={rememberPlace}
                className="block h-full overflow-hidden rounded-xl border border-[var(--rule)] bg-[var(--card)] transition-colors hover:border-[var(--ink2)]"
              >
                <DishArt imageUrl={publicImageUrl(r.image_path)} title={r.title} hue={hueForRecipe(r.id)} />
                <div className="p-4">
                  <h2 className="font-display text-lg leading-tight">{r.title}</h2>
                  <div className="mt-2">
                    <MealTypeChips types={r.meal_types} />
                  </div>
                  <div className="mt-2">
                    <TimeLine recipe={r} />
                  </div>
                  <div className="mt-3">
                    <RecipeBadges recipe={r} />
                  </div>
                </div>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {shown.length > limit && (
        <div className="mt-6 flex flex-col items-center gap-2">
          <button
            type="button"
            onClick={() => setLimit((n) => n + PAGE_SIZE)}
            className="rounded-lg border border-[var(--rule)] bg-[var(--card)] px-4 py-2 text-sm font-medium hover:border-[var(--ink2)]"
          >
            Show more
          </button>
          <span className="font-mono text-[11px] text-[var(--ink2)]">
            Showing {visible.length} of {shown.length}
          </span>
        </div>
      )}
    </>
  );
}
