import { DEFAULT_CONFIG, type HouseholdConfig, type MealType } from "@/lib/types";

// ---- days -------------------------------------------------------------------
// Weeks run Sunday -> Saturday. DAYS is in display order AND its index is each
// day's offset from the week start (a Sunday), so date math keys off it directly.
export const DAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type Day = (typeof DAYS)[number];
export type Meal = "lunch" | "dinner";

const DAY_LABEL: Record<Day, string> = {
  mon: "Monday",
  tue: "Tuesday",
  wed: "Wednesday",
  thu: "Thursday",
  fri: "Friday",
  sat: "Saturday",
  sun: "Sunday",
};
export const dayLabel = (d: Day) => DAY_LABEL[d];

// ---- date math (calendar dates as YYYY-MM-DD, UTC-based to avoid drift) ------
// "Today" must be computed in the household's own timezone, not the server's:
// Vercel runs in UTC, so a naive new Date() reads a day ahead every evening out
// west. The Lebers are Pacific; Mom's household is in Utah (Mountain).
const HOUSEHOLD_TZ: Record<string, string> = {
  leber: "America/Los_Angeles",
  mom: "America/Denver",
};
export const tzFor = (household: string): string =>
  HOUSEHOLD_TZ[household] ?? "America/Los_Angeles";

// The Sunday that starts the current week in the given timezone.
export function weekStartOfToday(tz: string): string {
  return weekStartOf(todayIso(tz));
}

export function addDaysIso(iso: string, n: number): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() + n);
  return dt.toISOString().slice(0, 10);
}

// A valid week start is a Sunday.
export function isWeekStart(iso: string): boolean {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).getUTCDay() === 0;
}

// en-CA formats as YYYY-MM-DD; the timeZone makes it that zone's calendar date.
export function todayIso(tz: string): string {
  return new Intl.DateTimeFormat("en-CA", { timeZone: tz }).format(new Date());
}

// The Sunday (week start) that contains a given date.
export function weekStartOf(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  const dt = new Date(Date.UTC(y, m - 1, d));
  dt.setUTCDate(dt.getUTCDate() - dt.getUTCDay()); // 0=Sun..6=Sat, back to Sunday
  return dt.toISOString().slice(0, 10);
}

// The day-of-week name for a date. DAYS is Sunday-first, matching getUTCDay.
export function dayNameOf(iso: string): Day {
  const [y, m, d] = iso.split("-").map(Number);
  return DAYS[new Date(Date.UTC(y, m - 1, d)).getUTCDay()];
}

// Days of the week starting `start` that are over as of `today`. Only the current
// week has any: future weeks are all ahead, and a past week is left open so it
// can still be filled in after the fact.
export function daysGoneBy(start: string, today: string, includeToday = false): Day[] {
  if (weekStartOf(today) !== start) return [];
  return DAYS.filter((_, i) => {
    const date = addDaysIso(start, i);
    return date < today || (includeToday && date === today);
  });
}

export function dateForDay(weekStartIso: string, day: Day): string {
  return addDaysIso(weekStartIso, DAYS.indexOf(day));
}

function fmtShort(iso: string): string {
  const [y, m, d] = iso.split("-").map(Number);
  return new Date(Date.UTC(y, m - 1, d)).toLocaleDateString("en-US", {
    month: "short",
    day: "numeric",
    timeZone: "UTC",
  });
}

export function formatWeekRange(weekStartIso: string): string {
  return `${fmtShort(weekStartIso)} – ${fmtShort(addDaysIso(weekStartIso, 6))}`;
}

export function dayDateLabel(weekStartIso: string, day: Day): string {
  return fmtShort(dateForDay(weekStartIso, day));
}

export function dateLabelIso(iso: string): string {
  return fmtShort(iso);
}

// ---- rows -------------------------------------------------------------------
export type CookRecipe = {
  id: string;
  title: string;
  image_path: string | null;
  base_servings: number;
  reheats_well: boolean;
  is_component: boolean;
  scales_cheaply: boolean;
  meal_types: MealType[];
  active_min: number | null;
  total_min: number | null;
  flat_cost: number | null;
  source_name?: string | null; // "Custom" = a typed night, not a real recipe
};

