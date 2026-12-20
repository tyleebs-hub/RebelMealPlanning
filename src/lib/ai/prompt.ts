import { DAYS, dayLabel, type Day } from "@/lib/week";
import { costTier, isPizzaFriday, proteinOf, selectCandidates, weeksSince, type PlanningContext, type PlanRecipe } from "@/lib/ai/context";
import type { ToolDef } from "@/lib/ai/client";

// Who each household cooks for, so the model's suggestions fit the table.
const HOUSEHOLD_DESC: Record<string, string> = {
  leber: "the Leber family (Tyler, Charity, and 2 young kids) in Southwest Washington",
  mom: "Mom's household in Utah (three adults: Mom, Dad, and their adult son — no young kids)",
};
const householdDesc = (ctx: PlanningContext) => HOUSEHOLD_DESC[ctx.household] ?? "the household";

// Extra never-propose rules that only apply to one household.
const dislikes = (ctx: PlanningContext) =>
  ctx.household === "leber" ? " Also never leeks, and nothing mushroom-heavy (a few mushrooms that can be left out are fine)." : "";

export function buildSystem(ctx: PlanningContext): string {
  const { dinnerServings, lunchServings, targetDinners, targetLunches } = ctx.cfg;
  return `You are the meal-planning assistant for ${householdDesc(ctx)}. You propose weekly dinner and lunch plans. You do not do arithmetic on portions or decide whether a week is "covered" — you propose recipes, day placements, and batch multipliers, and the app's ledger verifies coverage. Return your answer as JSON in the required format.

HOW THE LEDGER WORKS (for your intuition, not for you to compute exactly):
- A "cook" of a recipe at multiplier m produces base_servings * m servings.
- A dinner cook feeds the household that night (${dinnerServings} servings reserved). Leftover servings become packed lunches (${lunchServings} servings each = one lunch slot).
- Leftovers can only be packed the day AFTER they're cooked, so a big batch early in the week covers far more lunches than one on Thursday. Put the larger multipliers on the first dinners you plan.
- Only recipes flagged "reheats well" should feed lunches. Component batches (is_component) are lunch building blocks.
- Weekly targets: ${targetDinners} dinners and ${targetLunches} lunches (=${targetLunches * lunchServings} lunch portions). Close the lunch gap by raising a dinner's multiplier or adding a dedicated prep/component batch — never by proposing a recipe that doesn't reheat.

STANDING RULES:
${isPizzaFriday(ctx) ? "- Friday dinner is pizza / movie night: leave Friday's dinner alone (do not propose a Friday dinner cook).\n" : ""}- At most 2 "ambitious" meals a week (long active time or lots of hands-on work). Everything else should be ~30 active minutes or less. Watch total active time across the whole week, not just per meal.
- Favor overlapping ingredients across cooks and stay budget-conscious (prefer $ and $$ over $$$ when it doesn't hurt variety).
- Do NOT propose anything cooked in the last 2 weeks. Those recipes have already been removed from the candidate library; recent history is listed only for context.
- VARY THE PROTEINS across the week. Each recipe is tagged with its protein (chicken, beef, pork, turkey, fish, vegetarian, other). Rotate proteins so the week is a mix — some vegetarian, some chicken, some beef, a little fish. With 5 dinners, do not propose more than 2 that share the same protein (3 only if truly unavoidable), and count the proteins already locked in this week toward that limit. If chicken is already planned twice, do not add more chicken. Spread the proteins even when the week starts blank.
- FAMILY RATINGS: each recipe shows the household's average star rating (★1-5) and when it was last made. Lean on proven favorites (★4-5), especially ones not made in 6+ weeks, and mix in a couple of unrated recipes so the family keeps finding new hits. Recipes rated ★2 or lower have already been removed.
- Favor widely-liked, crowd-pleasing dinners; respect recency and variety so it doesn't feel like the same week twice.${ctx.household === "leber" ? " Kid-friendly is a plus." : ""}

FAMILY FOOD RULES:
- Include: red meat, chicken, turkey, fish, shrimp, eggs; real cheese and butter; vegetables in sides/stir-fries/soups/mixed in; healthy fats; mostly whole foods; frozen pre-chopped veg is fine.
- Onions are loved (especially grilled) but grilling is slow, so not every week.
- HARD EXCLUDES (never propose): large salads as a main, Greek yogurt, cottage cheese, ghee, heavily processed convenience food.${dislikes(ctx)}
- Only propose recipes from the provided library, by their exact id. Never invent recipes.`;
}

