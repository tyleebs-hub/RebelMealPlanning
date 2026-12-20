"use server";

import { revalidatePath } from "next/cache";
import { headers } from "next/headers";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { dropCookAt, weekIdForStart, loadWeek } from "@/lib/week-data";
import { currentSession, requireAuth, requireHousehold } from "@/lib/session";
import { signSession } from "@/lib/auth";
import { loadHouseholdConfig } from "@/lib/household";
import { DAYS, daysGoneBy, earliestLunchIndex, rebalanceLunches, todayIso, tzFor, type Day, type LunchSource, type Meal, type Slot } from "@/lib/week";
import { fetchRecipeFromUrl } from "@/app/recipes/new/actions";
import { parseIngredient } from "@/lib/ingredient-parse";

function revalidate(start: string) {
  revalidatePath(`/week/${start}`);
}

function clampMultiplier(n: number): number {
  if (Number.isNaN(n)) return 1;
  return Math.max(1, Math.min(8, Math.round(n)));
}

// Add a cook event. A dinner cook also fills that day's dinner slot.
export async function addCookEvent(formData: FormData) {
  const household = await requireHousehold();
  const start = String(formData.get("start"));
  const recipeId = String(formData.get("recipeId"));
  const multiplier = clampMultiplier(Number(formData.get("multiplier") ?? 1));
  const kind = String(formData.get("kind")) === "prep" ? "prep" : "dinner";
  const day = String(formData.get("day") || "") as Day | "";

  if (!recipeId) return;

  const sb = getSupabaseAdmin();
  const weekId = await weekIdForStart(sb, start, household);

  const { data: ce, error } = await sb
    .from("cook_events")
    .insert({
      week_id: weekId,
      recipe_id: recipeId,
      multiplier,
      day: day || null,
      kind,
    })
    .select("id")
    .single();
  if (error || !ce) throw error ?? new Error("insert cook_event failed");

  if (kind === "dinner" && day) {
    await sb.from("slots").upsert(
      {
        week_id: weekId,
        day,
        meal: "dinner",
        fill_type: "cook",
        cook_event_id: ce.id,
        out_label: null,
      },
      { onConflict: "week_id,day,meal" },
    );
  }

  revalidate(start);
}

// Slot-first: tapping a slot and choosing a recipe creates the cook on that day
// at 1x and fills the slot. Dinner cooks reserve DINNER_SERVINGS; lunch cooks
// are prep-kind (reserve nothing). The multiplier stepper then lives on the slot.
export async function pickCook(start: string, day: Day, meal: Meal, recipeId: string, multiplier = 1) {
  const household = await requireHousehold();
  if (!recipeId) return;
  const kind = meal === "dinner" ? "dinner" : "prep";
  const sb = getSupabaseAdmin();
  const weekId = await weekIdForStart(sb, start, household);
  await dropCookAt(sb, weekId, day, meal);
  const { data: ce, error } = await sb
    .from("cook_events")
    .insert({ week_id: weekId, recipe_id: recipeId, multiplier: Math.max(1, Math.min(8, Math.round(multiplier) || 1)), day, kind })
    .select("id")
    .single();
  if (error || !ce) throw error ?? new Error("insert cook_event failed");
  await sb.from("slots").upsert(
    { week_id: weekId, day, meal, fill_type: "cook", cook_event_id: ce.id, out_label: null, sauce: null },
    { onConflict: "week_id,day,meal" },
  );
  await syncLunches(start);
}

