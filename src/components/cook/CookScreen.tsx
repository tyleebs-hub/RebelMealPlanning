"use client";

import Link from "next/link";
import { useEffect, useRef, useState } from "react";
import { BatchScope } from "@/components/Batch";
import { BatchPicker } from "@/components/ScaledIngredients";
import { StepList } from "@/components/StepList";
import { Icon } from "@/components/Icon";
import { hueForIndex } from "@/lib/hues";
import { ingredientHeading, ingredientLine } from "@/lib/ingredient-line";
import { isStepHeading } from "@/lib/step-amounts";
import {
  MAX_GOING,
  finishCooking,
  openCooking,
  restoreCooking,
  savedRecipes,
  saveRecipes,
  updateCooking,
  useCooking,
  type CookRecipe,
  type Going,
} from "@/lib/cooking";
import { cookRecipes } from "@/app/cook/actions";

// Keeps the phone from dimming while a recipe is up. Phones drop the hold when
// the app is left, so it's taken again on the way back.
function useScreenAwake(on: boolean) {
  useEffect(() => {
    if (!on || !("wakeLock" in navigator)) return;
    let lock: WakeLockSentinel | null = null;
    let gone = false;
    const take = () => {
      if (document.visibilityState !== "visible") return;
      navigator.wakeLock.request("screen").then((l) => {
        if (gone) l.release().catch(() => {});
        else lock = l;
      }).catch(() => {});
    };
    take();
    document.addEventListener("visibilitychange", take);
    return () => {
      gone = true;
      document.removeEventListener("visibilitychange", take);
      lock?.release().catch(() => {});
    };
  }, [on]);
}

const progress = (g: Going) => (g.total && g.stepNo ? `Step ${g.stepNo} of ${g.total}` : "Not started");