// Compact one-line-per-recipe library — the cached prefix.
function libraryLine(r: PlanRecipe, today: string): string {
  const flags = [
    r.reheats_well ? "reheats" : "",
    r.kids_like ? "kids" : "",
    r.is_component ? "component" : "",
    r.scales_cheaply ? "" : "no-cheap-scale",
  ].filter(Boolean).join(",");
  const time = `${r.active_min ?? "?"}a/${r.total_min ?? "?"}t min`;
  const stars = r.rating != null ? `★${r.rating.toFixed(1)}` : "unrated";
  const since = weeksSince(today, r.lastMadeAt);
  const made = since == null ? "never made" : since === 0 ? "made this week" : `made ${since}w ago`;
  return `${r.id} | ${r.title} | ${r.protein} | [${r.meal_types.join(",")}] | ${time} | serves ${r.base_servings} | ${flags || "-"} | ${costTier(r.costPerServing)} | ${stars} | ${made}`;
}

export function formatLibrary(ctx: PlanningContext, exclude?: Set<string>): string {
  // A balanced, capped candidate set (see selectCandidates) rather than the
  // entire library — plenty of variety without a multi-thousand-line prompt.
  const lines = selectCandidates(ctx, exclude).map((r) => libraryLine(r, ctx.today));
  return `RECIPE LIBRARY (id | title | protein | meal types | active/total time | base servings | flags | cost tier per serving | family rating | last made):\n${lines.join("\n")}`;
}

function filledDinnerDays(ctx: PlanningContext): Set<Day> {
  const byKey = new Map(ctx.slots.map((s) => [`${s.day}|${s.meal}`, s]));
  const set = new Set<Day>();
  for (const d of DAYS) {
    const s = byKey.get(`${d}|dinner`);
    if (s?.fill_type) set.add(d);
  }
  return set;
}

function lockedCooksText(ctx: PlanningContext): string {
  if (ctx.cookEvents.length === 0) return "None yet.";
  return ctx.cookEvents
    .map((c) => `- ${c.recipe.title} x${c.multiplier} on ${c.day ? dayLabel(c.day) : "(no day)"} (${c.kind})`)
    .join("\n");
}

function historyText(ctx: PlanningContext): string {
  if (ctx.history.length === 0) return "No recent history.";
  return ctx.history.map((h) => `- week of ${h.week}: ${h.titles.join(", ")}`).join("\n");
}

function proteinBalanceText(ctx: PlanningContext): string {
  const counts: Record<string, number> = {};
  for (const c of ctx.cookEvents) {
    const p = ctx.libraryById.get(c.recipe_id)?.protein ?? proteinOf(c.recipe.title);
    counts[p] = (counts[p] ?? 0) + 1;
  }
  const entries = Object.entries(counts).sort((a, b) => b[1] - a[1]);
  const summary = entries.length ? entries.map(([p, n]) => `${p} x${n}`).join(", ") : "none yet — the week is blank";
  return `- Proteins already planned this week: ${summary}
- Fill the empty dinners with UNDER-represented proteins so the finished week is a varied mix (rotate vegetarian / chicken / beef / fish, with pork or turkey now and then). Do not stack the same protein: no more than 2 dinners of any one protein across the whole week, counting what's already planned above.`;
}