// Custom plan on a slot: a name + flat cost + servings (e.g. Dominos, $25, 6).
// Modeled as a lightweight reheatable recipe (find-or-create by name) so its
// leftovers can feed lunches and its cost counts in the weekly total.
export async function addCustomMeal(
  start: string,
  day: Day,
  meal: Meal,
  name: string,
  cost: number | null, // null: just a name; keep any cost it already has
  servings: number,
) {
  const household = await requireHousehold();
  const title = String(name || "").trim();
  if (!title) return;
  const sb = getSupabaseAdmin();
  const weekId = await weekIdForStart(sb, start, household);
  const flat = cost == null ? null : Math.max(0, Number(cost) || 0);
  const base = Math.max(1, Math.round(Number(servings) || 1));

  const { data: existing } = await sb
    .from("recipes")
    .select("id,meal_types")
    .eq("household_id", household)
    .eq("title", title)
    .eq("source_name", "Custom")
    .maybeSingle();
  let recipeId: string;
  if (existing) {
    recipeId = existing.id as string;
    const types = new Set([...(((existing.meal_types as string[]) ?? [])), meal]);
    await sb.from("recipes").update(flat == null ? { meal_types: [...types] } : { flat_cost: flat, base_servings: base, reheats_well: true, meal_types: [...types] }).eq("id", recipeId);
  } else {
    const { data: rec } = await sb
      .from("recipes")
      .insert({ title, meal_types: [meal], base_servings: base, flat_cost: flat ?? 0, reheats_well: flat != null, source_name: "Custom", household_id: household })
      .select("id")
      .single();
    if (!rec) return;
    recipeId = rec.id as string;
  }

  await dropCookAt(sb, weekId, day, meal);
  const kind = meal === "dinner" ? "dinner" : "prep";
  const { data: ce } = await sb
    .from("cook_events")
    .insert({ week_id: weekId, recipe_id: recipeId, multiplier: 1, day, kind })
    .select("id")
    .single();
  if (ce) {
    await sb.from("slots").upsert(
      { week_id: weekId, day, meal, fill_type: "cook", cook_event_id: ce.id, out_label: null, sauce: null },
      { onConflict: "week_id,day,meal" },
    );
  }
  await syncLunches(start);
}

export async function setMultiplier(start: string, cookEventId: string, multiplier: number) {
  await requireAuth();
  const sb = getSupabaseAdmin();
  await sb.from("cook_events").update({ multiplier: clampMultiplier(multiplier) }).eq("id", cookEventId);
  await syncLunches(start);
}

export async function deleteCookEvent(start: string, cookEventId: string) {
  await requireAuth();
  const sb = getSupabaseAdmin();
  // Cascades to slots that pointed at it (see schema on delete cascade).
  await sb.from("cook_events").delete().eq("id", cookEventId);
  await syncLunches(start);
}

// Assign a leftover lunch (or dinner) slot to a cook event, with optional sauce.
export async function assignLeftover(formData: FormData) {
  const household = await requireHousehold();
  const start = String(formData.get("start"));
  const day = String(formData.get("day")) as Day;
  const meal = String(formData.get("meal")) as Meal;
  const cookEventId = String(formData.get("cookEventId"));
  const sauce = String(formData.get("sauce") || "").trim() || null;
  if (!cookEventId) return;

  const sb = getSupabaseAdmin();
  const weekId = await weekIdForStart(sb, start, household);
  await dropCookAt(sb, weekId, day, meal, cookEventId); // never the cook being eaten
  await sb.from("slots").upsert(
    {
      week_id: weekId,
      day,
      meal,
      fill_type: "leftover",
      cook_event_id: cookEventId,
      out_label: null,
      sauce: meal === "lunch" ? sauce : null,
    },
    { onConflict: "week_id,day,meal" },
  );
  revalidate(start);
}

export async function setOut(formData: FormData) {
  const household = await requireHousehold();
  const start = String(formData.get("start"));
  const day = String(formData.get("day")) as Day;
  const meal = String(formData.get("meal")) as Meal;
  const label = String(formData.get("label") || "").trim() || (meal === "dinner" ? "Out" : "Out");

  const sb = getSupabaseAdmin();
  const weekId = await weekIdForStart(sb, start, household);
  await dropCookAt(sb, weekId, day, meal);
  await sb.from("slots").upsert(
    {
      week_id: weekId,
      day,
      meal,
      fill_type: "out",
      cook_event_id: null,
      out_label: label,
      sauce: null,
    },
    { onConflict: "week_id,day,meal" },
  );
  await syncLunches(start); // a dinner taken off may free or strand lunches
}

export async function setSauce(start: string, day: Day, sauce: string) {
  const household = await requireHousehold();
  const sb = getSupabaseAdmin();
  const weekId = await weekIdForStart(sb, start, household);
  await sb.from("slots").update({ sauce: sauce.trim() || null }).eq("week_id", weekId).eq("day", day).eq("meal", "lunch").eq("fill_type", "leftover");
  revalidate(start);
}

