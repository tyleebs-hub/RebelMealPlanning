import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { structuredOutput } from "@/lib/ai/client";
import { gatherPlanningContext } from "@/lib/ai/context";
import { buildSystem, formatGenerateUser, formatLibrary, PROPOSE_WEEK_SCHEMA } from "@/lib/ai/prompt";
import { projectPlan, validateWeekPlan, type WeekPlan } from "@/lib/ai/validate";
import { daysGoneBy } from "@/lib/week";

// Draft a week for a household. Nothing is planned until someone accepts it.
// `avoid` holds recipes already shown in earlier drafts. `skipToday` is for the
// evening run, when tonight's dinner has already happened.
export async function draftWeek(
  household: string,
  start: string,
  { avoid = [], skipToday = false }: { avoid?: string[]; skipToday?: boolean } = {},
): Promise<WeekPlan> {
  const ctx = await gatherPlanningContext(start, household);
  const skipDays = daysGoneBy(start, ctx.today, skipToday);
  // Keep out of the candidate list: meals cooked in the last 2 weeks, recipes
  // already cooked in THIS week, and anything already shown.
  const exclude = new Set<string>([
    ...ctx.recentRecipeIds,
    ...ctx.cookEvents.map((c) => c.recipe_id),
    ...avoid,
  ]);
  const plan = await structuredOutput({
    system: buildSystem(ctx),
    cachedContext: formatLibrary(ctx, exclude),
    userContent: formatGenerateUser(ctx, avoid.length > 0, skipDays),
    schema: PROPOSE_WEEK_SCHEMA,
    validate: (input) => validateWeekPlan(input, ctx),
  });

  // Safety net: no excluded recipe, no day that's gone, no dinner already set,
  // and one dinner per night.
  const taken = new Set(ctx.slots.filter((s) => s.meal === "dinner" && s.fill_type).map((s) => s.day));
  const proposals = plan.proposals.filter((p) => {
    if (exclude.has(p.recipeId) || skipDays.includes(p.day)) return false;
    if (p.kind !== "dinner") return true;
    if (taken.has(p.day)) return false;
    taken.add(p.day);
    return true;
  });

  const ids = proposals.map((p) => p.recipeId);
  const { data } = ids.length
    ? await getSupabaseAdmin().from("recipes").select("id,image_path").in("id", ids)
    : { data: [] };
  const photo = new Map(((data ?? []) as { id: string; image_path: string | null }[]).map((r) => [r.id, r.image_path]));

  return {
    summary: plan.summary,
    proposals: proposals.map((p) => ({ ...p, imagePath: photo.get(p.recipeId) ?? null })),
    ...projectPlan(ctx, proposals),
  };
}
