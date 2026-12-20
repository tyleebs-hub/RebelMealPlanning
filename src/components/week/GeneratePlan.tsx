"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { DAYS, dayLabel } from "@/lib/week";
import { generateWeek, acceptProposals, dismissDraft } from "@/app/week/[start]/ai-actions";
import type { Proposal, WeekPlan } from "@/lib/ai/validate";
import { DishThumb } from "@/components/DishArt";
import { Icon } from "@/components/Icon";
import { RecipePreviewSheet } from "@/components/RecipePreviewSheet";
import { hueForRecipe } from "@/lib/hues";
import { publicImageUrl } from "@/lib/storage";

// The week section's heading row plus, when there's a suggested plan, the plan
// itself. `initialPlan` is one saved earlier: by the Sunday evening run, or by
// tapping the button and leaving the page.
export function GeneratePlan({
  start,
  title,
  initialPlan,
  fromSunday = false,
  children,
}: {
  start: string;
  title: string;
  initialPlan: WeekPlan | null;
  fromSunday?: boolean;
  children?: React.ReactNode;
}) {
  const [plan, setPlan] = useState<WeekPlan | null>(initialPlan);
  const [sunday, setSunday] = useState(fromSunday);
  const [error, setError] = useState<string | null>(null);
  const [seen, setSeen] = useState<string[]>(() => initialPlan?.proposals.map((p) => p.recipeId) ?? []);
  const [preview, setPreview] = useState<Proposal | null>(null);
  const [thinking, startThinking] = useTransition();
  const [saving, startSaving] = useTransition();
  const router = useRouter();
  const pending = thinking || saving;

  // A repeat run avoids everything already shown, so it brings new ideas.
  const generate = () => {
    setError(null);
    startThinking(async () => {
      const res = await generateWeek(start, seen);
      if (!res.ok) return setError(res.error);
      setPlan(res.plan);
      setSunday(false);
      setSeen([...seen, ...res.plan.proposals.map((p) => p.recipeId)]);
    });
  };

  const accept = (proposals: Proposal[]) =>
    new Promise<void>((resolve) =>
      startSaving(async () => {
        await acceptProposals(start, proposals);
        const taken = new Set(proposals);
        setPlan((prev) => {
          const rest = prev?.proposals.filter((p) => !taken.has(p)) ?? [];
          return prev && rest.length ? { ...prev, proposals: rest } : null;
        });
        router.refresh();
        resolve();
      }),
    );

  const dismiss = () => {
    setPlan(null);
    setSeen([]);
    startSaving(() => dismissDraft(start));
  };

  const ordered = plan ? [...plan.proposals].sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day)) : [];
  // Only lunches whose cook is still on offer; accepted ones are on the plan.
  const offered = new Set(ordered.map((p) => p.recipeId));
  const lunches = plan?.lunches?.filter((l) => offered.has(l.recipeId)) ?? [];

  return (
    <>
      <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2">
        <h2 className="section-title">{title}</h2>
        <div className="flex items-center gap-2">
          {children}
          {!plan && (
            <button type="button" onClick={generate} disabled={pending} className="btn btn-sm btn-primary">
              <Icon name="sparkle" size={16} /> {thinking ? "Planning…" : "Plan my week"}
            </button>
          )}
        </div>
      </div>
      {error && <p role="alert" className="mt-2 text-sm text-clay">{error}</p>}

      {thinking && !plan && (
        <div className="card mt-4 p-5" aria-live="polite">
          <p className="font-medium">Planning your week</p>
          <p className="mt-0.5 text-sm text-ink2">This takes about 15 seconds.</p>
          <div className="mt-4 flex flex-col gap-3">
            {[0, 1, 2].map((i) => <div key={i} className="skeleton h-14" />)}
          </div>
        </div>
      )}

      {plan && (
        <section className="card mt-4 overflow-hidden">
          <div className="bg-go-soft px-5 py-4">
            <h3 className="section-title">{sunday ? "Your week is ready to look over" : "Here's an idea for the week"}</h3>
            <p className="mt-1 max-w-prose text-[0.9375rem] leading-relaxed">{plan.summary}</p>
          </div>

          <div className={`transition-opacity ${pending ? "pointer-events-none opacity-50" : ""}`}>
            <h4 className="label px-5 pt-4">Dinners</h4>
            <ul className="px-2.5 pb-1 pt-1 lg:grid lg:grid-cols-2">
              {ordered.map((p) => (
                <li key={`${p.recipeId}|${p.day}|${p.kind}`} className="flex items-center gap-1 rounded-xl hover:bg-rule2/60">
                  <button type="button" onClick={() => setPreview(p)} aria-label={`Look at ${p.title}`} className="flex min-w-0 flex-1 items-center gap-3 p-2.5 text-left">
                    <DishThumb imageUrl={publicImageUrl(p.imagePath)} title={p.title} hue={hueForRecipe(p.recipeId)} className="h-16 w-16" />
                    <span className="min-w-0">
                      <span className="block text-xs text-ink2">
                        {dayLabel(p.day)}{p.kind === "prep" ? ", prep batch" : ""}{p.multiplier > 1 ? `, ${p.multiplier}× batch` : ""}
                      </span>
                      <span className="line-clamp-2 font-semibold leading-snug">{p.title}</span>
                      {p.rationale && <span className="mt-0.5 line-clamp-2 text-[0.8125rem] leading-snug text-ink2">{p.rationale}</span>}
                    </span>
                  </button>
                  <button type="button" onClick={() => accept([p])} className="icon-btn mr-1.5" aria-label={`Add ${p.title} to ${dayLabel(p.day)}`}>
                    <Icon name="plus" />
                  </button>
                </li>
              ))}
            </ul>

            {lunches.length > 0 && (
              <>
                <h4 className="label px-5 pt-3">Lunches, from the leftovers</h4>
                <ul className="px-5 pb-1 pt-1.5 text-sm">
                  {lunches.map((l) => (
                    <li key={l.day} className="flex gap-3 py-1">
                      <span className="w-24 shrink-0 text-ink2">{dayLabel(l.day)}</span>
                      <span className="min-w-0 truncate">{l.title}</span>
                    </li>
                  ))}
                </ul>
              </>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2 px-5 pb-5 pt-4">
            <button type="button" onClick={() => accept(plan.proposals)} disabled={pending} className="btn btn-primary">
              {saving ? "Adding…" : "Use this plan"}
            </button>
            <button type="button" onClick={generate} disabled={pending} className="btn">
              <Icon name="refresh" size={17} /> {thinking ? "Thinking…" : "Different ideas"}
            </button>
            <button type="button" onClick={dismiss} disabled={pending} className="btn btn-quiet">Dismiss</button>
          </div>

          {preview && (
            <RecipePreviewSheet
              source={{ kind: "library", recipeId: preview.recipeId, title: preview.title }}
              multiplier={preview.multiplier}
              context={`Suggested for ${dayLabel(preview.day)}${preview.kind === "prep" ? " as a prep batch" : " dinner"}`}
              action={{ label: `Add to ${dayLabel(preview.day)}`, run: () => accept([preview]) }}
              onClose={() => setPreview(null)}
            />
          )}
        </section>
      )}
    </>
  );
}
