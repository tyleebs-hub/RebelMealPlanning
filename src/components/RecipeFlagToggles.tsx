"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { setRecipeFlag } from "@/app/recipes/[id]/actions";

type Flags = { reheats_well: boolean; kids_like: boolean; scales_cheaply: boolean };
type Field = keyof Flags;

const FLAGS: { field: Field; label: string }[] = [
  { field: "reheats_well", label: "Reheats well" },
  { field: "kids_like", label: "Kid-friendly" },
  { field: "scales_cheaply", label: "Easy to double" },
];

export function RecipeFlagToggles({ recipeId, initial }: { recipeId: string; initial: Flags }) {
  const [state, setState] = useState<Flags>(initial);
  const [, startT] = useTransition();

  const toggle = (field: Field) => {
    const next = !state[field];
    setState((s) => ({ ...s, [field]: next }));
    startT(() => setRecipeFlag(recipeId, field, next));
  };

  return (
    <div className="flex flex-wrap gap-1.5">
      {FLAGS.map((f) => {
        const active = state[f.field];
        return (
          <button
            key={f.field}
            type="button"
            onClick={() => toggle(f.field)}
            aria-pressed={active}
            className={`chip gap-1 ${active ? "!border-transparent !bg-go-soft !text-[var(--teal-text)]" : ""}`}
          >
            {active && <Icon name="check" size={15} />}
            {f.label}
          </button>
        );
      })}
    </div>
  );
}
