import type { MealType, Recipe } from "@/lib/types";
import { displayedActiveMin, displayedTotalMin } from "@/lib/types";

const MEAL_LABEL: Record<MealType, string> = {
  breakfast: "Breakfast",
  lunch: "Lunch",
  dinner: "Dinner",
  snack: "Snack",
  drink: "Drink",
  dessert: "Dessert",
  side: "Side",
};

// 95 -> "1 hr 35 min". Long cooks read badly in raw minutes.
export function minutes(n: number): string {
  if (n < 60) return `${n} min`;
  const h = Math.floor(n / 60);
  const m = n % 60;
  return m ? `${h} hr ${m} min` : `${h} hr`;
}

export function MealTypeChips({ types }: { types: MealType[] }) {
  if (!types || types.length === 0) {
    return <span className="tag" style={{ background: "var(--amber-soft)", color: "var(--amber-text)" }}>Needs a label</span>;
  }
  return (
    <div className="flex flex-wrap gap-1.5">
      {types.map((t) => (
        <span key={t} className="tag">{MEAL_LABEL[t] ?? t}</span>
      ))}
    </div>
  );
}

export function TimeLine({ recipe, multiplier = 1 }: { recipe: Recipe; multiplier?: number }) {
  const active = displayedActiveMin(recipe, multiplier);
  const total = displayedTotalMin(recipe, multiplier);
  if (active == null && total == null) return null;
  return (
    <p className="text-sm text-ink2">
      {active != null && <span>{minutes(active)} active</span>}
      {active != null && total != null && <span aria-hidden> · </span>}
      {total != null && <span>{minutes(total)} total</span>}
    </p>
  );
}

// One quiet line for library tiles: what matters when scanning.
export function TileMeta({ recipe, timesCooked = 0 }: { recipe: Recipe; timesCooked?: number }) {
  const total = displayedTotalMin(recipe);
  const bits = [
    timesCooked ? `Made ${timesCooked === 1 ? "once" : `${timesCooked} times`}` : null,
    total != null ? minutes(total) : null,
    recipe.is_component ? "Prep batch" : null,
    recipe.reheats_well ? "Reheats well" : null,
  ].filter(Boolean);
  if (recipe.meal_types.length === 0) bits.push("Needs a label");
  return <p className="text-[0.8125rem] leading-snug text-ink2">{bits.join(" · ")}</p>;
}
