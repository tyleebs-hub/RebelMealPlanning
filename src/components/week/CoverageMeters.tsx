import Link from "next/link";
import { money, type WeeklyCost } from "@/lib/cost";
import type { Coverage } from "@/lib/week";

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

// The headline readout: how much of the week is handled, what it costs, and the
// one thing to do next.
export function CoverageMeters({
  start,
  coverage,
  spare,
  lunchServings,
  cost,
}: {
  start: string;
  coverage: Coverage;
  spare: number;
  lunchServings: number;
  cost: WeeklyCost;
}) {
  const shortBy = Math.max(0, coverage.lunchTarget - coverage.lunchPortions);
  const guidance =
    coverage.dinnersFilled === 0
      ? null
      : shortBy === 0
        ? "Lunches are covered."
        : spare >= lunchServings
          ? `You have ${spare} spare servings cooked. Auto-fill lunches to put them to use.`
          : "Make a bigger batch of an early dinner to cover more lunches.";

  return (
    <div className="card p-5">
      <div className="flex gap-6 sm:gap-10">
        <Meter label="Dinners" value={coverage.dinnersFilled} target={coverage.dinnerTarget} color="var(--go)" />
        <Meter label="Lunches" value={coverage.lunchPortions} target={coverage.lunchTarget} color="var(--amber)" />
      </div>
      {(guidance || cost.total > 0) && (
        <div className="mt-4 flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 text-sm text-ink2">
          <span>{guidance}</span>
          {cost.total > 0 && (
            <span>
              <span className="font-semibold tabular-nums text-ink">{money(cost.total)}</span> this week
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
