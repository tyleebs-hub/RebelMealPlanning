import Link from "next/link";
import { redirect } from "next/navigation";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { loadWeek, loadSuggestions, type Vote } from "@/lib/week-data";
import {
  DAYS,
  type Slot,
  addDaysIso,
  biggerBatchIdea,
  computeCoverage,
  dateLabelIso,
  daysGoneBy,
  rebalanceLunches,
  computeLedger,
  dayLabel,
  dayDateLabel,
  dayIndex,
  earliestLunchIndex,
  formatWeekRange,
  isWeekStart,
  weekStartOfToday,
  todayIso,
  dateForDay,
  tzFor,
  SAUCE_ROTATION,
} from "@/lib/week";
import { hueMapForEvents } from "@/lib/hues";
import { recipeCost, weeklyCost, type RecipeCost } from "@/lib/cost";
import { loadBudgets, loadPricesFor } from "@/lib/cost-data";
import { CoverageMeters } from "@/components/week/CoverageMeters";
import { HouseholdSettings } from "@/components/week/HouseholdSettings";
import { GeneratePlan } from "@/components/week/GeneratePlan";
import { PlanChat } from "@/components/week/PlanChat";
import { isAiConfigured } from "@/lib/ai/client";
import { WeekGrid, type DayView, type SlotView } from "@/components/week/WeekGrid";
import { removeSuggestion } from "./actions";
import { LastWeekReview } from "@/components/week/LastWeekReview";
import { loadCookHistory } from "@/lib/cook-history";
import { loadDinnersToRate } from "@/lib/ratings";
import { PingCharity } from "@/components/week/PingCharity";
import { Icon } from "@/components/Icon";
import { publicImageUrl } from "@/lib/storage";
import { loadDraft, openIdeas } from "@/lib/week-draft";
import { currentHousehold, currentSession } from "@/lib/session";
import { loadHouseholdConfig } from "@/lib/household";

export const dynamic = "force-dynamic";

// "?pick=mon-dinner" (from Today's empty cards) opens that slot's picker on arrival.
function parsePick(pick: string | undefined): { day: string; meal: "dinner" | "lunch" } | null {
  const [day, meal] = (pick ?? "").split("-");
  return (DAYS as readonly string[]).includes(day) && (meal === "dinner" || meal === "lunch") ? { day, meal } : null;
}

