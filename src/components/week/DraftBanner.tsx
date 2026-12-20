import Link from "next/link";
import { Icon } from "@/components/Icon";
import { loadDraft } from "@/lib/week-draft";
import { tzFor, weekStartOfToday } from "@/lib/week";

// Points to a suggested plan that's waiting for this week. Shows nothing when
// there isn't one, or `fallback` if given.
export async function DraftBanner({ household, fallback = null }: { household: string; fallback?: React.ReactNode }) {
  const start = weekStartOfToday(tzFor(household));
  const draft = await loadDraft(household, start);
  if (draft?.status !== "ready" || !draft.plan) return fallback;
  const n = draft.plan.proposals.filter((p) => p.kind === "dinner").length;
  return (
    <Link href={`/week/${start}`} className="mt-4 flex items-center gap-3.5 rounded-2xl bg-go px-5 py-4 text-paper transition-opacity hover:opacity-95">
      <Icon name="sparkle" size={22} />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">Your week is ready to look over</span>
        <span className="block text-sm opacity-85">{n} {n === 1 ? "dinner" : "dinners"} picked, with lunches from the leftovers</span>
      </span>
      <Icon name="right" />
    </Link>
  );
}
