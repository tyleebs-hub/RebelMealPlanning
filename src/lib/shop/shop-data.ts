import "server-only";
// What the shop screen keeps per household, as JSON in app_settings (no new
// tables): what's been bought before, and what was last sent to each cart.

import { getSupabaseAdmin } from "@/lib/supabase/admin";
import { emptyMemory, parseMemory, type ShopMemory } from "./memory";
import type { StoreId } from "./types";

// The sample store keeps its own history so trying things out never teaches
// the real one anything.
const memoryKey = (store: StoreId) => (store === "sample" ? "shop_memory_sample" : "shop_memory");
const SENT_KEY = "shop_sent";

async function read(household: string, key: string): Promise<string | null> {
  const { data } = await getSupabaseAdmin().from("app_settings").select("value").eq("household_id", household).eq("key", key).maybeSingle();
  return (data?.value as string | undefined) ?? null;
}
async function write(household: string, key: string, value: string | null) {
  const sb = getSupabaseAdmin();
  const { error } = value == null
    ? await sb.from("app_settings").delete().eq("household_id", household).eq("key", key)
    : await sb.from("app_settings").upsert({ household_id: household, key, value }, { onConflict: "household_id,key" });
  if (error) throw new Error(`Saving failed: ${error.message}`);
}

export async function loadMemory(household: string, store: StoreId): Promise<ShopMemory> {
  return parseMemory(await read(household, memoryKey(store)));
}
export async function saveMemory(household: string, store: StoreId, m: ShopMemory) {
  await write(household, memoryKey(store), JSON.stringify(m));
}
export async function clearSampleHistory(household: string) {
  await write(household, memoryKey("sample"), null);
  const sent = await loadSent(household);
  for (const k of Object.keys(sent)) if (k.endsWith("|sample")) delete sent[k];
  await write(household, SENT_KEY, JSON.stringify(sent));
}
export { emptyMemory };

// What was sent to each store's cart, per week (see sent.ts).
import { readSent, type Sent } from "./sent";
export type SentMap = Record<string, Sent>; // "<week>|<store>"

export const sentKey = (week: string, store: StoreId) => `${week}|${store}`;

export async function loadSent(household: string): Promise<SentMap> {
  try {
    const raw = JSON.parse((await read(household, SENT_KEY)) ?? "{}") as Record<string, unknown>;
    const out: SentMap = {};
    for (const [k, v] of Object.entries(raw)) {
      const s = readSent(v);
      if (s) out[k] = s;
    }
    return out;
  } catch {
    return {};
  }
}
export async function saveSent(household: string, week: string, store: StoreId, sent: Sent) {
  const all = await loadSent(household);
  all[sentKey(week, store)] = sent;
  // keep the last several weeks only
  const keep = Object.keys(all).sort().slice(-12);
  await write(household, SENT_KEY, JSON.stringify(Object.fromEntries(keep.map((x) => [x, all[x]]))));
}
