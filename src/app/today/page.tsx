import Link from "next/link";
import { redirect } from "next/navigation";
import { after } from "next/server";
import { currentSession } from "@/lib/session";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { loadWeek } from "@/lib/week-data";
import { loadDraft } from "@/lib/week-draft";
import {
  addDaysIso,
  dateLabelIso,
  dayLabel,
  dayNameOf,
  weekStartOf,
  todayIso,
  tzFor,
} from "@/lib/week";
import type { Ingredient, Step } from "@/lib/types";
import { publicImageUrl } from "@/lib/storage";
import { DishArt } from "@/components/DishArt";
import { ScaledIngredients } from "@/components/ScaledIngredients";
import { hueForRecipe } from "@/lib/hues";
import { TimeLine } from "@/components/recipe-meta";
import { DraftBanner } from "@/components/week/DraftBanner";
import { Icon } from "@/components/Icon";
import { StepList } from "@/components/StepList";
import { BatchScope } from "@/components/Batch";
import { StartCooking } from "@/components/cook/StartCooking";
import { StarRating } from "@/components/StarRating";
import { loadRatings, type RatingEntry } from "@/lib/ratings";
import { stampLastMade } from "@/lib/last-made";
import { loadHouseholdConfig } from "@/lib/household";
import type { Recipe } from "@/lib/types";

export const dynamic = "force-dynamic";