export type CookEvent = {
  id: string;
  week_id: string;
  recipe_id: string;
  multiplier: number;
  day: Day | null;
  kind: "dinner" | "prep";
  recipe: CookRecipe;
};

export type Slot = {
  id: string;
  week_id: string;
  day: Day;
  meal: Meal;
  fill_type: "cook" | "leftover" | "out" | null;
  cook_event_id: string | null;
  out_label: string | null;
  sauce: string | null;
};

// ---- ledger (see CLAUDE.md > Ledger math) -----------------------------------
export type Ledger = {
  produced: number;
  reserved: number;
  claimed: number;
  available: number;
};

export function computeLedger(ce: CookEvent, slots: Slot[], cfg: HouseholdConfig = DEFAULT_CONFIG): Ledger {
  const produced = ce.recipe.base_servings * ce.multiplier;
  // A cook eaten fresh at lunch uses a lunch's worth of its own batch.
  const ownLunch = slots.some((s) => s.cook_event_id === ce.id && s.fill_type === "cook" && s.meal === "lunch");
  const reserved = ce.kind === "dinner" ? cfg.dinnerServings : ownLunch ? cfg.lunchServings : 0;
  const claimed =
    slots.filter((s) => s.cook_event_id === ce.id && s.fill_type === "leftover").length *
    cfg.lunchServings;
  return { produced, reserved, claimed, available: produced - reserved - claimed };
}

// ---- coverage (the headline readout) ----------------------------------------
export type Coverage = {
  dinnersFilled: number;
  dinnerTarget: number;
  lunchPortions: number;
  lunchTarget: number;
};

export function computeCoverage(slots: Slot[], cfg: HouseholdConfig = DEFAULT_CONFIG): Coverage {
  const filled = (meal: Meal) =>
    slots.filter(
      (s) => s.meal === meal && (s.fill_type === "cook" || s.fill_type === "leftover"),
    ).length;
  return {
    dinnersFilled: filled("dinner"),
    dinnerTarget: cfg.targetDinners,
    lunchPortions: filled("lunch") * cfg.lunchServings,
    lunchTarget: cfg.targetLunches * cfg.lunchServings,
  };
}

export const SAUCE_ROTATION = ["chimichurri", "teriyaki", "chipotle mayo", "pesto"];

// A cook's leftovers can't be eaten before it's made. A dinner cooked in the
// evening is available the NEXT day's lunch onward; a prep batch is available
// from its own day. Returns the earliest lunch day-index the cook can feed
// (0 = available all week, e.g. a cook with no day set).
export function earliestLunchIndex(cook: { day: Day | null; kind: "dinner" | "prep" }): number {
  if (!cook.day) return 0;
  const d = DAYS.indexOf(cook.day);
  if (d < 0) return 0;
  return d + (cook.kind === "dinner" ? 1 : 0);
}

export const dayIndex = (d: Day): number => DAYS.indexOf(d);

// ---- lunches from leftovers ---------------------------------------------------
export type LunchSource = {
  id: string;
  multiplier: number;
  kind: "dinner" | "prep";
  day: Day | null;
  recipe: { base_servings: number; reheats_well: boolean };
};
type SlotLite = Pick<Slot, "day" | "meal" | "fill_type" | "cook_event_id">;

// Weekdays first: packed lunches are a workday thing. Weekend days only get one
// if the week is still short after that.
const LUNCH_ORDER: Day[] = ["mon", "tue", "wed", "thu", "fri", "sat", "sun"];

const spareOf = (c: LunchSource, cfg: HouseholdConfig) =>
  c.recipe.base_servings * c.multiplier - (c.kind === "dinner" ? cfg.dinnerServings : 0);

