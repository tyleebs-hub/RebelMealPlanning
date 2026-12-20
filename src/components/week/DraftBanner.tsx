import Link from "next/link";
import { Icon } from "@/components/Icon";
import { loadDraft, openIdeas } from "@/lib/week-draft";
import { loadWeek } from "@/lib/week-data";
import { tzFor, weekStartOfToday } from "@/lib/week";

// Points to a suggested plan that's waiting for this week. Shows nothing when
// there isn't one, or `fallback` if given.
export async function DraftBanner({ household, fallback = null }: { household: string; fallback?: React.ReactNode }) {
  const start = weekStartOfToday(tzFor(household));
  const draft = await loadDraft(household, start);
  if (draft?.status !== "ready" || !draft.plan) return fallback;
  // Count only what the week page will actually show.
  const n = openIdeas(draft, (await loadWeek(start, household)).slots).length;
  if (n === 0) return fallback;
  return (
    <Link href={`/week/${start}`} className="mt-4 flex items-center gap-3.5 rounded-2xl bg-go px-5 py-4 text-paper transition-opacity hover:opacity-95">
      <Icon name="sparkle" size={22} />
      <span className="min-w-0 flex-1">
        <span className="block font-semibold">A suggested week is waiting</span>
        <span className="block text-sm opacity-85">{n} dinner {n === 1 ? "idea" : "ideas"}. Nothing is added until you choose.</span>
      </span>
      <Icon name="right" />
    </Link>
  );
}
