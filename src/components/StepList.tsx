"use client";

import { useMemo } from "react";
import { fmtQty, unitFor } from "@/lib/qty";
import { ingredientLine } from "@/lib/ingredient-line";
import { isStepHeading, planStepsDetailed, unplaced, type AmountIngredient, type StepSeg } from "@/lib/step-amounts";
import { useBatch } from "@/components/Batch";

const asHeading = (s: string) => {
  const t = s.trim().replace(/[:.]$/, "");
  return t === t.toUpperCase() ? t[0] + t.slice(1).toLowerCase() : t;
};

function amount(seg: Extract<StepSeg, { k: "q" }>, mult: number) {
  const lo = seg.lo * mult;
  const n = seg.hi != null ? `${fmtQty(lo)}${seg.sep ?? "-"}${fmtQty(seg.hi * mult)}` : fmtQty(lo);
  const unit = seg.unit ? ` ${unitFor(seg.unit, seg.hi != null ? seg.hi * mult : lo)}` : "";
  return seg.paren ? `(${n}${unit}${seg.total ? " total" : ""})` : `${n}${unit}`;
}

// Numbered cooking steps, sized to read from across the counter. Section
// headings among them are shown as headings and don't take a number. With the
// recipe's ingredients, each step carries the amounts it uses, at the batch
// size being read. With onPick, tapping a step marks it as the one being
// worked on and the ones before it fade.
export function StepList({
  steps,
  ingredients,
  current,
  onPick,
}: {
  steps: string[];
  ingredients?: AmountIngredient[];
  current?: number | null;
  onPick?: (index: number) => void;
}) {
  const { mult } = useBatch();
  const { plans, loose } = useMemo(() => {
    if (!ingredients?.length) return { plans: null, loose: [] as number[] };
    const d = planStepsDetailed(steps, ingredients);
    return { plans: d.plans, loose: unplaced(ingredients, d.placed) };
  }, [steps, ingredients]);

  let n = 0;
  const rows = steps.map((s) => (isStepHeading(s) ? { text: asHeading(s), n: null } : { text: s, n: ++n }));

  return (
    <>
      {ingredients && loose.length > 0 && (
        <p className="mt-3 rounded-xl bg-rule2 px-3.5 py-2.5 text-sm leading-relaxed text-ink2">
          <span className="font-semibold text-ink">Not named in a step:</span>{" "}
          {loose.map((i) => ingredientLine(ingredients[i], mult)).join(", ")}
        </p>
      )}
      <ol className="mt-3 space-y-5">
        {rows.map((r, i) => {
          if (r.n == null) return <li key={i} className="label pt-2 first:pt-0">{r.text}</li>;
          const plan = plans?.[i];
          const body = (
            <>
              {plan
                ? plan.segs.map((seg, k) =>
                    seg.k === "t" ? (
                      seg.s
                    ) : (
                      <span key={k} className="whitespace-nowrap font-semibold text-[var(--teal-text)]">
                        {seg.paren ? " " : ""}
                        {amount(seg, mult)}
                      </span>
                    ),
                  )
                : r.text}
              {plan && plan.extras.length > 0 && ingredients && (
                <span className="mt-2 block border-l-2 border-go-soft pl-3 text-[0.9375rem]">
                  {plan.extras.map((x) => (
                    <span key={x} className="block">{ingredientLine(ingredients[x], mult)}</span>
                  ))}
                </span>
              )}
            </>
          );
          const isNow = onPick != null && current === i;
          const done = onPick != null && current != null && i < current;
          const badge = (
            <span className={`mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[0.8125rem] font-semibold tabular-nums ${isNow ? "bg-go text-card" : "bg-go-soft text-[var(--teal-text)]"}`}>
              {r.n}
            </span>
          );
          if (!onPick) {
            return (
              <li key={i} className="flex gap-3.5 leading-relaxed">
                {badge}
                <span className="min-w-0">{body}</span>
              </li>
            );
          }
          return (
            <li key={i} data-step={i} className="scroll-mt-6">
              <button
                type="button"
                onClick={() => onPick(i)}
                aria-current={isNow ? "step" : undefined}
                className={`-mx-2.5 flex w-[calc(100%+1.25rem)] gap-3.5 rounded-2xl border px-2.5 py-2.5 text-left leading-relaxed transition-colors ${isNow ? "border-rule bg-card text-[1.125rem] shadow-[var(--shadow)]" : "border-transparent"} ${done ? "text-ink2 opacity-60" : ""}`}
              >
                {badge}
                <span className="min-w-0">{body}</span>
              </button>
            </li>
          );
        })}
      </ol>
    </>
  );
}
