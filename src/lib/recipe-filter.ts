import type { MealType } from "@/lib/types";

// Shared recipe filtering for the library and the slot picker.

export type FilterableRecipe = {
  title: string;
  meal_types: MealType[];
  total_min: number | null;
  kids_like: boolean;
  reheats_well: boolean;
  timesCooked?: number;
};

export type RecipeFilters = {
  q: string;
  meals: MealType[]; // empty = any
  maxTime: number | null; // max total time (time to table), null = any
  kids: boolean;
  reheats: boolean;
  cooked: boolean; // only recipes this household has made
};

export const EMPTY_FILTERS: RecipeFilters = {
  q: "",
  meals: [],
  maxTime: null,
  kids: false,
  reheats: false,
  cooked: false,
};

export const MEAL_TYPES: MealType[] = [
  "breakfast", "lunch", "dinner", "snack", "drink", "dessert", "side",
];

export const TIME_OPTIONS: { label: string; value: number }[] = [
  { label: "15 min or less", value: 15 },
  { label: "30 min or less", value: 30 },
  { label: "45 min or less", value: 45 },
];

export function matchesFilters(
  r: FilterableRecipe,
  f: RecipeFilters,
  opts?: { untaggedAlways?: boolean },
): boolean {
  if (f.q && !r.title.toLowerCase().includes(f.q.trim().toLowerCase())) return false;
  if (f.meals.length > 0) {
    const hit =
      r.meal_types.some((m) => f.meals.includes(m)) ||
      Boolean(opts?.untaggedAlways && r.meal_types.length === 0);
    if (!hit) return false;
  }
  if (f.maxTime != null && (r.total_min == null || r.total_min > f.maxTime)) return false;
  if (f.kids && !r.kids_like) return false;
  if (f.reheats && !r.reheats_well) return false;
  if (f.cooked && !r.timesCooked) return false;
  return true;
}

export function filtersActive(f: RecipeFilters): boolean {
  return Boolean(f.q || f.meals.length || f.maxTime != null || f.kids || f.reheats || f.cooked);
}