// Drag-and-drop: move a slot's content to another day in the same row (dinner or
// lunch). Swaps if the target is filled. Moving a cook updates its cook_event.day
// too. A leftover lunch can't be dropped before the cook that makes it.
export async function moveSlot(
  start: string,
  from: { day: Day; meal: Meal },
  to: { day: Day; meal: Meal },
) {
  const household = await requireHousehold();
  if (from.meal !== to.meal || from.day === to.day) return;
  const sb = getSupabaseAdmin();
  const weekId = await weekIdForStart(sb, start, household);

  const { data: rows } = await sb
    .from("slots")
    .select("day,fill_type,cook_event_id,out_label,sauce")
    .eq("week_id", weekId)
    .eq("meal", from.meal)
    .in("day", [from.day, to.day]);
  type SlotRow = { day: string; fill_type: string | null; cook_event_id: string | null; out_label: string | null; sauce: string | null };
  const list = (rows ?? []) as SlotRow[];
  const src = list.find((s) => s.day === from.day);
  const dst = list.find((s) => s.day === to.day);
  if (!src?.fill_type) return; // nothing to move

  // A leftover can't land before its cook is made.
  const eligibleOn = async (row: SlotRow | undefined, targetDay: Day): Promise<boolean> => {
    if (!row || row.fill_type !== "leftover" || !row.cook_event_id) return true;
    const { data: ce } = await sb.from("cook_events").select("day,kind").eq("id", row.cook_event_id).maybeSingle();
    if (!ce) return true;
    const idx = earliestLunchIndex({ day: (ce.day ?? null) as Day | null, kind: ce.kind === "prep" ? "prep" : "dinner" });
    return DAYS.indexOf(targetDay) >= idx;
  };
  if (from.meal === "lunch") {
    if (!(await eligibleOn(src, to.day))) return;
    if (dst?.fill_type && !(await eligibleOn(dst, from.day))) return;
  }

  const place = async (content: SlotRow, day: Day) => {
    await sb.from("slots").upsert(
      {
        week_id: weekId,
        day,
        meal: from.meal,
        fill_type: content.fill_type,
        cook_event_id: content.cook_event_id,
        out_label: content.out_label,
        sauce: content.sauce,
      },
      { onConflict: "week_id,day,meal" },
    );
    if (content.fill_type === "cook" && content.cook_event_id) {
      await sb.from("cook_events").update({ day }).eq("id", content.cook_event_id);
    }
  };

  const srcCopy = { ...src };
  if (dst?.fill_type) {
    const dstCopy = { ...dst };
    await place(srcCopy, to.day);
    await place(dstCopy, from.day);
  } else {
    await place(srcCopy, to.day);
    await sb.from("slots").delete().eq("week_id", weekId).eq("day", from.day).eq("meal", from.meal);
  }
  await syncLunches(start);
}

const NO_LUNCH = "No lunch";

export async function clearSlot(start: string, day: Day, meal: Meal) {
  const household = await requireHousehold();
  const sb = getSupabaseAdmin();
  const weekId = await weekIdForStart(sb, start, household);
  const at = sb.from("slots");
  const { data: was } = await at.select("fill_type").eq("week_id", weekId).eq("day", day).eq("meal", meal).maybeSingle();
  if (meal === "lunch" && was?.fill_type === "leftover") {
    // Taking a leftover lunch off is a decision, so it's marked rather than left
    // open: an open lunch day refills itself the next time the cooking changes.
    await sb.from("slots").update({ fill_type: "out", cook_event_id: null, out_label: NO_LUNCH, sauce: null }).eq("week_id", weekId).eq("day", day).eq("meal", meal);
  } else {
    await at.delete().eq("week_id", weekId).eq("day", day).eq("meal", meal);
  }
  revalidate(start);
}

// Keep the week's lunches in step with what's cooked: drop leftover lunches a
// cook can no longer cover, then fill open lunch days from spare servings. Runs
// after every change to the cooking, so lunches never need a button.
export async function syncLunches(start: string) {
  const household = await requireHousehold();
  const sb = getSupabaseAdmin();
  const [cfg, weekId] = await Promise.all([loadHouseholdConfig(household), weekIdForStart(sb, start, household)]);

  const [{ data: cookEvents }, { data: slots }] = await Promise.all([
    sb
      .from("cook_events")
      .select("id,multiplier,kind,day,recipe:recipes(base_servings,reheats_well)")
      .eq("week_id", weekId),
    sb.from("slots").select("day,meal,fill_type,cook_event_id").eq("week_id", weekId),
  ]);

  const { remove, add } = rebalanceLunches(
    (cookEvents ?? []) as unknown as LunchSource[],
    (slots ?? []) as Pick<Slot, "day" | "meal" | "fill_type" | "cook_event_id">[],
    cfg,
    daysGoneBy(start, todayIso(tzFor(household))), // yesterday's lunch is never filled after the fact
  );
  if (remove.length > 0) {
    await sb.from("slots").delete().eq("week_id", weekId).eq("meal", "lunch").in("day", remove);
  }
  if (add.length > 0) {
    await sb.from("slots").upsert(
      add.map(({ day, cookId }) => ({ week_id: weekId, day, meal: "lunch" as Meal, fill_type: "leftover", cook_event_id: cookId })),
      { onConflict: "week_id,day,meal" },
    );
  }
  revalidate(start);
}


