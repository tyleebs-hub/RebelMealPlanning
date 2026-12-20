"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { dayLabel, type Day, type Meal } from "@/lib/week";
import { swapSlot, applySwap } from "@/app/week/[start]/ai-actions";
import { Sheet } from "@/components/Sheet";
import type { Swaps } from "@/lib/ai/validate";
import { RecipePreviewSheet } from "@/components/RecipePreviewSheet";

export function SwapSheet({
  start,
  day,
  meal,
  className = "btn btn-sm",
  onDone,
  children = "Swap",
}: {
  start: string;
  day: Day;
  meal: Meal;
  className?: string;
  onDone?: () => void; // after a swap goes through
  children?: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  const [swaps, setSwaps] = useState<Swaps | null>(null);
  const [reason, setReason] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [preview, setPreview] = useState<Swaps["options"][number] | null>(null);
  const [pending, startT] = useTransition();
  const router = useRouter();

  const fetchSwaps = (why?: string) => {
    setError(null);
    startT(async () => {
      const res = await swapSlot(start, day, meal, why);
      if (res.ok) setSwaps(res.swaps);
      else setError(res.error);
    });
  };

  const openSheet = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen(true);
    setSwaps(null);
    setReason("");
    fetchSwaps();
  };

  const pick = (recipeId: string, multiplier: number) =>
    new Promise<void>((resolve) => startT(async () => {
      await applySwap(start, day, meal, recipeId, multiplier);
      setPreview(null);
      setOpen(false);
      onDone?.();
      router.refresh();
      resolve();
    }));

  return (
    <>
      <button type="button" onClick={openSheet} className={className}>{children}</button>

      {open && (
        <Sheet title={`Swap ${dayLabel(day)} ${meal}`} subtitle="Tap a dish to see the recipe first." onClose={() => setOpen(false)}>
          <div className="p-5">
            {error && <p role="alert" className="text-sm text-clay">{error}</p>}
            {error && !swaps && (
              <button type="button" onClick={() => fetchSwaps(reason)} disabled={pending} className="btn mt-3">{pending ? "Looking…" : "Try again"}</button>
            )}

            {!swaps && !error && (
              <div aria-live="polite">
                <p className="text-sm text-ink2">Finding alternatives. This takes about 10 seconds.</p>
                <div className="mt-4 flex flex-col gap-3">{[0, 1, 2].map((i) => <div key={i} className="skeleton h-16" />)}</div>
              </div>
            )}

            {swaps && (
              <div className={pending ? "opacity-50" : ""}>
                {swaps.coverageNote && (
                  <p className="mb-3 rounded-xl px-3.5 py-2.5 text-sm" style={{ background: "var(--amber-soft)", color: "var(--amber-text)" }}>{swaps.coverageNote}</p>
                )}
                <ul className="divide-y divide-rule2">
                  {swaps.options.map((o) => (
                    <li key={o.recipeId} className="flex items-center gap-3 py-1">
                      <button type="button" onClick={() => setPreview(o)} disabled={pending} className="min-w-0 flex-1 py-2 text-left hover:text-go">
                        <span className="block font-semibold leading-snug">{o.title}{o.multiplier > 1 ? `, ${o.multiplier}× batch` : ""}</span>
                        {o.rationale && <span className="mt-0.5 block text-sm leading-snug text-ink2">{o.rationale}</span>}
                      </button>
                      <button type="button" onClick={() => pick(o.recipeId, o.multiplier)} disabled={pending} className="btn btn-sm">Use</button>
                    </li>
                  ))}
                </ul>

                <label className="mt-5 block">
                  <span className="label">Not quite? Say why</span>
                  <span className="mt-1.5 flex gap-2">
                    <input
                      value={reason}
                      onChange={(e) => setReason(e.target.value)}
                      onKeyDown={(e) => e.key === "Enter" && fetchSwaps(reason)}
                      placeholder="Too heavy, had chicken twice…"
                      className="field"
                    />
                    <button type="button" onClick={() => fetchSwaps(reason)} disabled={pending} className="btn">{pending ? "Looking…" : "Try again"}</button>
                  </span>
                </label>
              </div>
            )}
          </div>

          {preview && (
            <RecipePreviewSheet
              source={{ kind: "library", recipeId: preview.recipeId, title: preview.title }}
              multiplier={preview.multiplier}
              context={`Instead of what's planned for ${dayLabel(day)} ${meal}`}
              action={{ label: "Use this instead", run: () => pick(preview.recipeId, preview.multiplier) }}
              onClose={() => setPreview(null)}
            />
          )}
        </Sheet>
      )}
    </>
  );
}
