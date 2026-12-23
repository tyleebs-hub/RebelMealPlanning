import Link from "next/link";
import { redirect } from "next/navigation";
import { currentSession } from "@/lib/session";
import { loadSuggestions, loadWeek, type Vote, type Who } from "@/lib/week-data";
import { DAYS, addDaysIso, dayLabel, formatWeekRange, isWeekStart, weekStartOfToday, tzFor, type Day } from "@/lib/week";
import { VoteButtons } from "@/components/week/VoteButtons";
import { SuggestRecipe } from "@/components/week/SuggestRecipe";
import { SwapSheet } from "@/components/week/SwapSheet";
import { removeSuggestion } from "@/app/week/[start]/actions";
import { isAiConfigured } from "@/lib/ai/client";
import { DishArt } from "@/components/DishArt";
import { hueForRecipe } from "@/lib/hues";
import { publicImageUrl } from "@/lib/storage";

import { DraftBanner } from "@/components/week/DraftBanner";
import { loadDraft } from "@/lib/week-draft";
import { LastWeekReview } from "@/components/week/LastWeekReview";
import { loadDinnersToRate } from "@/lib/ratings";
import { Icon } from "@/components/Icon";

export const dynamic = "force-dynamic";

const WHO_LABEL: Record<Who, string> = { tyler: "Tyler", charity: "Charity" };