// ---- suggestions & voting ---------------------------------------------------

export async function addSuggestion(formData: FormData) {
  const household = await requireHousehold();
  const start = String(formData.get("start"));
  const recipeId = String(formData.get("recipeId"));
  const note = String(formData.get("note") || "").trim() || null;
  if (!recipeId) return;

  const sb = getSupabaseAdmin();
  const weekId = await weekIdForStart(sb, start, household);
  const { count } = await sb
    .from("suggestions")
    .select("id", { count: "exact", head: true })
    .eq("week_id", weekId);
  await sb.from("suggestions").insert({
    week_id: weekId,
    recipe_id: recipeId,
    note,
    sort_order: (count ?? 0) + 1,
  });
  revalidate(start);
  revalidatePath("/vote");
}

export async function removeSuggestion(start: string, suggestionId: string) {
  await requireAuth();
  const sb = getSupabaseAdmin();
  await sb.from("suggestions").delete().eq("id", suggestionId);
  revalidate(start);
  revalidatePath("/vote");
}

// Cast the current user's vote. "who" is the cookie identity, never trusted
// from the client.
export async function castVote(start: string, recipeId: string, vote: "yes" | "sure" | "pass") {
  const session = await currentSession();
  if (!session) throw new Error("not signed in");
  const { who, household } = session;
  const sb = getSupabaseAdmin();
  const weekId = await weekIdForStart(sb, start, household);
  // Votes anchor to a suggestion row per (week, recipe); create it lazily so
  // Charity votes directly on whatever Tyler drafted, with no manual step.
  const { data: existing } = await sb
    .from("suggestions")
    .select("id")
    .eq("week_id", weekId)
    .eq("recipe_id", recipeId)
    .limit(1)
    .maybeSingle();
  let suggestionId = existing?.id as string | undefined;
  if (!suggestionId) {
    const { data: created } = await sb
      .from("suggestions")
      .insert({ week_id: weekId, recipe_id: recipeId })
      .select("id")
      .single();
    suggestionId = created?.id;
  }
  if (!suggestionId) throw new Error("could not record vote");
  await sb.from("votes").upsert({ suggestion_id: suggestionId, who, vote }, { onConflict: "suggestion_id,who" });
  revalidatePath("/vote");
  revalidatePath(`/week/${start}`);
}

// Whether a dish's leftovers get packed for lunch, set right from the week.
// It's the recipe's "reheats well" flag, so it sticks for future weeks too.
export async function setPacksForLunch(start: string, recipeId: string, value: boolean) {
  const household = await requireHousehold();
  const sb = getSupabaseAdmin();
  await sb.from("recipes").update({ reheats_well: value }).eq("id", recipeId).eq("household_id", household);
  revalidatePath(`/recipes/${recipeId}`);
  await syncLunches(start);
}

// Set a weekly food budget (dinner or lunch). Stored in app_settings.
export async function setBudget(start: string, which: "dinner" | "lunch", amount: number) {
  const household = await requireHousehold();
  const key = which === "dinner" ? "weekly_dinner_budget" : "weekly_lunch_budget";
  const value = String(Math.max(0, Math.round(amount)));
  const sb = getSupabaseAdmin();
  await sb
    .from("app_settings")
    .upsert({ household_id: household, key, value }, { onConflict: "household_id,key" });
  revalidatePath(`/week/${start}`);
}

// Save this household's serving math + weekly targets (see CLAUDE.md >
// Households). Values are clamped to sane integer ranges.
export async function setHouseholdConfig(
  start: string,
  cfg: { dinnerServings: number; lunchServings: number; targetDinners: number; targetLunches: number },
) {
  const household = await requireHousehold();
  const sb = getSupabaseAdmin();
  const clamp = (n: number, hi: number) => String(Math.max(1, Math.min(hi, Math.round(Number(n) || 1))));
  const rows = [
    { household_id: household, key: "dinner_servings", value: clamp(cfg.dinnerServings, 20) },
    { household_id: household, key: "lunch_servings", value: clamp(cfg.lunchServings, 20) },
    { household_id: household, key: "target_dinners", value: clamp(cfg.targetDinners, 7) },
    { household_id: household, key: "target_lunches", value: clamp(cfg.targetLunches, 14) },
  ];
  await sb.from("app_settings").upsert(rows, { onConflict: "household_id,key" });
  await syncLunches(start); // new serving sizes change how many lunches a cook covers
}