export default async function WeekPage({ params, searchParams }: { params: Promise<{ start: string }>; searchParams: Promise<{ pick?: string }> }) {
  const { start } = await params;
  const { pick } = await searchParams;
  const household = (await currentHousehold()) ?? "leber";
  const tz = tzFor(household);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(start) || !isWeekStart(start)) {
    redirect(`/week/${weekStartOfToday(tz)}`);
  }

  const showVoting = household === "leber"; // Mom's household has no voting flow
  const session = await currentSession();
  const today = todayIso(tz);
  const thisWeek = weekStartOfToday(tz);
  const [cfg, { cookEvents, slots }, { suggestions }, history, draft, toReview, budgets] = await Promise.all([
    loadHouseholdConfig(household),
    loadWeek(start, household),
    showVoting
      ? loadSuggestions(start, household)
      : { suggestions: [] as Awaited<ReturnType<typeof loadSuggestions>>["suggestions"] },
    loadCookHistory(household),
    isAiConfigured ? loadDraft(household, start) : null,
    start === thisWeek && session ? loadDinnersToRate(household, addDaysIso(start, -7), session.who) : [],
    loadBudgets(household),
  ]);
  const isCharity = session?.who === "charity"; // she votes; the planning chrome is Tyler's
  const sb = getSupabaseAdmin();

  const coverage = computeCoverage(slots, cfg);

  // Weekly cost: sum each planned recipe's ingredient cost, allocate across slots.
  const plannedIds = [...new Set(cookEvents.map((ce) => ce.recipe_id))];
  const recipeCostById = new Map<string, RecipeCost>();
  if (plannedIds.length > 0) {
    const { data: ingRows } = await sb.from("ingredients").select("recipe_id,qty,unit,item").in("recipe_id", plannedIds);
    const prices = await loadPricesFor(household, (ingRows ?? []) as { item: string; unit: string | null }[]);
    const byRecipe = new Map<string, { qty: number | null; unit: string | null; item: string }[]>();
    for (const r of (ingRows ?? []) as { recipe_id: string; qty: number | null; unit: string | null; item: string }[]) {
      (byRecipe.get(r.recipe_id) ?? byRecipe.set(r.recipe_id, []).get(r.recipe_id)!).push(r);
    }
    // A custom plan's flat_cost wins over the ingredient math.
    const flatByRecipe = new Map(cookEvents.map((ce) => [ce.recipe_id, ce.recipe.flat_cost]));
    for (const id of plannedIds) {
      const flat = flatByRecipe.get(id);
      recipeCostById.set(
        id,
        flat != null ? { cost: flat, unpriced: 0, total: 0 } : recipeCost(byRecipe.get(id) ?? [], prices),
      );
    }
  }
  const cost = weeklyCost(cookEvents, slots, recipeCostById, cfg);

  const ledgerById = new Map(cookEvents.map((ce) => [ce.id, computeLedger(ce, slots, cfg)]));
  const eventById = new Map(cookEvents.map((ce) => [ce.id, ce]));
  const slotByKey = new Map(slots.map((s) => [`${s.day}|${s.meal}`, s]));
  const hueMap = hueMapForEvents(cookEvents);

  const prev = addDaysIso(start, -7);
  const next = addDaysIso(start, 7);

  const slotView = (slot: Slot | undefined): SlotView => {
    if (!slot || !slot.fill_type) return { fill: "empty" };
    if (slot.fill_type === "out") return { fill: "out", outLabel: slot.out_label ?? undefined };
    const ce = slot.cook_event_id ? eventById.get(slot.cook_event_id) : undefined;
    const hue = ce ? hueMap.get(ce.id) : undefined;
    if (slot.fill_type === "cook") {
      return {
        fill: "cook",
        title: ce?.recipe.title,
        imageUrl: publicImageUrl(ce?.recipe.image_path),
        hue,
        multiplier: ce?.multiplier,
        // a typed night with nothing left over has no batch worth showing
        produced: ce && !(ce.recipe.source_name === "Custom" && ce.recipe.base_servings <= cfg.dinnerServings) ? ce.recipe.base_servings * ce.multiplier : 0,
        cookEventId: ce?.id,
        recipeId: ce?.recipe_id,
        reheats: ce?.recipe.reheats_well,
        plain: ce?.recipe.source_name === "Custom",
      };
    }
    const led = ce ? ledgerById.get(ce.id) : undefined;
    const early = ce ? dayIndex(slot.day) < earliestLunchIndex({ day: ce.day, kind: ce.kind }) : false;
    return {
      fill: "leftover",
      title: ce?.recipe.title,
      imageUrl: publicImageUrl(ce?.recipe.image_path),
      hue,
      recipeId: ce?.recipe_id,
      sauce: slot.sauce,
      fromDay: ce?.day ? dayLabel(ce.day) : "prep",
      short: (led?.available ?? 0) < 0,
      early,
    };
  };

  const days: DayView[] = DAYS.map((day) => ({
    day,
    isToday: dateForDay(start, day) === today,
    isPast: start === thisWeek && dateForDay(start, day) < today,
    label: dayLabel(day),
    dateLabel: dayDateLabel(start, day),
    dinner: slotView(slotByKey.get(`${day}|dinner`)),
    lunch: slotView(slotByKey.get(`${day}|lunch`)),
  }));

  const pickerCooks = cookEvents.map((ce) => ({
    id: ce.id,
    title: ce.recipe.title,
    day: ce.day ?? "",
    kind: ce.kind,
    available: ledgerById.get(ce.id)?.available ?? 0,
    reheats: ce.recipe.reheats_well,
    hue: hueMap.get(ce.id)!,
  }));
  // The dishes this household makes most, for one-tap adding.
  const regulars = history.slice(0, 12).map((h) => ({
    id: h.id,
    title: h.title,
    imageUrl: publicImageUrl(h.image_path),
    note: [h.times > 1 ? `Made ${h.times} times` : "Made once", h.lastMade ? `last ${dateLabelIso(h.lastMade)}` : null].filter(Boolean).join(", "),
  }));

  // When lunches are short: the one bigger batch that would cover the most.
  const idea = biggerBatchIdea(
    cookEvents.map((ce) => ({ ...ce, title: ce.recipe.title })),
    slots,
    cfg,
    daysGoneBy(start, today),
  );

  // Lunches the leftovers could cover right now but don't yet (a week planned
  // before lunches filled themselves, or days opened up since).
  const waiting = rebalanceLunches(cookEvents, slots, cfg, daysGoneBy(start, today)).add.length;

  // The recipes Tyler has drafted this week — what Charity votes on.
  const plannedRecipes = [
    ...new Map(cookEvents.filter((ce) => ce.recipe.source_name !== "Custom").map((ce) => [ce.recipe_id, ce.recipe.title])).entries(),
  ].map(([id, title]) => ({ id, title }));
  const charityVoteByRecipe = new Map<string, Vote | null>();
  for (const s of suggestions) {
    charityVoteByRecipe.set(s.recipe_id, (s.votes.find((v) => v.who === "charity")?.vote ?? null) as Vote | null);
  }

  // Recipes suggested this week that aren't drafted into the plan yet — the
  // "Charity wants to try this" flag. Once you cook it, it leaves this list.
  const plannedRecipeIds = new Set(cookEvents.map((ce) => ce.recipe_id));
  const charityPicks = suggestions
    // A row with no order is only there to hold votes on a planned dinner, not
    // an idea someone sent.
    .filter((s) => s.sort_order != null && !plannedRecipeIds.has(s.recipe_id))
    .map((s) => ({ id: s.recipe_id, suggestionId: s.id, title: s.recipe.title, note: s.note }));

  // Sauce-variation nudge: cook events feeding 4+ lunch slots (CLAUDE.md).
  const lunchByEvent = new Map<string, number>();
  for (const s of slots) {
    if (s.meal === "lunch" && s.fill_type === "leftover" && s.cook_event_id) {
      lunchByEvent.set(s.cook_event_id, (lunchByEvent.get(s.cook_event_id) ?? 0) + 1);
    }
  }
  const sauceNudges = [...lunchByEvent.entries()]
    .filter(([, n]) => n >= 4)
    .map(([id, n]) => ({ title: eventById.get(id)?.recipe.title ?? "a cook", count: n }));

  // A suggested plan saved for this week, minus any dinner that's been filled
  // in some other way since.
  const openProposals = openIdeas(draft, slots);
  const draftPlan = draft?.plan && openProposals.length ? { ...draft.plan, proposals: openProposals } : null;

  const heading = start === thisWeek ? "This week" : start === addDaysIso(thisWeek, 7) ? "Next week" : start === addDaysIso(thisWeek, -7) ? "Last week" : "Week of";

  return (
    <main className="mx-auto w-full max-w-6xl px-4 py-5 sm:py-8">
      <header className="flex items-center justify-between gap-2">
        <div>
          <p className="label">
            {heading}
            {start !== thisWeek && <Link href={`/week/${thisWeek}`} className="link ml-2.5">Go to this week</Link>}
          </p>
          <h1 className="page-title mt-0.5 whitespace-nowrap">{formatWeekRange(start)}</h1>
        </div>
        <div className="flex items-center">
          <Link href={`/week/${prev}`} className="icon-btn" aria-label="Previous week"><Icon name="left" /></Link>
          <Link href={`/week/${next}`} className="icon-btn -mr-2" aria-label="Next week"><Icon name="right" /></Link>
        </div>
      </header>

      <div className="mt-4">
        <CoverageMeters start={start} coverage={coverage} idea={idea} waiting={waiting} cost={cost} budget={budgets.dinner + budgets.lunch} />
      </div>

      {sauceNudges.map((n) => (
        <p key={n.title} className="mt-3 rounded-2xl px-4 py-3 text-sm" style={{ background: "var(--amber-soft)", color: "var(--amber-text)" }}>
          <strong className="font-semibold">{n.title}</strong> is lunch {n.count} times. Change up the sauce so it doesn&apos;t get old: {SAUCE_ROTATION.join(", ")}.
        </p>
      ))}

      {showVoting && charityPicks.length > 0 && (
        <section className="card mt-4 p-5">
          <h2 className="section-title">Charity wants to try</h2>
          <ul className="mt-2 divide-y divide-rule2">
            {charityPicks.map((p) => (
              <li key={p.suggestionId} className="flex items-center justify-between gap-3 py-1">
                <Link href={`/recipes/${p.id}`} className="min-w-0 py-1.5 hover:text-go">
                  <span className="block font-medium">{p.title}</span>
                  {p.note && <span className="text-sm text-ink2">{p.note}</span>}
                </Link>
                <form action={removeSuggestion.bind(null, start, p.suggestionId)}>
                  <button aria-label={`Remove ${p.title}`} className="icon-btn -mr-2"><Icon name="close" size={18} /></button>
                </form>
              </li>
            ))}
          </ul>
          <p className="mt-2 text-sm text-ink2">Add one to a dinner below and it leaves this list.</p>
        </section>
      )}

      {toReview.length > 0 && (
        <LastWeekReview
          weekKey={addDaysIso(start, -7)}
          dishes={toReview.map((r) => ({ id: r.id, title: r.title, imageUrl: publicImageUrl(r.image_path) }))}
        />
      )}

      {/* The week: tap a slot to fill it */}
      <section className="mt-8">
        {isAiConfigured ? (
          <GeneratePlan key={start} start={start} title="Meals" initialPlan={draftPlan} fromSunday={draft?.from === "sunday"} />
        ) : (
          <h2 className="section-title">Meals</h2>
        )}
        <WeekGrid start={start} days={days} initialPick={parsePick(pick)} cooks={pickerCooks} regulars={regulars} servings={{ dinner: cfg.dinnerServings, lunch: cfg.lunchServings }} sauces={SAUCE_ROTATION} aiEnabled={isAiConfigured} />
      </section>

      {cookEvents.length > 0 && (
        <Link href={`/week/${start}/grocery`} className="btn mt-4 w-full sm:w-auto">
          <Icon name="grocery" size={18} /> Grocery list
        </Link>
      )}

      {isAiConfigured && <PlanChat start={start} />}

      {/* Charity's votes: she votes on whatever you've drafted above */}
      {showVoting && !isCharity && (
        <section className="mt-10">
          <h2 className="section-title">Charity&apos;s votes</h2>
          {plannedRecipes.length === 0 ? (
            <p className="mt-1.5 text-sm text-ink2">Once there are meals on the week, send her the list to vote on.</p>
          ) : (
            <ul className="card mt-3 divide-y divide-rule2 px-4">
              {plannedRecipes.map((r) => {
                const v = charityVoteByRecipe.get(r.id) ?? null;
                const tone =
                  v === "yes" ? "var(--go)" : v === "pass" ? "var(--clay-bg)" : v === "sure" ? "var(--amber-text)" : "var(--ink2)";
                return (
                  <li key={r.id} className="flex items-center justify-between gap-4 py-3 text-[0.9375rem]">
                    <span>{r.title}</span>
                    <span className="shrink-0 text-sm font-medium" style={{ color: tone }}>
                      {v === "yes" ? "Yes!" : v === "pass" ? "Pass" : v === "sure" ? "Sure" : "No vote yet"}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
          <PingCharity />
        </section>
      )}

      <HouseholdSettings start={start} initial={cfg} budgets={budgets} />
    </main>
  );
}
