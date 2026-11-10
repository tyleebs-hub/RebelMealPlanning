"use client";

import { useEffect, useState } from "react";
import { createPortal } from "react-dom";
import { recipePreview, type RecipePreview } from "@/app/recipes/preview-action";
import { DishArt } from "@/components/DishArt";
import { ScaledIngredients } from "@/components/ScaledIngredients";
import { publicImageUrl } from "@/lib/storage";
import { hueForRecipe } from "@/lib/hues";
import { displayedActiveMin, displayedTotalMin } from "@/lib/types";
import { dateLabelIso } from "@/lib/week";

const EYEBROW = "font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink2)]";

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

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => e.key === "Escape" && onClose();
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [onClose]);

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
  const active = r ? displayedActiveMin(r, mult) : null;
  const total = r ? displayedTotalMin(r, mult) : null;

  const body =
    source.kind === "new" ? (
      <div className="p-4">
        <p className="text-sm text-[var(--ink2)]">
          A new idea from the AI. Adding it saves it to your library{source.reheatsWell ? " (marked as reheating well)" : ""}.
        </p>
        <Section title="Ingredients">
          {source.ingredients.length ? (
            <ul className="mt-2 list-disc space-y-1 pl-5 text-sm">{source.ingredients.map((x, i) => <li key={i}>{x}</li>)}</ul>
          ) : (
            <p className="mt-2 text-sm text-[var(--ink2)]">No ingredient list yet.</p>
          )}
        </Section>
        <Steps steps={source.steps} />
      </div>
    ) : error ? (
      <p className="p-6 text-center text-sm text-[var(--clay-bg)]">{error}</p>
    ) : !data || !r ? (
      <p className="p-6 text-center text-sm text-[var(--ink2)]">Loading recipe…</p>
    ) : (
      <>
        <DishArt imageUrl={publicImageUrl(r.image_path)} title={r.title} hue={hueForRecipe(r.id)} />
        <div className="p-4">
          <div className="flex flex-wrap gap-x-3 gap-y-1 text-sm text-[var(--ink2)]">
            {active != null && <span>{active} min active</span>}
            {total != null && <span>{total} min total</span>}
            <span>makes {r.base_servings * mult} servings{mult > 1 ? ` (×${mult})` : ""}</span>
          </div>
          <div className="mt-2 flex flex-wrap gap-1.5 text-xs">
            {data.rating && <Badge>★ {data.rating.avg.toFixed(1)}{data.rating.count > 1 ? ` (${data.rating.count})` : ""}</Badge>}
            {data.costPerServing != null && (
              <Badge>${data.costPerServing.toFixed(2)}/serving{data.unpriced ? ` + ${data.unpriced} unpriced` : ""}</Badge>
            )}
            {r.reheats_well && <Badge>Reheats well</Badge>}
            {r.kids_like && <Badge>Kid-friendly</Badge>}
            {r.last_made_at && <Badge>Last made {dateLabelIso(r.last_made_at)}</Badge>}
          </div>

          {data.ingredients.length > 0 && (
            <Section title="Ingredients">
              <ScaledIngredients ingredients={data.ingredients} baseServings={r.base_servings} initial={mult} />
            </Section>
          )}
          <Steps steps={data.steps} />

          <a
            href={`/recipes/${r.id}`}
            target="_blank"
            rel="noopener"
            className="mt-5 inline-block text-sm text-[var(--ink2)] underline underline-offset-2 hover:text-[var(--ink)]"
          >
            Open the full recipe in a new tab
          </a>
        </div>
      </>
    );

  return createPortal(
    <div
      className="fixed inset-0 z-[60] flex items-end justify-center bg-[rgba(18,26,22,0.42)] p-0 sm:items-center sm:p-6"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={source.title}
        className="flex max-h-[90vh] w-full max-w-lg flex-col overflow-hidden rounded-t-2xl border border-[var(--rule)] bg-[var(--card)] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-start justify-between gap-3 border-b border-[var(--rule)] px-4 py-3">
          <div className="min-w-0">
            <h2 className="font-display text-lg leading-tight">{source.title}</h2>
            {context && <p className="mt-0.5 text-xs text-[var(--ink2)]">{context}</p>}
          </div>
          <button onClick={onClose} className="shrink-0 rounded-lg border border-[var(--rule)] px-2 py-1 text-sm hover:bg-[var(--rule2)]">
            Close
          </button>
        </div>

        <div className="min-h-0 flex-1 overflow-y-auto">{body}</div>

        {action && (
          <div className="border-t border-[var(--rule)] p-3">
            <button
              onClick={runAction}
              disabled={running || action.disabled}
              className="w-full rounded-lg bg-[var(--go)] px-3 py-2.5 text-sm font-medium text-[var(--paper)] hover:opacity-90 disabled:opacity-50"
            >
              {running ? "Adding…" : action.label}
            </button>
          </div>
        )}
      </div>
    </div>,
    document.body,
  );
}

function Badge({ children }: { children: React.ReactNode }) {
  return <span className="rounded-full border border-[var(--rule)] px-2 py-0.5 text-[var(--ink2)]">{children}</span>;
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <div className="mt-5">
      <h3 className={EYEBROW}>{title}</h3>
      {children}
    </div>
  );
}

function Steps({ steps }: { steps: string[] }) {
  if (!steps.length) return null;
  return (
    <Section title="Steps">
      <ol className="mt-2 space-y-3">
        {steps.map((s, i) => (
          <li key={i} className="flex gap-3 text-sm leading-relaxed">
            <span className="flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--ink)] font-mono text-xs text-[var(--paper)]">{i + 1}</span>
            <span className="pt-0.5">{s}</span>
          </li>
        ))}
      </ol>
    </Section>
  );
}