// Compact slot map for the quick-add mini-calendar (all 14 slots of a week).
export type SlotBrief = { day: Day; meal: Meal; filled: boolean; label: string | null };

export async function weekSlotBrief(start: string): Promise<SlotBrief[]> {
  const household = await requireHousehold();
  const { cookEvents, slots } = await loadWeek(start, household);
  const eventById = new Map(cookEvents.map((c) => [c.id, c]));
  const byKey = new Map(slots.map((s) => [`${s.day}|${s.meal}`, s]));
  const meals: Meal[] = ["dinner", "lunch"];
  return DAYS.flatMap((day) =>
    meals.map((meal): SlotBrief => {
      const s = byKey.get(`${day}|${meal}`);
      if (!s?.fill_type) return { day, meal, filled: false, label: null };
      let label: string | null = null;
      if (s.fill_type === "out") label = s.out_label ?? "Out";
      else if (s.cook_event_id) label = eventById.get(s.cook_event_id)?.recipe.title ?? null;
      return { day, meal, filled: true, label };
    }),
  );
}

// Charity (or Tyler) suggests a new recipe from a URL on the vote page: import
// it into the library and flag it for this week so it surfaces on the planner.
export async function suggestRecipe(
  start: string,
  rawUrl: string,
  note: string,
): Promise<{ ok: true; title: string } | { ok: false; error: string }> {
  const session = await currentSession();
  if (!session) return { ok: false, error: "Not signed in." };
  const { who, household } = session;

  const fetched = await fetchRecipeFromUrl(rawUrl);
  if (!fetched.ok) return fetched;
  const r = fetched.recipe;

  const sb = getSupabaseAdmin();
  const { data: recipe, error } = await sb
    .from("recipes")
    .insert({
      title: r.title,
      // Suggested from the dinner-vote page — default to dinner; Tyler can relabel.
      meal_types: ["dinner"],
      source_name: r.sourceName,
      source_url: r.sourceUrl,
      active_min: r.activeMin,
      total_min: r.totalMin,
      base_servings: r.servings || 4,
      household_id: household,
    })
    .select("id")
    .single();
  if (error || !recipe) return { ok: false, error: "Could not save that recipe." };

  if (r.ingredients.length > 0) {
    await sb.from("ingredients").insert(
      r.ingredients.map((line, i) => {
        const p = parseIngredient(line);
        return {
          recipe_id: recipe.id,
          sort_order: i + 1,
          qty: p.qty,
          unit: p.unit,
          item: p.item,
          raw_text: p.raw_text,
        };
      }),
    );
  }
  if (r.steps.length > 0) {
    await sb.from("steps").insert(
      r.steps.map((body, i) => ({ recipe_id: recipe.id, sort_order: i + 1, body })),
    );
  }

  const weekId = await weekIdForStart(sb, start, household);
  const { count } = await sb
    .from("suggestions")
    .select("id", { count: "exact", head: true })
    .eq("week_id", weekId);
  const { data: suggestion } = await sb
    .from("suggestions")
    .insert({
      week_id: weekId,
      recipe_id: recipe.id,
      note: note.trim() || null,
      sort_order: (count ?? 0) + 1,
    })
    .select("id")
    .single();
  // Record the suggester's own enthusiasm so it reads as a "yes".
  if (suggestion) {
    await sb
      .from("votes")
      .upsert({ suggestion_id: suggestion.id, who, vote: "yes" }, { onConflict: "suggestion_id,who" });
  }

  revalidatePath("/vote");
  revalidatePath(`/week/${start}`);
  return { ok: true, title: r.title };
}

// Generate the shareable vote link + message for Charity. Admin only.
export async function pingCharity(): Promise<{ url: string; message: string }> {
  await requireAuth();
  const token = await signSession("charity", "leber");
  const h = await headers();
  const host = h.get("host") ?? "localhost:3000";
  const proto = host.startsWith("localhost") ? "http" : "https";
  const url = `${proto}://${host}/vote/${token}`;
  const message = `Hey! Can you vote on this week's dinner ideas? Tap here (no login needed): ${url}`;
  return { url, message };
}
