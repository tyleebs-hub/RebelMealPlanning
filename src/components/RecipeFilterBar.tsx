"use client";

import { Icon } from "@/components/Icon";
import {
  EMPTY_FILTERS,
  MEAL_TYPES,
  TIME_OPTIONS,
  type RecipeFilters,
} from "@/lib/recipe-filter";

// Shared filter controls for the recipe library and the slot picker. The chips
// are one swipeable row on phones so they never push the results down.

function Chip({ on, onClick, children }: { on: boolean; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" onClick={onClick} aria-pressed={on} className="chip">
      {children}
    </button>
  );
}

export function RecipeFilterBar({
  filters,
  onChange,
  resultCount,
  placeholder = "Search recipes",
  home = EMPTY_FILTERS,
  hideMeals = false,
}: {
  filters: RecipeFilters;
  onChange: (f: RecipeFilters) => void;
  resultCount?: number;
  placeholder?: string;
  home?: RecipeFilters; // what "Clear filters" returns to (a picker starts on its meal)
  hideMeals?: boolean; // a slot's picker already knows its meal
}) {
  const changed = JSON.stringify(filters) !== JSON.stringify(home);
  const set = (patch: Partial<RecipeFilters>) => onChange({ ...filters, ...patch });

  const toggleMeal = (m: (typeof MEAL_TYPES)[number]) =>
    set({
      meals: filters.meals.includes(m)
        ? filters.meals.filter((x) => x !== m)
        : [...filters.meals, m],
    });

  return (
    <div className="flex flex-col gap-3">
      <div className="relative">
        <Icon name="search" size={18} className="pointer-events-none absolute left-3.5 top-1/2 -translate-y-1/2 text-ink2" />
        <input
          type="search"
          value={filters.q}
          onChange={(e) => set({ q: e.target.value })}
          placeholder={placeholder}
          aria-label={placeholder}
          className="field !pl-10"
        />
      </div>

      <div className="no-scrollbar -mx-5 flex gap-1.5 overflow-x-auto px-5 py-0.5 sm:mx-0 sm:flex-wrap sm:px-0">
        <Chip on={filters.cooked} onClick={() => set({ cooked: !filters.cooked })}>Made before</Chip>
        {!hideMeals && MEAL_TYPES.map((m) => (
          <Chip key={m} on={filters.meals.includes(m)} onClick={() => toggleMeal(m)}>
            {m[0].toUpperCase() + m.slice(1)}
          </Chip>
        ))}
        {TIME_OPTIONS.map((t) => (
          <Chip
            key={t.value}
            on={filters.maxTime === t.value}
            onClick={() => set({ maxTime: filters.maxTime === t.value ? null : t.value })}
          >
            {t.label}
          </Chip>
        ))}
        <Chip on={filters.kids} onClick={() => set({ kids: !filters.kids })}>Kid-friendly</Chip>
        <Chip on={filters.reheats} onClick={() => set({ reheats: !filters.reheats })}>Reheats well</Chip>
      </div>

      {(typeof resultCount === "number" || changed) && (
        <div className="flex items-baseline gap-3 text-sm text-ink2">
          {typeof resultCount === "number" && (
            <span>{resultCount.toLocaleString("en-US")} {resultCount === 1 ? "recipe" : "recipes"}</span>
          )}
          {changed && (
            <button type="button" onClick={() => onChange(home)} className="link">Clear filters</button>
          )}
        </div>
      )}
    </div>
  );
}
