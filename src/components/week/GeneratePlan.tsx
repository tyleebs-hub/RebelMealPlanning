"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { dayLabel, type Day } from "@/lib/week";
import { generateWeek, acceptProposals } from "@/app/week/[start]/ai-actions";
import type { Proposal, WeekPlan } from "@/lib/ai/validate";
import { RecipePreviewSheet } from "@/components/RecipePreviewSheet";

const EYEBROW = "font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink2)]";

// Renders the week section's toolbar row (title, Generate button, plus any extra
// controls passed as children) and, when a draft exists, the proposed plan
// full-width below the row. Keeping the panel out of the row stops it from
// stretching the toolbar wider than a phone screen.
export function GeneratePlan({ start, title, children }: { start: string; title: string; children?: React.ReactNode }) {
  const [plan, setPlan] = useState<WeekPlan | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [seen, setSeen] = useState<string[]>([]); // recipe ids proposed so far this session
  const [preview, setPreview] = useState<Proposal | null>(null);
  const [pending, startT] = useTransition();
  const router = useRouter();

  // `fresh` starts a clean run (first Generate / after Dismiss); otherwise this
  // is a Regenerate and we tell the server to avoid everything seen so far.
  const generate = (fresh = false) => {
    setError(null);
    startT(async () => {
      const avoid = fresh ? [] : seen;
      const res = await generateWeek(start, avoid);
      if (res.ok) {
        setPlan(res.plan);
        const ids = res.plan.proposals.map((p) => p.recipeId);
        setSeen(fresh ? ids : [...avoid, ...ids]);
      } else setError(res.error);
    });
  };

  const accept = (proposals: Proposal[]) =>
    new Promise<void>((resolve) => startT(async () => {
      await acceptProposals(start, proposals);
      setPlan((prev) => {
        if (!prev) return null;
        const takenKeys = new Set(proposals.map((p) => `${p.recipeId}|${p.day}|${p.kind}`));
        const rest = prev.proposals.filter((p) => !takenKeys.has(`${p.recipeId}|${p.day}|${p.kind}`));
        return rest.length ? { ...prev, proposals: rest } : null;
      });
      router.refresh();
      resolve();
    }));

  const toolbar = (
    <div className="flex items-center justify-between gap-2">
      <h2 className={EYEBROW}>{title}</h2>
      <div className="flex items-center gap-2">
        {!plan && (
          <button
            onClick={() => generate(true)}
            disabled={pending}
            className="rounded-lg border border-[var(--rule)] bg-[var(--card)] px-2.5 py-1 text-xs font-medium hover:bg-[var(--rule2)] disabled:opacity-50"
          >
            {pending ? "Thinking…" : "✨ Generate plan"}
          </button>
        )}
        {children}
      </div>
    </div>
  );

  if (!plan) {
    return (
      <>
        {toolbar}
        {error && <p className="mt-1 text-right text-xs text-[var(--clay-bg)]">{error}</p>}
      </>
    );
  }

  return (
    <>
    {toolbar}
    <section className="mt-3 rounded-xl border px-4 py-3" style={{ borderColor: "var(--go)", background: "var(--go-soft, var(--rule2))" }}>
      <div className="flex items-start justify-between gap-3">
        <div>
          <h2 className={EYEBROW}>Proposed plan ✨</h2>
          <p className="mt-0.5 text-sm">{plan.summary}</p>
        </div>
        <span className="shrink-0 font-mono text-[11px] text-[var(--ink2)]">
          {plan.coverage.dinnersFilled}/{plan.coverage.dinnerTarget} din · {plan.coverage.lunchPortions}/{plan.coverage.lunchTarget} lun
        </span>
      </div>

      <ul className="mt-3 flex flex-col gap-1.5">
        {plan.proposals.map((p) => (
          <li key={`${p.recipeId}|${p.day}|${p.kind}`} className="flex items-center justify-between gap-3 rounded-lg border border-dashed border-[var(--rule)] bg-[var(--card)]/60 px-3 py-2 text-sm">
            <button type="button" onClick={() => setPreview(p)} className="min-w-0 flex-1 text-left" aria-label={`Preview ${p.title}`}>
              <span className="font-mono text-[10px] uppercase tracking-[0.1em] text-[var(--ink2)]">
                {dayLabel(p.day as Day)}{p.kind === "prep" ? " · prep" : ""}{p.multiplier > 1 ? ` · ×${p.multiplier}` : ""}
              </span>
              <span className="block truncate font-medium underline decoration-[var(--rule)] underline-offset-2">{p.title}</span>
              {p.rationale && <span className="block truncate text-xs text-[var(--ink2)]">{p.rationale}</span>}
            </button>
            <button
              onClick={() => accept([p])}
              disabled={pending}
              className="shrink-0 rounded-md border border-[var(--rule)] px-2 py-1 text-xs hover:bg-[var(--rule2)] disabled:opacity-50"
            >
              Add
            </button>
          </li>
        ))}
      </ul>

      <p className="mt-2 text-xs text-[var(--ink2)]">Tap a meal to see the recipe before adding it.</p>

      {preview && (
        <RecipePreviewSheet
          source={{ kind: "library", recipeId: preview.recipeId, title: preview.title }}
          multiplier={preview.multiplier}
          context={[`Proposed for ${dayLabel(preview.day as Day)}${preview.kind === "prep" ? " (prep batch)" : " dinner"}`, preview.rationale].filter(Boolean).join(". ")}
          action={{ label: `Add to ${dayLabel(preview.day as Day)}`, run: () => accept([preview]) }}
          onClose={() => setPreview(null)}
        />
      )}

      <div className="mt-3 flex flex-wrap items-center gap-2">
        <button
          onClick={() => accept(plan.proposals)}
          disabled={pending}
          className="rounded-lg bg-[var(--go)] px-3 py-1.5 text-sm font-medium text-[var(--paper)] hover:opacity-90 disabled:opacity-50"
        >
          Accept all
        </button>
        <button onClick={() => generate(false)} disabled={pending} className="rounded-lg border border-[var(--rule)] px-3 py-1.5 text-sm hover:bg-[var(--rule2)] disabled:opacity-50">
          {pending ? "…" : "Regenerate"}
        </button>
        <button onClick={() => { setPlan(null); setSeen([]); }} disabled={pending} className="rounded-lg px-3 py-1.5 text-sm text-[var(--ink2)] hover:text-[var(--ink)]">
          Dismiss
        </button>
      </div>
    </section>
    </>
  );
}