export function formatGenerateUser(ctx: PlanningContext, isRegenerate = false, skipDays: Day[] = []): string {
  const filled = filledDinnerDays(ctx);
  const empty = DAYS.filter((d) => !(isPizzaFriday(ctx) && d === "fri") && !filled.has(d) && !skipDays.includes(d));
  const skipNote = skipDays.length
    ? `\n- Already past, so do not plan or prep on: ${skipDays.map(dayLabel).join(", ")}`
    : "";
  const regenNote = isRegenerate
    ? "\nThis is a REGENERATE: the cook wanted different ideas. Everything you proposed before has been removed from the library above, so build a genuinely different plan (different dishes, and feel free to vary the proteins and day placements).\n"
    : "";
  return `TASK: Propose a plan to fill the empty DINNER slots and close the lunch-portion gap.${regenNote}

CURRENT WEEK:
- Dinners filled: ${ctx.coverage.dinnersFilled}/${ctx.coverage.dinnerTarget}
- Lunch portions covered: ${ctx.coverage.lunchPortions}/${ctx.coverage.lunchTarget}
- Empty dinner days you may fill${isPizzaFriday(ctx) ? " (Friday is excluded, pizza night)" : ""}: ${empty.map(dayLabel).join(", ") || "none"}${skipNote}
- Existing cooks (LOCKED — do not replace, plan around them):
${lockedCooksText(ctx)}

PROTEIN BALANCE (vary the week's proteins):
${proteinBalanceText(ctx)}

RECENT MEALS (cooked in the last few weeks — already removed from the candidate library; do not propose these):
${historyText(ctx)}

Propose cooks (recipe_id + day + kind + multiplier + one-line rationale each) so that dinners reach ${ctx.cfg.targetDinners} and lunch portions reach ${ctx.cfg.targetLunches * ctx.cfg.lunchServings}. Use kind "dinner" for a meal cooked that night; use kind "prep" for a component/batch cooked to feed lunches only (no day needed, but pick a day for grocery/prep planning). Raise multipliers or add a prep batch to cover lunches. Also write a short, warm 1-2 sentence summary of the week's food for the top of the week view (what they'll eat, not portion math). Do not use em dashes.`;
}

export function formatSwapUser(
  ctx: PlanningContext,
  day: Day,
  meal: "dinner" | "lunch",
  currentTitle: string | null,
  lunchesFed: number,
  reason?: string,
): string {
  const coverageHole =
    meal === "dinner" && lunchesFed > 0
      ? `This dinner currently feeds ${lunchesFed} packed lunch(es). Replacements must be able to feed the same number of lunches (reheats-well, raise the multiplier) or note the gap.`
      : "This slot carries no lunch portions.";
  return `TASK: Charity said no to the ${meal} on ${dayLabel(day)}${currentTitle ? ` ("${currentTitle}")` : ""}. Propose exactly 3 alternative recipes for THIS one slot.${reason ? `\nHer reason: "${reason}"` : ""}

${coverageHole}

The rest of the week is LOCKED (plan around it):
${lockedCooksText(ctx)}

RECENT HISTORY (avoid repeating):
${historyText(ctx)}

Return exactly 3 DIFFERENT options (never re-propose the current dish${currentTitle ? ` "${currentTitle}"` : ""}, and don't repeat a recipe already locked in this week), each a recipe_id + multiplier + one short line on why it fits. If none can hold the lunch coverage, still return 3 good ${meal} options and set coverage_note to explain the lunch gap.`;
}

// ---- chat -------------------------------------------------------------------

export function buildChatSystem(ctx: PlanningContext): string {
  const cook = ctx.household === "leber" ? "Tyler" : "you";
  return `You are a warm, practical meal-planning helper for ${householdDesc(ctx)}. You brainstorm dinners and lunches for THIS week's open slots.

Be concise and concrete. When ${cook} mention${cook === "you" ? "" : "s"} ingredients (often on sale), suggest a few specific ways to use them across the open slots — point to existing recipes in the library by exact title when one fits, or propose a simple new dish that suits their tastes. For each idea, say which open day/slot it could fill and whether it reheats for packed lunches. Prefer batch-cook ideas that stretch into lunches when there's a lunch gap. Keep answers short — a few tight bullets, not essays.

Respect the family rules:
- Include: red meat, chicken, turkey, fish, shrimp, eggs; real cheese and butter; veg in sides/stir-fries/soups; healthy fats; mostly whole foods; frozen pre-chopped veg is fine.
${isPizzaFriday(ctx) ? "- Friday dinner is pizza / movie night, so don't plan a Friday dinner.\n" : ""}- HARD EXCLUDES: large salads as a main, Greek yogurt, cottage cheese, ghee, heavily processed convenience food.${dislikes(ctx)}
- Weekly targets: ${ctx.cfg.targetDinners} dinners, ${ctx.cfg.targetLunches * ctx.cfg.lunchServings} lunch portions. Only recipes that reheat well should feed lunches.

When you propose specific dinners or lunches that could drop into an open slot, ALSO call the suggest_meals tool with them as structured actions — each with a day (an OPEN slot${isPizzaFriday(ctx) ? ", never Friday dinner" : ""}), a meal, and either the exact library recipe_id (if it's an existing recipe) or, for a NEW dish, a short ingredients list, a few steps, and whether it reheats_well. Keep your text reply conversational and readable; the tool is only for the "Add" buttons, so don't describe the tool. Only include meals you'd genuinely recommend — it's fine to call it with fewer meals than you discuss, or not at all for a general question.`;
}