export default async function TodayPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const session = await currentSession();
  if (!session) redirect("/login");

  const { d } = await searchParams;
  const today = todayIso(tzFor(session.household));
  const date = d && /^\d{4}-\d{2}-\d{2}$/.test(d) ? d : today;
  const isToday = date === today;
  const weekStart = weekStartOf(date);
  const dayName = dayNameOf(date);

  // This is the page the app opens to, so it waits on the database twice at
  // most: once for the week, once for the day's recipes and ratings.
  const [{ cookEvents, slots }, { lunchServings }, draft] = await Promise.all([
    loadWeek(weekStart, session.household),
    loadHouseholdConfig(session.household),
    isToday ? loadDraft(session.household, weekStart) : null,
  ]);
  // Past cooks count as made. Nothing here shows it, so it runs once the page is out.
  after(() => stampLastMade(session.household, today));
  const eventById = new Map(cookEvents.map((c) => [c.id, c]));
  const dinner = slots.find((s) => s.day === dayName && s.meal === "dinner");
  const lunch = slots.find((s) => s.day === dayName && s.meal === "lunch");

  // Ratings for the dishes on this day (only once the day has come).
  // A meal can be rated once it's been eaten: any earlier day, or today once
  // its time has come (lunch from noon, dinner from 5).
  const hourNow = Number(new Intl.DateTimeFormat("en-US", { timeZone: tzFor(session.household), hour: "numeric", hourCycle: "h23" }).format(new Date()));
  const canRate = date <= today;
  const eaten = (m: "lunch" | "dinner") => date < today || (isToday && hourNow >= (m === "lunch" ? 12 : 17));
  const shownRecipeIds = [dinner, lunch]
    .map((s) => (s?.cook_event_id ? eventById.get(s.cook_event_id)?.recipe_id : undefined))
    .filter((x): x is string => Boolean(x));

  // Recipes to pull up in full: the dinner cook, plus a lunch that's cooked fresh.
  const cookIds = [dinner, lunch]
    .filter((s) => s?.fill_type === "cook" && s.cook_event_id)
    .map((s) => eventById.get(s!.cook_event_id!)?.recipe_id)
    .filter((x): x is string => Boolean(x));

  const ingredientsBy: Record<string, Ingredient[]> = {};
  const stepsBy: Record<string, Step[]> = {};
  const recipeBy: Record<string, Recipe> = {};
  const loadRecipes = async () => {
    if (cookIds.length === 0) return;
    const sb = getSupabaseAdmin();
    const [{ data: recs }, { data: ings }, { data: steps }] = await Promise.all([
      sb.from("recipes").select("*").in("id", cookIds),
      sb.from("ingredients").select("*").in("recipe_id", cookIds).order("sort_order"),
      sb.from("steps").select("*").in("recipe_id", cookIds).order("sort_order"),
    ]);
    for (const r of (recs ?? []) as Recipe[]) recipeBy[r.id] = r;
    for (const i of (ings ?? []) as Ingredient[]) (ingredientsBy[i.recipe_id] ??= []).push(i);
    for (const s of (steps ?? []) as Step[]) (stepsBy[s.recipe_id] ??= []).push(s);
  };
  const [ratings] = await Promise.all([
    canRate ? loadRatings([...new Set(shownRecipeIds)]) : new Map<string, RatingEntry[]>(),
    loadRecipes(),
  ]);
  const rate = canRate ? { who: session.who, ratings } : null;

  const prev = addDaysIso(date, -1);
  const next = addDaysIso(date, 1);

  const meal = (label: string, slot: typeof dinner) => (
    <MealBlock
      label={label}
      pickHref={`/week/${weekStart}?pick=${dayName}-${label.toLowerCase()}`}
      slot={slot}
      event={slot?.cook_event_id ? eventById.get(slot.cook_event_id) : undefined}
      recipeBy={recipeBy}
      ingredientsBy={ingredientsBy}
      stepsBy={stepsBy}
      rate={eaten(label === "Lunch" ? "lunch" : "dinner") ? rate : null}
      lunchServings={lunchServings}
    />
  );

  return (
    <main className="mx-auto w-full max-w-2xl px-4 py-5 sm:py-8">
      <header className="flex items-center justify-between gap-2">
        <div>
          <p className="label">{isToday ? "Today" : dateLabelIso(date)}</p>
          <h1 className="page-title mt-0.5">{dayLabel(dayName)}</h1>
        </div>
        <div className="flex items-center">
          {!isToday && <Link href="/today" className="btn btn-sm btn-quiet">Today</Link>}
          <Link href={`/today?d=${prev}`} className="icon-btn" aria-label="Previous day"><Icon name="left" /></Link>
          <Link href={`/today?d=${next}`} className="icon-btn -mr-2" aria-label="Next day"><Icon name="right" /></Link>
        </div>
      </header>

      {isToday && (
        <DraftBanner
          start={weekStart}
          draft={draft}
          slots={slots}
          fallback={
            cookEvents.length === 0 && (
              <Link href={`/week/${weekStart}`} className="card mt-4 flex items-center gap-3.5 px-5 py-4 hover:border-go">
                <Icon name="week" size={22} className="text-go" />
                <span className="min-w-0 flex-1">
                  <span className="block font-semibold">Nothing planned this week yet</span>
                  <span className="block text-sm text-ink2">Pick dinners and lunches fill in from the leftovers</span>
                </span>
                <Icon name="right" className="text-ink2" />
              </Link>
            )
          }
        />
      )}

      {meal("Lunch", lunch)}
      {meal("Dinner", dinner)}

      <Link href={`/week/${weekStart}`} className="btn mt-6 w-full">
        <Icon name="week" size={18} /> See the whole week
      </Link>
    </main>
  );
}

type SlotLike = { fill_type: "cook" | "leftover" | "out" | null; out_label: string | null; sauce: string | null } | undefined;
type EventLike = { recipe_id: string; multiplier: number; day: string | null; recipe: { title: string; base_servings: number; image_path: string | null } } | undefined;
type RateCtx = { who: string; ratings: Map<string, RatingEntry[]> } | null;

function Rating({ rate, recipeId }: { rate: RateCtx; recipeId: string }) {
  if (!rate) return null;
  const entries = rate.ratings.get(recipeId) ?? [];
  const mine = entries.find((e) => e.who === rate.who)?.stars ?? null;
  return (
    <div className="mt-3 border-t border-rule2 pt-3">
      <StarRating key={`${recipeId}-${mine}`} recipeId={recipeId} mine={mine} others={entries.filter((e) => e.who !== rate.who)} />
    </div>
  );
}

