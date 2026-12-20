"use client";

import { useState, useTransition } from "react";
import { fetchRecipeFromUrl } from "@/app/recipes/new/actions";
import type { MealType } from "@/lib/types";

const MEAL_TYPES: MealType[] = ["breakfast", "lunch", "dinner", "snack", "drink", "dessert", "side"];
const FLAGS: { name: keyof RecipeFormInitial["flags"]; label: string }[] = [
  { name: "reheats_well", label: "Reheats well (can be a lunch)" },
  { name: "scales_cheaply", label: "Easy to double" },
  { name: "kids_like", label: "Kid-friendly" },
  { name: "is_component", label: "Prep batch (an ingredient for lunches)" },
];

export type RecipeFormInitial = {
  title: string;
  mealTypes: string[];
  activeMin: string;
  totalMin: string;
  servings: string;
  sourceName: string;
  sourceUrl: string;
  ingredients: string;
  steps: string;
  notes: string;
  flags: { reheats_well: boolean; scales_cheaply: boolean; kids_like: boolean; is_component: boolean };
};

export const EMPTY_RECIPE: RecipeFormInitial = {
  title: "", mealTypes: [], activeMin: "", totalMin: "", servings: "4",
  sourceName: "", sourceUrl: "", ingredients: "", steps: "", notes: "",
  flags: { reheats_well: false, scales_cheaply: true, kids_like: false, is_component: false },
};

const input = "field";

export function RecipeForm({
  action,
  initial,
  showImport = false,
  submitLabel,
  recipeId,
}: {
  action: (formData: FormData) => void | Promise<void>;
  initial: RecipeFormInitial;
  showImport?: boolean;
  submitLabel: string;
  recipeId?: string;
}) {
  const [url, setUrl] = useState("");
  const [fetching, startFetch] = useTransition();
  const [fetchMsg, setFetchMsg] = useState<string | null>(null);

  const [title, setTitle] = useState(initial.title);
  const [mealTypes, setMealTypes] = useState<Set<string>>(new Set(initial.mealTypes));
  const [activeMin, setActiveMin] = useState(initial.activeMin);
  const [totalMin, setTotalMin] = useState(initial.totalMin);
  const [servings, setServings] = useState(initial.servings);
  const [sourceName, setSourceName] = useState(initial.sourceName);
  const [sourceUrl, setSourceUrl] = useState(initial.sourceUrl);
  const [ingredients, setIngredients] = useState(initial.ingredients);
  const [steps, setSteps] = useState(initial.steps);
  const [imageUrl, setImageUrl] = useState("");

  const doFetch = () => {
    setFetchMsg(null);
    startFetch(async () => {
      const r = await fetchRecipeFromUrl(url);
      if (!r.ok) return setFetchMsg(r.error);
      const rec = r.recipe;
      setTitle(rec.title);
      setActiveMin(rec.activeMin != null ? String(rec.activeMin) : "");
      setTotalMin(rec.totalMin != null ? String(rec.totalMin) : "");
      setServings(String(rec.servings));
      setSourceName(rec.sourceName ?? "");
      setSourceUrl(rec.sourceUrl);
      setIngredients(rec.ingredients.join("\n"));
      setSteps(rec.steps.join("\n"));
      setImageUrl(rec.imageUrl ?? "");
      setFetchMsg(
        `Filled in from the link: ${rec.ingredients.length} ingredients, ${rec.steps.length} steps${rec.imageUrl ? ", photo found" : ""}. Review and save.`,
      );
    });
  };

  const toggleMeal = (t: string) =>
    setMealTypes((prev) => {
      const next = new Set(prev);
      if (next.has(t)) next.delete(t);
      else next.add(t);
      return next;
    });

  return (
    <>
      {showImport && (
        <div className="card mt-4 p-5">
          <label className="text-sm font-medium">Import from a URL</label>
          <div className="mt-2 flex gap-2">
            <input type="url" value={url} onChange={(e) => setUrl(e.target.value)} placeholder="https://…" className={`${input} min-w-0 flex-1`} />
            <button type="button" onClick={doFetch} disabled={fetching || !url} className="btn btn-primary">
              {fetching ? "Fetching…" : "Fetch"}
            </button>
          </div>
          {fetchMsg && <p className="mt-2 text-sm text-ink2">{fetchMsg}</p>}
          {imageUrl && (
            <div className="mt-2 flex items-center gap-2">
              {/* eslint-disable-next-line @next/next/no-img-element */}
              <img src={imageUrl} alt="" className="h-14 w-14 rounded-lg object-cover" />
              <span className="text-xs text-ink2">This photo will be imported when you save.</span>
            </div>
          )}
        </div>
      )}

      <form action={action} className="mt-6 flex flex-col gap-5">
        {recipeId && <input type="hidden" name="id" value={recipeId} />}
        {imageUrl && <input type="hidden" name="image_url" value={imageUrl} />}

        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Title</span>
          <input name="title" required value={title} onChange={(e) => setTitle(e.target.value)} className={input} />
        </label>

        <div className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Meal types</span>
          <div className="mt-1 flex flex-wrap gap-1.5">
            {MEAL_TYPES.map((t) => (
              <label key={t} className="chip capitalize has-[:checked]:border-go has-[:checked]:bg-go has-[:checked]:text-paper has-[:focus-visible]:outline-2 has-[:focus-visible]:outline-go">
                <input type="checkbox" name="meal_types" value={t} checked={mealTypes.has(t)} onChange={() => toggleMeal(t)} className="sr-only" />
                {t}
              </label>
            ))}
          </div>
        </div>

        <div className="grid grid-cols-3 items-end gap-3">
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Active minutes</span>
            <input name="active_min" inputMode="numeric" value={activeMin} onChange={(e) => setActiveMin(e.target.value)} className={input} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Total minutes</span>
            <input name="total_min" inputMode="numeric" value={totalMin} onChange={(e) => setTotalMin(e.target.value)} className={input} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Servings</span>
            <input name="base_servings" inputMode="numeric" value={servings} onChange={(e) => setServings(e.target.value)} className={input} />
          </label>
        </div>

        <div className="flex flex-col gap-1.5 text-sm">
          {FLAGS.map((f) => (
            <label key={f.name} className="flex min-h-9 items-center gap-3 text-[0.9375rem]">
              <input type="checkbox" className="h-5 w-5" name={f.name} defaultChecked={initial.flags[f.name]} />
              {f.label}
            </label>
          ))}
        </div>

        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Ingredients <span className="font-normal text-ink2">(one per line)</span></span>
          <textarea name="ingredients" rows={8} value={ingredients} onChange={(e) => setIngredients(e.target.value)} className={input} />
        </label>

        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Steps <span className="font-normal text-ink2">(one per line)</span></span>
          <textarea name="steps" rows={8} value={steps} onChange={(e) => setSteps(e.target.value)} className={input} />
        </label>

        <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Source name</span>
            <input name="source_name" value={sourceName} onChange={(e) => setSourceName(e.target.value)} className={input} />
          </label>
          <label className="flex flex-col gap-1 text-sm">
            <span className="font-medium">Source URL</span>
            <input name="source_url" value={sourceUrl} onChange={(e) => setSourceUrl(e.target.value)} className={input} />
          </label>
        </div>

        <label className="flex flex-col gap-1 text-sm">
          <span className="font-medium">Notes</span>
          <textarea name="notes" rows={2} defaultValue={initial.notes} className={input} />
        </label>

        <button type="submit" className="btn btn-primary !min-h-12 self-stretch sm:self-start sm:!px-8">
          {submitLabel}
        </button>
      </form>
    </>
  );
}
