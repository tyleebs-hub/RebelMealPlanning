"use client";

import { useOptimistic, useTransition } from "react";
import { setMultiplier } from "@/app/week/[start]/actions";
import { Icon } from "@/components/Icon";

export function MultiplierStepper({
  start,
  cookEventId,
  value,
}: {
  start: string;
  cookEventId: string;
  value: number;
}) {
  const [pending, startTransition] = useTransition();
  const [shown, setShown] = useOptimistic(value);

  const step = (delta: number) => {
    const next = Math.max(1, Math.min(8, shown + delta));
    if (next === shown) return;
    startTransition(async () => {
      setShown(next);
      await setMultiplier(start, cookEventId, next);
    });
  };

  const btn = "flex h-11 w-11 lg:h-8 lg:w-8 items-center justify-center text-ink2 hover:text-ink disabled:opacity-30";
  return (
    <div className="inline-flex items-center rounded-[0.65rem] border border-rule bg-card" role="group" aria-label="Batch size">
      <button type="button" onClick={() => step(-1)} disabled={pending || shown <= 1} aria-label="Smaller batch" className={btn}>
        <Icon name="minus" size={15} />
      </button>
      <span className="min-w-6 text-center text-sm font-semibold tabular-nums">{shown}×</span>
      <button type="button" onClick={() => step(1)} disabled={pending || shown >= 8} aria-label="Bigger batch" className={btn}>
        <Icon name="plus" size={15} />
      </button>
    </div>
  );
}
