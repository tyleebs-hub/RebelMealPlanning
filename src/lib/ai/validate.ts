import { DAYS, assignLunches, type Coverage, type Day, type LunchSource } from "@/lib/week";
import { isPizzaFriday, type PlanningContext } from "@/lib/ai/context";
import type { Validated } from "@/lib/ai/client";

export type Proposal = {
  recipeId: string;
  title: string;
  day: Day;
  kind: "dinner" | "prep";
  multiplier: number;
  rationale: string;
  imagePath?: string | null;
};
// A lunch the plan's leftovers would cover once accepted.
export type PlannedLunch = { day: Day; recipeId: string; title: string };
export type WeekPlan = { summary: string; proposals: Proposal[]; lunches: PlannedLunch[]; coverage: Coverage };

// Tyler prefers no em dashes in anything the app shows.
const clean = (s: string) => s.replace(/\s*—\s*/g, ", ").trim();

const isDay = (d: unknown): d is Day => typeof d === "string" && (DAYS as readonly string[]).includes(d);
const intInRange = (n: unknown) => typeof n === "number" && Number.isInteger(n) && n >= 1 && n <= 8;

// What the week looks like if these proposals are accepted: the same lunch
// auto-fill that runs on accept, over the existing cooks plus the proposed ones.
export function projectPlan(ctx: PlanningContext, proposals: Proposal[]): Pick<WeekPlan, "lunches" | "coverage"> {
  const { lunchServings, targetDinners, targetLunches } = ctx.cfg;
  const byId = new Map<string, { recipeId: string; title: string }>();
  const cooks: LunchSource[] = [];
  for (const c of ctx.cookEvents) {
    cooks.push(c);
    byId.set(c.id, { recipeId: c.recipe_id, title: c.recipe.title });
  }
  proposals.forEach((p, i) => {
    const r = ctx.libraryById.get(p.recipeId);
    if (!r) return;
    cooks.push({ id: `proposed-${i}`, multiplier: p.multiplier, kind: p.kind, day: p.day, recipe: r });
    byId.set(`proposed-${i}`, { recipeId: p.recipeId, title: p.title });
  });
  const lunches = assignLunches(cooks, ctx.slots, ctx.cfg).map((l) => ({ day: l.day, ...byId.get(l.cookId)! }));

  const cooked = (meal: string) => ctx.slots.filter((s) => s.meal === meal && (s.fill_type === "cook" || s.fill_type === "leftover"));
  const dinnerDays = new Set<Day>(cooked("dinner").map((s) => s.day));
  for (const p of proposals) if (p.kind === "dinner") dinnerDays.add(p.day);
  return {
    lunches,
    coverage: {
      dinnersFilled: dinnerDays.size,
      dinnerTarget: targetDinners,
      lunchPortions: (cooked("lunch").length + lunches.length) * lunchServings,
      lunchTarget: targetLunches * lunchServings,
    },
  };
}

export function validateWeekPlan(input: unknown, ctx: PlanningContext): Validated<WeekPlan> {
  if (!input || typeof input !== "object") return { ok: false, error: "Malformed response." };
  const obj = input as { summary?: unknown; cooks?: unknown };
  if (typeof obj.summary !== "string") return { ok: false, error: "Missing summary." };
  if (!Array.isArray(obj.cooks)) return { ok: false, error: "Missing cooks array." };

  const proposals: Proposal[] = [];
  for (const c of obj.cooks as Record<string, unknown>[]) {
    const r = typeof c.recipe_id === "string" ? ctx.libraryById.get(c.recipe_id) : undefined;
    if (!r) return { ok: false, error: `Unknown recipe_id "${String(c.recipe_id)}". Use only ids from the library.` };
    if (!isDay(c.day)) return { ok: false, error: `Invalid day "${String(c.day)}".` };
    if (c.kind !== "dinner" && c.kind !== "prep") return { ok: false, error: `Invalid kind "${String(c.kind)}".` };
    if (!intInRange(c.multiplier)) return { ok: false, error: "multiplier must be an integer 1-8." };
    if (isPizzaFriday(ctx) && c.day === "fri" && c.kind === "dinner") return { ok: false, error: "Friday dinner is pizza night — do not propose a Friday dinner." };
    proposals.push({
      recipeId: r.id,
      title: r.title,
      day: c.day,
      kind: c.kind,
      multiplier: c.multiplier as number,
      rationale: typeof c.rationale === "string" ? clean(c.rationale) : "",
    });
  }
  return { ok: true, value: { summary: clean(obj.summary), proposals, ...projectPlan(ctx, proposals) } };
}