// One recipe fills the screen; the others are one tap away along the bottom.
// Each keeps its own batch size and the step it's on.
export function CookScreen() {
  const cooking = useCooking();
  const [recipes, setRecipes] = useState<Record<string, CookRecipe>>(() => (typeof window === "undefined" ? {} : savedRecipes()));
  const [undo, setUndo] = useState<{ item: Going; at: number } | null>(null);
  const jump = useRef(true);
  const ids = cooking.items.map((g) => g.id).join(",");
  useScreenAwake(cooking.items.length > 0);

  // Bring the recipes up to date; the copy kept on the phone shows meanwhile.
  useEffect(() => {
    if (!ids) return;
    let stale = false;
    cookRecipes(ids.split(",")).then((res) => {
      if (stale || !res.ok) return;
      const next = Object.fromEntries(res.recipes.map((r) => [r.id, r]));
      saveRecipes(next);
      setRecipes(next);
      // a recipe deleted from the library since it was started
      for (const id of ids.split(",")) if (!next[id]) finishCooking(id);
    }).catch(() => {});
    return () => {
      stale = true;
    };
  }, [ids]);

  const open = cooking.items.find((g) => g.id === cooking.open) ?? cooking.items[0];
  const recipe = open ? recipes[open.id] : undefined;
  const numbered = recipe ? recipe.steps.map((s, i) => (isStepHeading(s) ? -1 : i)).filter((i) => i >= 0) : [];
  const total = numbered.length;

  useEffect(() => {
    if (open && recipe && (open.total !== total || open.title !== recipe.title)) updateCooking(open.id, { total, title: recipe.title });
  }, [open, recipe, total]);

  // After a switch or "Next step", put the step being worked on near the top.
  const openId = open?.id;
  const openStep = open?.step;
  const ready = Boolean(recipe);
  useEffect(() => {
    if (!jump.current || !ready) return;
    jump.current = false;
    const el = openStep != null ? document.querySelector(`[data-step="${openStep}"]`) : null;
    if (el) el.scrollIntoView({ block: "start" });
    else window.scrollTo({ top: 0 });
  }, [openId, openStep, ready]);

  useEffect(() => {
    if (!undo) return;
    const t = setTimeout(() => setUndo(null), 7000);
    return () => clearTimeout(t);
  }, [undo]);

  const toast = undo && (
    <div className="fixed inset-x-0 top-[calc(env(safe-area-inset-top)+0.75rem)] z-50 flex justify-center px-4" role="status">
      <div className="flex items-center gap-3 rounded-2xl bg-ink py-2 pl-4 pr-2 text-sm text-paper shadow-[var(--shadow-sheet)]">
        <span className="min-w-0 truncate">Finished {undo.item.title}</span>
        <button
          type="button"
          className="rounded-xl px-3 py-2 font-semibold underline"
          onClick={() => {
            jump.current = true;
            restoreCooking(undo);
            setUndo(null);
          }}
        >
          Undo
        </button>
      </div>
    </div>
  );

  if (!open) {
    return (
      <main className="mx-auto w-full max-w-2xl px-4 py-10 pt-[calc(env(safe-area-inset-top)+2.5rem)]">
        {toast}
        <h1 className="page-title">Nothing cooking</h1>
        <p className="mt-2 text-ink2">Open a recipe and tap Start cooking. You can have up to {MAX_GOING} going and flip between them here.</p>
        <div className="mt-6 flex flex-wrap gap-2">
          <Link href="/today" className="btn btn-primary">Today</Link>
          <Link href="/recipes" className="btn">Recipes</Link>
        </div>
      </main>
    );
  }

  const at = open.step != null ? numbered.indexOf(open.step) : -1;
  const next = numbered[at + 1];
  const pick = (i: number) => updateCooking(open.id, { step: i, stepNo: numbered.indexOf(i) + 1 });
  const finish = () => {
    jump.current = true;
    setUndo(finishCooking(open.id));
  };
  const switchTo = (id: string) => {
    jump.current = true;
    if (id !== open.id) return openCooking(id);
    // tapping the open one goes back to its step
    jump.current = false;
    const el = open.step != null ? document.querySelector(`[data-step="${open.step}"]`) : null;
    if (el) el.scrollIntoView({ block: "start", behavior: "smooth" });
    else window.scrollTo({ top: 0, behavior: "smooth" });
  };

  return (
    <>
      {toast}
      <main className="mx-auto w-full max-w-2xl px-4 pb-[calc(11.5rem+env(safe-area-inset-bottom))] pt-[calc(env(safe-area-inset-top)+0.75rem)]">
        <div className="flex items-center justify-between gap-3">
          <Link href="/today" className="btn btn-sm btn-quiet -ml-2">
            <Icon name="left" size={18} /> Leave
          </Link>
          <span className="text-sm text-ink2">Your place is kept</span>
        </div>

        <h1 className="page-title mt-2 !text-[1.75rem]">{open.title}</h1>

        {!recipe ? (
          <div className="mt-5" aria-busy="true" aria-label="Loading recipe">
            <div className="skeleton h-9 w-48" />
            <div className="skeleton mt-5 h-24" />
            <div className="skeleton mt-4 h-24" />
          </div>
        ) : (
          <BatchScope key={open.id} value={open.mult} onChange={(mult) => updateCooking(open.id, { mult })}>
            <div className="mt-3">
              <BatchPicker baseServings={recipe.base_servings} />
            </div>

            {recipe.ingredients.length > 0 && (
              <details className="mt-4 rounded-2xl border border-rule bg-card">
                <summary className="flex min-h-12 cursor-pointer list-none items-center justify-between px-4 font-semibold [&::-webkit-details-marker]:hidden">
                  All {recipe.ingredients.filter((i) => !ingredientHeading(i)).length} ingredients
                  <Icon name="down" size={18} className="text-ink2" />
                </summary>
                <IngredientLines recipe={recipe} mult={open.mult} />
              </details>
            )}

            {recipe.steps.length === 0 ? (
              <p className="mt-6 text-ink2">This recipe has no steps written down.</p>
            ) : (
              <div className="mt-4">
                <StepList steps={recipe.steps} ingredients={recipe.ingredients} current={open.step} onPick={pick} />
              </div>
            )}

            <button type="button" onClick={finish} className="btn mt-8 w-full">
              <Icon name="check" size={18} /> Finish this recipe
            </button>
          </BatchScope>
        )}
      </main>

      <div className="fixed inset-x-0 bottom-0 z-30 border-t border-rule2 bg-[color-mix(in_srgb,var(--card)_96%,transparent)] pb-[env(safe-area-inset-bottom)] backdrop-blur-md">
        <div className="mx-auto w-full max-w-2xl px-3 pt-2.5">
          {recipe && total > 0 && (
            next != null ? (
              <button
                type="button"
                className="btn btn-primary !min-h-14 w-full !text-[1.0625rem]"
                onClick={() => {
                  jump.current = true;
                  pick(next);
                }}
              >
                {at < 0 ? "Start at step 1" : `Next: step ${at + 2} of ${total}`}
              </button>
            ) : (
              <button type="button" className="btn btn-primary !min-h-14 w-full !text-[1.0625rem]" onClick={finish}>
                <Icon name="check" size={20} /> Last step. Finish this recipe
              </button>
            )
          )}
          <nav className="flex gap-2 py-2.5" aria-label="Recipes going">
            {cooking.items.map((g, i) => {
              const hue = hueForIndex(i);
              const on = g.id === open.id;
              return (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => switchTo(g.id)}
                  aria-pressed={on}
                  className="flex min-h-16 min-w-0 flex-1 flex-col justify-center rounded-2xl border-2 px-3 py-1.5 text-left transition-colors"
                  style={on ? { background: hue.bg, borderColor: hue.bg, color: "var(--card)" } : { background: hue.soft, borderColor: "transparent", color: hue.text }}
                >
                  <span className="line-clamp-2 text-[0.9375rem] font-semibold leading-tight">{g.title}</span>
                  <span className="mt-0.5 truncate text-xs tabular-nums opacity-90">{progress(g)}</span>
                </button>
              );
            })}
            {cooking.items.length < MAX_GOING && (
              <Link
                href="/recipes"
                className={`flex min-h-16 flex-col items-center justify-center rounded-2xl border-2 border-dashed border-rule px-3 text-xs font-medium text-ink2 ${cooking.items.length === 1 ? "flex-1" : "w-20 shrink-0"}`}
              >
                <Icon name="plus" size={20} />
                Add a recipe
              </Link>
            )}
          </nav>
        </div>
      </div>
    </>
  );
}

function IngredientLines({ recipe, mult }: { recipe: CookRecipe; mult: number }) {
  return (
    <ul className="divide-y divide-rule2 border-t border-rule2 px-4">
      {recipe.ingredients.map((ing) => (
        <li key={ing.id} className="py-2.5 leading-snug">
          {ingredientHeading(ing) ? <span className="font-semibold">{ingredientHeading(ing)}</span> : ingredientLine(ing, mult)}
        </li>
      ))}
    </ul>
  );
}
