import Link from "next/link";
import { setMultiplier, syncLunches } from "@/app/week/[start]/actions";
import { money, type WeeklyCost } from "@/lib/cost";
import type { Coverage } from "@/lib/week";
import { SubmitButton } from "@/components/SubmitButton";

function Meter({ label, value, target, color }: { label: string; value: number; target: number; color: string }) {
  const pct = target > 0 ? Math.min(100, Math.round((value / target) * 100)) : 0;
  return (
    <div className="flex-1">
      <div className="flex items-baseline justify-between gap-2">
        <span className="label">{label}</span>
        <span className="whitespace-nowrap text-sm text-ink2">
          <span className="text-lg font-semibold tabular-nums text-ink">{value}</span> of {target}
        </span>
      </div>
      <div className="mt-1.5 h-2 overflow-hidden rounded-full bg-rule2">
        <div
          className="h-full rounded-full transition-[width] duration-[350ms] ease-out motion-reduce:transition-none"
          style={{ width: `${pct}%`, background: color }}
        />
      </div>
    </div>
  );
}

// The headline readout: how much of the week is handled, what it costs, and,
// when lunches are short, the one tap that would cover the most.
export function CoverageMeters({
  start,
  coverage,
  idea,
  waiting,
  cost,
  budget,
}: {
  start: string;
  coverage: Coverage;
  idea: { cookId: string; title: string; multiplier: number; lunches: number } | null;
  waiting: number; // lunches the leftovers on hand could cover right now
  cost: WeeklyCost;
  budget: number; // the week's dinner + lunch budget; 0 hides the comparison
}) {
  const short = coverage.lunchPortions < coverage.lunchTarget;
  const note =
    coverage.dinnersFilled === 0 ? null : !short ? "Lunches are covered." : idea || waiting > 0 ? null : "Add a dinner that reheats well to cover more lunches.";

  return (
    <div className="card p-5">
      <div className="flex gap-6 sm:gap-10">
        <Meter label="Dinners" value={coverage.dinnersFilled} target={coverage.dinnerTarget} color="var(--go)" />
        <Meter label="Lunches" value={coverage.lunchPortions} target={coverage.lunchTarget} color="var(--amber)" />
      </div>

      {short && waiting > 0 && (
        <form action={syncLunches.bind(null, start)} className="mt-4 flex items-center gap-3">
          <p className="min-w-0 flex-1 text-sm leading-snug text-ink2">
            The leftovers already cover {waiting} more {waiting === 1 ? "lunch" : "lunches"}.
          </p>
          <SubmitButton className="btn btn-sm shrink-0" busy="Filling…">Fill {waiting === 1 ? "it" : "them"} in</SubmitButton>
        </form>
      )}

      {short && idea && waiting === 0 && (
        <form action={setMultiplier.bind(null, start, idea.cookId, idea.multiplier)} className="mt-4 flex items-center gap-3">
          <p className="min-w-0 flex-1 text-sm leading-snug text-ink2">
            A {idea.multiplier}× batch of <span className="font-medium text-ink">{idea.title}</span> would cover {idea.lunches} more{" "}
            {idea.lunches === 1 ? "lunch" : "lunches"}.
          </p>
          <SubmitButton className="btn btn-sm shrink-0">Make it {idea.multiplier}×</SubmitButton>
        </form>
      )}

      {(note || cost.total > 0) && (
        <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-sm text-ink2">
          <span>{note}</span>
          {cost.total > 0 && (
            <span>
              <span className={`font-semibold tabular-nums ${budget > 0 && cost.total > budget ? "text-clay" : "text-ink"}`}>{money(cost.total)}</span>
              {budget > 0 ? ` of $${Math.round(budget)} for the week` : " for the week"}
              {cost.unpricedCooks > 0 && (
                <>
                  {", "}
                  <Link href={`/week/${start}/grocery`} className="link">{cost.unpricedCooks} without a price</Link>
                </>
              )}
            </span>
          )}
        </div>
      )}
    </div>
  );
}