// Give empty lunch days the reheatable cook with the most spare servings that's
// already been made by then, until the week's lunch goal is met. The one set of
// rules for both the real plan and the lunches shown on a suggested plan.
export function assignLunches(
  cooks: LunchSource[],
  slots: SlotLite[],
  cfg: HouseholdConfig = DEFAULT_CONFIG,
  skip: readonly Day[] = [], // days already gone by: never filled after the fact
): { day: Day; cookId: string }[] {
  const spare = new Map(cooks.map((c) => [c.id, spareOf(c, cfg)]));
  for (const s of slots) {
    const eats = s.fill_type === "leftover" || (s.fill_type === "cook" && s.meal === "lunch");
    if (eats && s.cook_event_id) {
      spare.set(s.cook_event_id, (spare.get(s.cook_event_id) ?? 0) - cfg.lunchServings);
    }
  }
  const lunches = slots.filter((s) => s.meal === "lunch" && s.fill_type);
  const filled = new Set(lunches.map((s) => s.day));
  let wanted = cfg.targetLunches - lunches.filter((s) => s.fill_type !== "out").length;

  const out: { day: Day; cookId: string }[] = [];
  for (const day of LUNCH_ORDER) {
    if (wanted <= 0) break;
    if (filled.has(day) || skip.includes(day)) continue;
    const i = DAYS.indexOf(day);
    let best: string | null = null;
    let bestSpare = cfg.lunchServings - 1;
    for (const c of cooks) {
      if (!c.recipe.reheats_well || earliestLunchIndex(c) > i) continue;
      const n = spare.get(c.id) ?? 0;
      if (n > bestSpare) {
        best = c.id;
        bestSpare = n;
      }
    }
    if (!best) continue;
    spare.set(best, bestSpare - cfg.lunchServings);
    out.push({ day, cookId: best });
    wanted--;
  }
  return out.sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day));
}

// Keep lunches in step with what's cooked. Drops leftover lunches their cook can
// no longer cover (a smaller batch, or the cook moved to a later day), then
// fills what's open. Runs after every change to the week's cooking.
export function rebalanceLunches(
  cooks: LunchSource[],
  slots: SlotLite[],
  cfg: HouseholdConfig = DEFAULT_CONFIG,
  skip: readonly Day[] = [],
): { remove: Day[]; add: { day: Day; cookId: string }[] } {
  const byId = new Map(cooks.map((c) => [c.id, c]));
  const remove = new Set<Day>();
  const mine = (id: string) =>
    slots
      .filter((s) => s.meal === "lunch" && s.fill_type === "leftover" && s.cook_event_id === id)
      .sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day));

  for (const c of cooks) {
    const other = slots.filter(
      (s) => s.cook_event_id === c.id && (s.meal === "lunch" ? s.fill_type === "cook" : s.fill_type === "leftover"),
    ).length;
    let room = Math.floor(spareOf(c, cfg) / cfg.lunchServings) - other;
    for (const s of mine(c.id)) {
      if (DAYS.indexOf(s.day) < earliestLunchIndex(c) || room <= 0) remove.add(s.day);
      else room--;
    }
  }
  for (const s of slots) {
    if (s.meal === "lunch" && s.fill_type === "leftover" && s.cook_event_id && !byId.has(s.cook_event_id)) remove.add(s.day);
  }
  const kept = slots.filter((s) => !(s.meal === "lunch" && remove.has(s.day)));
  return { remove: [...remove], add: assignLunches(cooks, kept, cfg, skip) };
}

// The one change that would cover the most extra lunches: a bigger batch of a
// dinner that reheats. Null when lunches are covered or nothing would help.
export function biggerBatchIdea(
  cooks: (LunchSource & { title: string })[],
  slots: SlotLite[],
  cfg: HouseholdConfig = DEFAULT_CONFIG,
  skipDays: Day[] = [],
): { cookId: string; title: string; multiplier: number; lunches: number } | null {
  const now = assignLunches(cooks, slots, cfg).length;
  let best: { cookId: string; title: string; multiplier: number; lunches: number } | null = null;
  for (const c of cooks) {
    if (c.kind !== "dinner" || !c.day || skipDays.includes(c.day) || !c.recipe.reheats_well || c.multiplier >= 8) continue;
    const bigger = cooks.map((x) => (x.id === c.id ? { ...x, multiplier: x.multiplier + 1 } : x));
    const gain = assignLunches(bigger, slots, cfg).length - now;
    if (gain > (best?.lunches ?? 0)) best = { cookId: c.id, title: c.title, multiplier: c.multiplier + 1, lunches: gain };
  }
  return best;
}
