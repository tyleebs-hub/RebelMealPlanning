import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { CookEvent, Slot } from "@/lib/week";
import type { SupabaseClient } from "@supabase/supabase-js";

const RECIPE_COLS =
  "id,title,image_path,base_servings,reheats_well,is_component,scales_cheaply,meal_types,active_min,total_min,flat_cost,source_name";

// Get or create the week row for a Monday start date within a household.
// Idempotent. On first creation, the Leber household seeds a default Friday
// dinner (Pizza / Movie Night, fully overridable and gone once changed); other
// households start with an empty week.
export async function weekIdForStart(
  sb: SupabaseClient,
  start: string,
  householdId: string,
): Promise<string> {
  const { data: existing } = await sb
    .from("weeks")
    .select("id")
    .eq("household_id", householdId)
    .eq("start_date", start)
    .maybeSingle();
  if (existing) return existing.id as string;

  const { data: created, error } = await sb
    .from("weeks")
    .insert({ start_date: start, household_id: householdId })
    .select("id")
    .single();
  if (error || !created) {
    // Lost a create race — the row now exists; re-read it.
    const { data: retry } = await sb
      .from("weeks")
      .select("id")
      .eq("household_id", householdId)
      .eq("start_date", start)
      .single();
    if (retry) return retry.id as string;
    throw error ?? new Error("could not get week");
  }
  const weekId = created.id as string;
  if (householdId === "leber") {
    await sb.from("slots").upsert(
      {
        week_id: weekId,
        day: "fri",
        meal: "dinner",
        fill_type: "out",
        out_label: "Pizza / Movie Night",
        cook_event_id: null,
        sauce: null,
      },
      { onConflict: "week_id,day,meal" },
    );
  }
  return weekId;
}

// Before a slot gets new contents: if it holds a cook, remove that cook (and the
// lunches riding on it). Otherwise the old meal lingers off-screen, still in the
// grocery list and the week's cost. `keepId` is a cook that must survive.
export async function dropCookAt(sb: SupabaseClient, weekId: string, day: string, meal: string, keepId?: string) {
  const { data } = await sb.from("slots").select("fill_type,cook_event_id").eq("week_id", weekId).eq("day", day).eq("meal", meal).maybeSingle();
  if (data?.fill_type === "cook" && data.cook_event_id && data.cook_event_id !== keepId) {
    await sb.from("cook_events").delete().eq("id", data.cook_event_id);
  }
}

export type WeekData = {
  weekId: string;
  cookEvents: CookEvent[];
  slots: Slot[];
};

export async function loadWeek(start: string, householdId: string): Promise<WeekData> {
  const sb = getSupabaseAdmin();
  // The week and everything on it in one trip; this is most of what the app
  // waits on when it opens.
  const week = () =>
    sb.from("weeks").select(`id,cook_events(id,week_id,recipe_id,multiplier,day,kind,recipe:recipes(${RECIPE_COLS})),slots(*)`);

  let { data, error } = await week().eq("household_id", householdId).eq("start_date", start).maybeSingle();
  if (!data && !error) {
    // First look at this week: create it, then read it back by id. (Asking the
    // same question twice in one page load returns the first, empty answer.)
    const id = await weekIdForStart(sb, start, householdId);
    ({ data, error } = await week().eq("id", id).maybeSingle());
  }
  if (error || !data) throw new Error(`Loading the week failed: ${error?.message ?? "not found"}`);

  return {
    weekId: data.id as string,
    cookEvents: (data.cook_events ?? []) as unknown as CookEvent[],
    slots: (data.slots ?? []) as unknown as Slot[],
  };
}

export type Vote = "yes" | "sure" | "pass";
export type Who = "tyler" | "charity";
export type SuggestionWithVotes = {
  id: string;
  recipe_id: string;
  note: string | null;
  sort_order: number | null;
  recipe: { title: string; image_path: string | null };
  votes: { who: Who; vote: Vote }[];
};

// Only reads. Creating a new week is loadWeek's job: when both did it at once,
// a page could show the week before its Friday default was in.
export async function loadSuggestions(
  start: string,
  householdId: string,
): Promise<{ suggestions: SuggestionWithVotes[] }> {
  const { data } = await getSupabaseAdmin()
    .from("suggestions")
    .select("id,recipe_id,note,sort_order,recipe:recipes(title,image_path),votes(who,vote),week:weeks!inner(id)")
    .eq("week.household_id", householdId)
    .eq("week.start_date", start)
    .order("sort_order");
  return { suggestions: (data ?? []) as unknown as SuggestionWithVotes[] };
}