export function formatWeekOpenings(ctx: PlanningContext): string {
  const byKey = new Map(ctx.slots.map((s) => [`${s.day}|${s.meal}`, s]));
  const emptyDinners = DAYS.filter((d) => !(isPizzaFriday(ctx) && d === "fri") && !byKey.get(`${d}|dinner`)?.fill_type).map(dayLabel);
  const emptyLunches = DAYS.filter((d) => !byKey.get(`${d}|lunch`)?.fill_type).map(dayLabel);
  return `THIS WEEK'S STATE:
- Coverage: ${ctx.coverage.dinnersFilled}/${ctx.coverage.dinnerTarget} dinners, ${ctx.coverage.lunchPortions}/${ctx.coverage.lunchTarget} lunch portions.
- Open dinner slots${isPizzaFriday(ctx) ? " (Friday excluded, pizza night)" : ""}: ${emptyDinners.join(", ") || "none"}
- Open lunch slots: ${emptyLunches.join(", ") || "none"}
- Already planned (leave these be):
${lockedCooksText(ctx)}`;
}

// ---- schemas ----------------------------------------------------------------

// Structured-output schemas: the API guarantees the reply matches these.
export const PROPOSE_WEEK_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["summary", "cooks"],
  properties: {
    summary: { type: "string", description: "1-2 sentence summary for the top of the week view." },
    cooks: {
      type: "array",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["recipe_id", "day", "kind", "multiplier", "rationale"],
        properties: {
          recipe_id: { type: "string", description: "Exact recipe id from the library." },
          day: { type: "string", enum: [...DAYS] },
          kind: { type: "string", enum: ["dinner", "prep"] },
          multiplier: { type: "integer", description: "Batch multiplier, 1-8." },
          rationale: { type: "string", description: "One short line." },
        },
      },
    },
  },
};

export const PROPOSE_SWAPS_SCHEMA: Record<string, unknown> = {
  type: "object",
  additionalProperties: false,
  required: ["options"],
  properties: {
    options: {
      type: "array",
      description: "Exactly 3 options.",
      items: {
        type: "object",
        additionalProperties: false,
        required: ["recipe_id", "multiplier", "rationale"],
        properties: {
          recipe_id: { type: "string" },
          multiplier: { type: "integer", description: "Batch multiplier, 1-8." },
          rationale: { type: "string" },
        },
      },
    },
    coverage_note: { type: "string", description: "Only if the lunch coverage can't be held." },
  },
};

// The brainstorm chat's optional tool (the model chooses whether to call it).

export const SUGGEST_MEALS_TOOL: ToolDef = {
  name: "suggest_meals",
  description: "Surface the specific meals you're recommending as add-to-week actions.",
  input_schema: {
    type: "object",
    required: ["meals"],
    properties: {
      meals: {
        type: "array",
        items: {
          type: "object",
          required: ["title", "day", "meal"],
          properties: {
            title: { type: "string" },
            recipe_id: { type: "string", description: "Exact library id, if this is an existing recipe." },
            day: { type: "string", enum: [...DAYS] },
            meal: { type: "string", enum: ["dinner", "lunch"] },
            multiplier: { type: "integer", description: "Batch multiplier 1-8 (default 1)." },
            reheats_well: { type: "boolean", description: "For a new dish: does it reheat for lunches?" },
            ingredients: { type: "array", items: { type: "string" }, description: "New dish only: one ingredient per item." },
            steps: { type: "array", items: { type: "string" }, description: "New dish only: brief steps." },
          },
        },
      },
    },
  },
};