function MealBlock({
  label,
  pickHref,
  slot,
  event,
  recipeBy,
  ingredientsBy,
  stepsBy,
  rate,
  lunchServings,
}: {
  label: string;
  pickHref: string;
  slot: SlotLike;
  event: EventLike;
  recipeBy: Record<string, Recipe>;
  ingredientsBy: Record<string, Ingredient[]>;
  stepsBy: Record<string, Step[]>;
  rate: RateCtx;
  lunchServings: number;
}) {
  if (!slot?.fill_type) {
    return (
      <Link href={pickHref} className="mt-4 flex items-center gap-3 rounded-2xl border border-dashed border-rule p-5 transition-colors hover:border-ink2">
        <span className="min-w-0 flex-1">
          <span className="label block">{label}</span>
          <span className="mt-1 block text-ink2">Nothing planned. Pick something</span>
        </span>
        <Icon name="plus" className="text-ink2" />
      </Link>
    );
  }

  if (slot.fill_type === "out") {
    return (
      <section className="card mt-4 p-5">
        <div className="label">{label}</div>
        <p className="section-title mt-0.5">{slot.out_label || "Out"}</p>
      </section>
    );
  }

  const recipe = event ? recipeBy[event.recipe_id] : undefined;
  const title = event?.recipe.title ?? "Leftover";

  if (slot.fill_type === "leftover") {
    return (
      <section className="card mt-4 p-5">
        <div className="label">{label}, leftovers</div>
        <p className="section-title mt-0.5">{title}</p>
        <p className="mt-1 text-sm text-ink2">
          From {event?.day ? dayLabel(event.day as never) : "a prep batch"}. Reheat {lunchServings} servings{slot.sauce ? ` with ${slot.sauce}` : ""}.
        </p>
        {event && (
          <Link href={`/recipes/${event.recipe_id}`} className="link mt-2 inline-block text-sm">
            View recipe
          </Link>
        )}
        {event && <Rating rate={rate} recipeId={event.recipe_id} />}
      </section>
    );
  }

  // cook — pull the recipe up in full
  const ings = recipe ? ingredientsBy[recipe.id] ?? [] : [];
  const steps = recipe ? stepsBy[recipe.id] ?? [] : [];
  const produced = event ? event.recipe.base_servings * event.multiplier : 0;
  const imageUrl = event ? publicImageUrl(event.recipe.image_path) : null;

  return (
    <section className="card mt-4 overflow-hidden">
      {imageUrl && <DishArt imageUrl={imageUrl} title={title} hue={hueForRecipe(event!.recipe_id)} />}
      <div className="p-5">
        <div className="label">{label}{event && event.multiplier > 1 ? `, ${event.multiplier}× batch` : ""}</div>
        <div className="mt-1 flex items-start justify-between gap-3">
          <h2 className="page-title !text-2xl">
            {event ? <Link href={`/recipes/${event.recipe_id}`} className="hover:underline">{title}</Link> : title}
          </h2>
        </div>
        {recipe && (
          <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-sm text-ink2">
            <TimeLine recipe={recipe} />
            <span>Makes {produced} servings</span>
          </div>
        )}
        {event && <Rating rate={rate} recipeId={event.recipe_id} />}

        <BatchScope key={`${event?.recipe_id}-${event?.multiplier}`} initial={event?.multiplier ?? 1}>
        {event && steps.length > 0 && (
          <div className="mt-4">
            <StartCooking recipeId={event.recipe_id} title={title} initial={event.multiplier} className="btn btn-primary w-full !min-h-12" />
          </div>
        )}

        {ings.length > 0 && (
          <div className="mt-7">
            <h3 className="section-title">Ingredients</h3>
            <ScaledIngredients ingredients={ings} baseServings={recipe?.base_servings} initial={event?.multiplier ?? 1} />
          </div>
        )}

        {steps.length > 0 && (
          <div className="mt-7">
            <h3 className="section-title">Steps</h3>
            <StepList steps={steps.map((s) => s.body ?? "")} ingredients={ings} />
          </div>
        )}
        </BatchScope>
      </div>
    </section>
  );
}