export type ChatMeal = {
  id: string;
  title: string;
  recipeId?: string;
  day: Day;
  meal: "dinner" | "lunch";
  multiplier: number;
  isNew: boolean;
  reheatsWell?: boolean;
  ingredients?: string[];
  steps?: string[];
};

// Parse the suggest_meals tool output into actionable, validated chat meals.
export function parseChatMeals(toolInput: unknown, ctx: PlanningContext): ChatMeal[] {
  if (!toolInput || typeof toolInput !== "object") return [];
  const meals = (toolInput as { meals?: unknown }).meals;
  if (!Array.isArray(meals)) return [];
  const strArr = (v: unknown) => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : undefined);
  const out: ChatMeal[] = [];
  meals.forEach((m0, i) => {
    const m = m0 as Record<string, unknown>;
    if (!isDay(m.day) || (m.meal !== "dinner" && m.meal !== "lunch")) return;
    if (isPizzaFriday(ctx) && m.day === "fri" && m.meal === "dinner") return;
    const mult = intInRange(m.multiplier) ? (m.multiplier as number) : 1;
    const rid = typeof m.recipe_id === "string" ? m.recipe_id : undefined;
    const lib = rid ? ctx.libraryById.get(rid) : undefined;
    if (lib) {
      out.push({ id: `m${i}`, title: lib.title, recipeId: lib.id, day: m.day, meal: m.meal, multiplier: mult, isNew: false });
    } else {
      const title = typeof m.title === "string" ? m.title.trim() : "";
      if (!title) return;
      out.push({
        id: `m${i}`,
        title,
        day: m.day,
        meal: m.meal,
        multiplier: mult,
        isNew: true,
        reheatsWell: typeof m.reheats_well === "boolean" ? m.reheats_well : undefined,
        ingredients: strArr(m.ingredients),
        steps: strArr(m.steps),
      });
    }
  });
  return out;
}

export type SwapOption = { recipeId: string; title: string; multiplier: number; rationale: string };
export type Swaps = { options: SwapOption[]; coverageNote?: string };

export function validateSwaps(input: unknown, ctx: PlanningContext): Validated<Swaps> {
  if (!input || typeof input !== "object") return { ok: false, error: "Malformed response." };
  const obj = input as { options?: unknown; coverage_note?: unknown };
  if (!Array.isArray(obj.options) || obj.options.length !== 3) return { ok: false, error: "Return exactly 3 options." };
  const options: SwapOption[] = [];
  for (const o of obj.options as Record<string, unknown>[]) {
    const r = typeof o.recipe_id === "string" ? ctx.libraryById.get(o.recipe_id) : undefined;
    if (!r) return { ok: false, error: `Unknown recipe_id "${String(o.recipe_id)}".` };
    if (!intInRange(o.multiplier)) return { ok: false, error: "multiplier must be an integer 1-8." };
    options.push({
      recipeId: r.id,
      title: r.title,
      multiplier: o.multiplier as number,
      rationale: typeof o.rationale === "string" ? clean(o.rationale) : "",
    });
  }
  return { ok: true, value: { options, coverageNote: typeof obj.coverage_note === "string" ? clean(obj.coverage_note) : undefined } };
}