export default async function VotePage({
  searchParams,
}: {
  searchParams: Promise<{ w?: string }>;
}) {
  const session = await currentSession();
  if (!session) redirect("/login");
  // Voting is a Leber-household flow (Tyler + Charity). Mom has no vote page.
  if (session.household !== "leber") redirect("/today");
  const me: Who = session.who === "charity" ? "charity" : "tyler";
  const other: Who = me === "tyler" ? "charity" : "tyler";

  const { w } = await searchParams;
  const weekStartNow = weekStartOfToday(tzFor(session.household));
  const start = w && /^\d{4}-\d{2}-\d{2}$/.test(w) && isWeekStart(w) ? w : weekStartNow;
  const thisWeek = start === weekStartNow;
  const upcoming = start > weekStartNow;

  const [{ suggestions }, { cookEvents, slots }, toReview, draft] = await Promise.all([
    loadSuggestions(start, session.household),
    loadWeek(start, session.household),
    // Charity lands here, not on the week, so last week's question comes to her.
    thisWeek && session.who === "charity" ? loadDinnersToRate(session.household, addDaysIso(start, -7), session.who) : [],
    thisWeek && me === "tyler" ? loadDraft(session.household, start) : null,
  ]);

  const eventById = new Map(cookEvents.map((c) => [c.id, c]));
  const slotByKey = new Map(slots.map((s) => [`${s.day}|${s.meal}`, s]));
  const prev = addDaysIso(start, -7);
  const next = addDaysIso(start, 7);

  const slotText = (day: string, meal: "dinner" | "lunch") => {
    const s = slotByKey.get(`${day}|${meal}`);
    if (!s || !s.fill_type) return null;
    if (s.fill_type === "out") return s.out_label || "Out";
    const title = s.cook_event_id ? eventById.get(s.cook_event_id)?.recipe.title : null;
    if (s.fill_type === "leftover" && meal === "lunch" && s.sauce) return `${title ?? "Leftover"} · ${s.sauce}`;
    return title ?? (s.fill_type === "leftover" ? "Leftover" : "Cooking");
  };

  const hasPlan = slots.some((s) => s.fill_type);

  // The recipes Tyler drafted this week — distinct across all cooks — are what
  // Charity votes on. No manual "suggestions" step.
  // In the order they'll be eaten, each with its night.
  const dinnerDay = new Map<string, string>();
  for (const d of DAYS) {
    const s = slotByKey.get(`${d}|dinner`);
    const ce = s?.fill_type === "cook" && s.cook_event_id ? eventById.get(s.cook_event_id) : undefined;
    if (ce && !dinnerDay.has(ce.recipe_id)) dinnerDay.set(ce.recipe_id, d);
  }
  const order = (id: string) => (dinnerDay.has(id) ? DAYS.indexOf(dinnerDay.get(id) as Day) : 99);
  const plannedRecipes = [
    // Typed nights ("in n out") aren't dishes to vote on.
    ...new Map(cookEvents.filter((c) => c.recipe.source_name !== "Custom").map((c) => [c.recipe_id, c.recipe])).entries(),
  ]
    .map(([id, recipe]) => ({ id, title: recipe.title, image_path: recipe.image_path, day: dinnerDay.get(id) ?? null }))
    .sort((a, b) => order(a.id) - order(b.id));

  const voteByRecipe = new Map<string, { mine: Vote | null; theirs: Vote | null }>();
  for (const s of suggestions) {
    voteByRecipe.set(s.recipe_id, {
      mine: (s.votes.find((v) => v.who === me)?.vote ?? null) as Vote | null,
      theirs: (s.votes.find((v) => v.who === other)?.vote ?? null) as Vote | null,
    });
  }

  const votedCount = plannedRecipes.filter((r) => voteByRecipe.get(r.id)?.mine).length;
  const pct = plannedRecipes.length ? Math.round((votedCount / plannedRecipes.length) * 100) : 0;

  // Ideas suggested this week that Tyler hasn't drafted into the plan yet.
  const plannedIds = new Set(cookEvents.map((c) => c.recipe_id));
  const sentIdeas = suggestions
    .filter((s) => s.sort_order != null && !plannedIds.has(s.recipe_id)) // not the rows that only hold votes
    .map((s) => ({ id: s.recipe_id, suggestionId: s.id, title: s.recipe.title, note: s.note }));

  return (
    <main className="mx-auto w-full max-w-xl px-4 py-5 sm:py-8">
      <header className="flex items-center justify-between gap-2">
        <div>
          <p className="label">{formatWeekRange(start)}</p>
          <h1 className="page-title mt-0.5">{thisWeek ? "What sounds good?" : upcoming ? "Coming up" : "What we ate"}</h1>
        </div>
        <div className="flex items-center">
          <Link href={`/vote?w=${prev}`} className="icon-btn" aria-label="Previous week"><Icon name="left" /></Link>
          <Link href={`/vote?w=${next}`} className="icon-btn -mr-2" aria-label="Next week"><Icon name="right" /></Link>
        </div>
      </header>

      {thisWeek && me === "tyler" && <DraftBanner start={start} draft={draft} slots={slots} />}

      {toReview.length > 0 && (
        <LastWeekReview
          weekKey={addDaysIso(start, -7)}
          dishes={toReview.map((r) => ({ id: r.id, title: r.title, imageUrl: publicImageUrl(r.image_path) }))}
        />
      )}

      {plannedRecipes.length > 0 ? (
        <section className="mt-4">
          <div className="flex items-center gap-3">
            <div className="h-2 flex-1 overflow-hidden rounded-full bg-rule2">
              <div className="h-full rounded-full bg-go transition-[width] duration-300 ease-out motion-reduce:transition-none" style={{ width: `${pct}%` }} />
            </div>
            <span className="text-sm text-ink2">{votedCount} of {plannedRecipes.length} voted</span>
          </div>
          <p className="mt-2 text-sm text-ink2" role="status">
            {votedCount === plannedRecipes.length
              ? `All voted. ${WHO_LABEL[other]} can see your picks.`
              : `Voting as ${WHO_LABEL[me]}.`}
          </p>

          <ul className="mt-4 flex flex-col gap-4">
            {plannedRecipes.map((r) => {
              const votes = voteByRecipe.get(r.id);
              return (
                <li key={r.id} className="card overflow-hidden">
                  <DishArt imageUrl={publicImageUrl(r.image_path)} title={r.title} hue={hueForRecipe(r.id)} banner />
                  <div className="p-4">
                    {r.day && <p className="label">{dayLabel(r.day as Day)}</p>}
                    <h2 className="section-title">{r.title}</h2>
                    {votes?.theirs && (
                      <p className="mt-0.5 text-sm text-ink2">{WHO_LABEL[other]} said {votes.theirs}</p>
                    )}
                    <div className="mt-3">
                      <VoteButtons start={start} recipeId={r.id} current={votes?.mine ?? null} />
                    </div>
                  </div>
                </li>
              );
            })}
          </ul>
        </section>
      ) : (
        <div className="card mt-4 p-6 text-center">
          <p className="font-medium">{thisWeek || upcoming ? "Nothing to vote on yet" : "Nothing was cooked this week"}</p>
          {(thisWeek || upcoming) && <p className="mt-1 text-sm text-ink2">Meals show up here as soon as they&apos;re on the week.</p>}
        </div>
      )}

      {thisWeek && (
        <>
          <SuggestRecipe start={start} />
          {sentIdeas.length > 0 && (
            <section className="mt-6">
              <h2 className="section-title">Ideas you&apos;ve sent</h2>
              <ul className="card mt-2.5 divide-y divide-rule2 px-4">
                {sentIdeas.map((s) => (
                  <li key={s.suggestionId} className="flex items-center justify-between gap-3 py-1.5">
                    <span className="min-w-0 py-1">
                      <span className="block font-medium leading-snug">{s.title}</span>
                      {s.note && <span className="text-sm text-ink2">{s.note}</span>}
                    </span>
                    <form action={removeSuggestion.bind(null, start, s.suggestionId)}>
                      <button aria-label={`Remove ${s.title}`} className="icon-btn -mr-2"><Icon name="close" size={18} /></button>
                    </form>
                  </li>
                ))}
              </ul>
            </section>
          )}
        </>
      )}

      {hasPlan && (
        <section className="mt-8">
          <h2 className="section-title">{thisWeek ? "The plan" : "The week"}</h2>
          <ul className="card mt-2.5 divide-y divide-rule2 px-4">
            {DAYS.map((day) => {
              const dinner = slotText(day, "dinner");
              const lunch = slotText(day, "lunch");
              const dinnerSlot = slotByKey.get(`${day}|dinner`);
              const canSwap =
                thisWeek && isAiConfigured && (dinnerSlot?.fill_type === "cook" || dinnerSlot?.fill_type === "leftover");
              return (
                <li key={day} className="flex items-center gap-3 py-3">
                  <span className="w-10 shrink-0 self-start pt-px text-sm text-ink2">{dayLabel(day).slice(0, 3)}</span>
                  <span className="min-w-0 flex-1">
                    <span className={`block leading-snug ${dinner ? "font-medium" : "text-ink2"}`}>{dinner ?? "Open"}</span>
                    {lunch && <span className="text-sm text-ink2">Lunch: {lunch}</span>}
                  </span>
                  {canSwap && <SwapSheet start={start} day={day} meal="dinner">Swap</SwapSheet>}
                </li>
              );
            })}
          </ul>
        </section>
      )}
    </main>
  );
}
