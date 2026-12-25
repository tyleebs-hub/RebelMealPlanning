"use client";

import type { Ingredient } from "@/lib/types";
import { ingredientHeading, ingredientLine } from "@/lib/ingredient-line";
import { BatchScope, useBatch, useInBatchScope } from "@/components/Batch";

export function BatchPicker({ baseServings, initial = 1 }: { baseServings?: number; initial?: number }) {
  const { mult, setMult } = useBatch(initial);
  const options = [...new Set([1, 2, 3, 4, mult])].sort((a, b) => a - b);
  return (
    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
      <div className="inline-flex rounded-[0.65rem] bg-rule2 p-0.5" role="group" aria-label="Batch size">
        {options.map((n) => (
          <button
            key={n}
            type="button"
            onClick={() => setMult(n)}
            aria-pressed={n === mult}
            className={`h-9 min-w-11 rounded-[0.55rem] px-2 text-sm font-semibold tabular-nums transition-colors ${n === mult ? "bg-card text-ink shadow-[var(--shadow)]" : "text-ink2 hover:text-ink"}`}
          >
            {n}×
          </button>
        ))}
      </div>
      {baseServings != null && <span className="text-sm text-ink2">Makes {baseServings * mult} servings</span>}
    </div>
  );
}

type Props = { ingredients: Ingredient[]; baseServings?: number; initial?: number };

// The list and its batch picker. Inside a BatchScope the steps follow the
// same size; alone, it keeps a size of its own.
export function ScaledIngredients(props: Props) {
  const shared = useInBatchScope();
  if (shared) return <List {...props} />;
  return (
    <BatchScope initial={props.initial}>
      <List {...props} />
    </BatchScope>
  );
}

function List({ ingredients, baseServings, initial = 1 }: Props) {
  const { mult } = useBatch(initial);

  return (
    <div className="mt-3">
      <BatchPicker baseServings={baseServings} initial={initial} />

      <ul className="mt-3 divide-y divide-rule2">
        {ingredients.map((ing) => (
          <li key={ing.id} className="py-2.5 leading-snug">
            {ingredientHeading(ing) ? (
              <span className="font-semibold">{ingredientHeading(ing)}</span>
            ) : (
              <>
                {ingredientLine(ing, mult)}
                {ing.is_pantry_staple && <span className="ml-2 text-sm text-ink2">pantry</span>}
              </>
            )}
          </li>
        ))}
      </ul>
    </div>
  );
}
