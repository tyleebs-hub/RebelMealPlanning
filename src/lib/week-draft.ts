import "server-only";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { Proposal, WeekPlan } from "@/lib/ai/validate";

// The household's current suggested plan. One per household, kept as JSON under
// a single app_settings key, so it survives leaving the page and the Sunday
// evening run can leave one waiting. It's a suggestion only: nothing here is on
// the plan until accepted.
const KEY = "week_draft";

export type WeekDraft = {
  start: string;
  status: "working" | "ready" | "done" | "failed";
  from: "sunday" | "button";
  at: string; // ISO time of the last change
  plan: WeekPlan | null;
};

export async function loadDraft(household: string, start: string): Promise<WeekDraft | null> {
  const { data } = await getSupabaseAdmin()
    .from("app_settings")
    .select("value")
    .eq("household_id", household)
    .eq("key", KEY)
    .maybeSingle();
  if (!data?.value) return null;
  try {
    const draft = JSON.parse(data.value) as WeekDraft;
    return draft.start === start ? draft : null;
  } catch {
    return null;
  }
}

export async function saveDraft(household: string, draft: Omit<WeekDraft, "at">): Promise<void> {
  const value = JSON.stringify({ ...draft, at: new Date().toISOString() });
  const { error } = await getSupabaseAdmin()
    .from("app_settings")
    .upsert({ household_id: household, key: KEY, value }, { onConflict: "household_id,key" });
  if (error) throw new Error(`Saving the suggested plan failed: ${error.message}`);
}

// The dinners in a waiting plan that are still open: not filled some other way
// since it was drafted. One rule for the week page and the banner that points to it.
export function openIdeas(draft: WeekDraft | null, slots: { day: string; meal: string; fill_type: string | null }[]): Proposal[] {
  if (draft?.status !== "ready" || !draft.plan) return [];
  const taken = new Set(slots.filter((s) => s.meal === "dinner" && s.fill_type).map((s) => s.day));
  return draft.plan.proposals.filter((p) => p.kind === "dinner" && !taken.has(p.day));
}

const keyOf = (p: Proposal) => `${p.recipeId}|${p.day}|${p.kind}`;

// Take accepted meals out of the saved draft; once none are left it's done.
export async function removeFromDraft(household: string, start: string, accepted: Proposal[]): Promise<void> {
  const draft = await loadDraft(household, start);
  if (!draft?.plan) return;
  const gone = new Set(accepted.map(keyOf));
  const proposals = draft.plan.proposals.filter((p) => !gone.has(keyOf(p)));
  await saveDraft(household, {
    ...draft,
    status: proposals.length ? draft.status : "done",
    plan: proposals.length ? { ...draft.plan, proposals } : null,
  });
}
