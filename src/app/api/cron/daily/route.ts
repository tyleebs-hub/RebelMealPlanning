import { NextResponse } from "next/server";
import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { isAiConfigured } from "@/lib/ai/client";
import { draftWeek } from "@/lib/ai/generate";
import { loadHouseholdConfig } from "@/lib/household";
import { loadWeek } from "@/lib/week-data";
import { loadDraft, saveDraft } from "@/lib/week-draft";
import { computeCoverage, dayNameOf, todayIso, tzFor, weekStartOf } from "@/lib/week";

export const dynamic = "force-dynamic";
export const maxDuration = 300;

// Who gets a plan waiting for them on Sunday evening. Mom's household isn't
// planning here these days, so it's off for her: each draft is a paid call.
const SUNDAY_HOUSEHOLDS = ["leber"];

// Runs once a day at 04:00 UTC. In winter that's Sunday 8pm Pacific (Leber);
// an hour later in summer. See vercel.json. Two jobs:
//  1. Touch the database, so Supabase's free tier never sees 7 idle days and
//     pauses the project.
//  2. On Sunday evening, draft the week ahead. Monday retries if that failed.
// Safe to call repeatedly: a household gets at most one Sunday draft per week.
// Set CRON_SECRET in Vercel to also require Vercel's own signature.
export async function GET(req: Request) {
  const secret = process.env.CRON_SECRET;
  if (secret && req.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { error } = await getSupabaseAdmin().from("households").select("id").limit(1);
  const drafts = await Promise.all(SUNDAY_HOUSEHOLDS.map(async (h) => [h, await sundayDraft(h)] as const));
  return NextResponse.json({ database: error ? "unreachable" : "ok", drafts: Object.fromEntries(drafts) });
}

async function sundayDraft(household: string): Promise<string> {
  const today = todayIso(tzFor(household));
  const day = dayNameOf(today);
  if (day !== "sun" && day !== "mon") return "not today";
  if (!isAiConfigured) return "AI not configured";

  const start = weekStartOf(today);
  try {
    const existing = await loadDraft(household, start);
    if (existing && existing.status !== "failed") {
      // A "working" marker left behind by a crashed run goes stale.
      const stale = existing.status === "working" && Date.now() - Date.parse(existing.at) > 10 * 60_000;
      if (!stale) return "already done";
    }
    const { slots } = await loadWeek(start, household);
    const cov = computeCoverage(slots, await loadHouseholdConfig(household));
    if (cov.dinnersFilled >= cov.dinnerTarget) return "already planned";

    // Claim the week first so overlapping calls can't both pay for a draft.
    await saveDraft(household, { start, status: "working", from: "sunday", plan: null });
    const plan = await draftWeek(household, start, { skipToday: true });
    if (!plan.proposals.length) throw new Error("The planner proposed nothing.");
    await saveDraft(household, { start, status: "ready", from: "sunday", plan });
    return "drafted";
  } catch (e) {
    console.error(`Sunday draft for ${household} failed:`, e);
    await saveDraft(household, { start, status: "failed", from: "sunday", plan: null }).catch(() => {});
    return "failed";
  }
}
