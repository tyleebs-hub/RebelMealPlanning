"use client";

import { useEffect, useState } from "react";
import { recipePreview, type RecipePreview } from "@/app/recipes/preview-action";
import { DishArt } from "@/components/DishArt";
import { ScaledIngredients } from "@/components/ScaledIngredients";
import { publicImageUrl } from "@/lib/storage";
import { hueForRecipe } from "@/lib/hues";
import { StepList } from "@/components/StepList";
import { BatchScope } from "@/components/Batch";
import type { Ingredient } from "@/lib/types";
import { Sheet } from "@/components/Sheet";
import { TimeLine } from "@/components/recipe-meta";
import { dateLabelIso } from "@/lib/week";

// A library recipe (looked up by id) or a brand-new AI dish (shown from the
// ingredients and steps the AI wrote; it isn't saved until you add it).
export type PreviewSource =
  | { kind: "library"; recipeId: string; title: string }
  | { kind: "new"; title: string; ingredients: string[]; steps: string[]; reheatsWell?: boolean };

// Look at a suggested meal before adding it. Opens over the page (and over
// other sheets) so a draft plan or chat isn't lost. `action` is the add/use
// button; it runs, then the sheet closes.
export function RecipePreviewSheet({
  source,
  multiplier = 1,
  context,
  action,
  onClose,
}: {
  source: PreviewSource;
  multiplier?: number;
  context?: string; // e.g. "Proposed for Wednesday dinner" or the AI's one-line reason
  action?: { label: string; run: () => void | Promise<void>; disabled?: boolean };
  onClose: () => void;
}) {
  const [data, setData] = useState<RecipePreview | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [running, setRunning] = useState(false);

  // Keyed on the id, not the source object: callers pass a fresh object each
  // render, which would otherwise refetch on every parent re-render.
  const recipeId = source.kind === "library" ? source.recipeId : null;
  useEffect(() => {
    if (!recipeId) return;
    let alive = true;
    recipePreview(recipeId).then((res) => {
      if (!alive) return;
      if (res.ok) setData(res.preview);
      else setError(res.error);
    });
    return () => { alive = false; };
  }, [recipeId]);

  const runAction = async () => {
    if (!action) return;
    setRunning(true);
    try {
      await action.run();
      onClose();
    } finally {
      setRunning(false);
    }
  };

  const mult = Math.max(1, multiplier);
  const r = data?.recipe;

  const body =
    source.kind === "new" ? (
      <div className="p-5">
        <p className="text-sm text-ink2">
          A new idea from the AI. Adding it saves it to your library{source.reheatsWell ? " (marked as reheating well)" : ""}.
        </p>
        <Section title="Ingredients">
          {source.ingredients.length ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{source.ingredients.map((x, i) => <li key={i}>{x}</li>)}</ul>
          ) : (
            <p className="mt-2 text-sm text-ink2">No ingredient list yet.</p>
          )}
        </Section>
        <Steps steps={source.steps} />
      </div>
    ) : error ? (
      <p className="p-6 text-center text-sm text-clay">{error}</p>
    ) : !data || !r ? (
      <div className="p-5" aria-busy="true" aria-label="Loading recipe"><div className="skeleton aspect-[4/3]" /><div className="skeleton mt-5 h-5 w-40" /><div className="skeleton mt-3 h-32" /></div>
    ) : (
      <>
        <DishArt imageUrl={publicImageUrl(r.image_path)} title={r.title} hue={hueForRecipe(r.id)} mealTypes={r.meal_types} />
        <div className="p-5">
          <TimeLine recipe={r} multiplier={mult} />
          <p className="text-sm text-ink2">Makes {r.base_servings * mult} servings{mult > 1 ? ` as a ${mult}× batch` : ""}</p>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            {data.rating && <Badge>★ {data.rating.avg.toFixed(1)}{data.rating.count > 1 ? ` (${data.rating.count})` : ""}</Badge>}
            {data.costPerServing != null && (
              <Badge>${data.costPerServing.toFixed(2)}/serving{data.unpriced ? ` + ${data.unpriced} unpriced` : ""}</Badge>
            )}
            {r.reheats_well && <Badge>Reheats well</Badge>}
            {r.kids_like && <Badge>Kid-friendly</Badge>}
            {r.last_made_at && <Badge>Last made {dateLabelIso(r.last_made_at)}</Badge>}
          </div>

          <BatchScope key={`${r.id}-${mult}`} initial={mult}>
            {data.ingredients.length > 0 && (
              <Section title="Ingredients">
                <ScaledIngredients ingredients={data.ingredients} baseServings={r.base_servings} initial={mult} />
              </Section>
            )}
            <Steps steps={data.steps} ingredients={data.ingredients} />
          </BatchScope>

          <a
            href={`/recipes/${r.id}`}
            target="_blank"
            rel="noopener"
            className="link mt-6 inline-block text-sm"
          >
            Open the full recipe in a new tab
          </a>
        </div>
      </>
    );

  return (
    <Sheet
      title={source.title}
      subtitle={context}
      onClose={onClose}
      footer={
        action && (
          <button type="button" onClick={runAction} disabled={running || action.disabled} className="btn btn-primary !min-h-12 w-full !text-base">
            {running ? "Adding…" : action.label}
          </button>
        )
      }
    >
      {body}
    </Sheet>
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return <span className="tag">{children}</span>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-6">
      <h3 className="section-title">{title}</h3>
      {children}
    </div>
  );
}

function Steps({ steps, ingredients }: { steps: string[]; ingredients?: Ingredient[] }) {
  if (!steps.length) return null;
  return (
    <Section title="Steps">
      <StepList steps={steps} ingredients={ingredients} />
    </Section>
  );
}
