"use server";

import { revalidatePath } from "next/cache";
import { currentSession } from "@/lib/session";
import { choose, score, searchTerm, words } from "@/lib/shop/match";
import { memKey, remember, usual } from "@/lib/shop/memory";
import { afterSending, pending, type Sent } from "@/lib/shop/sent";
import { SAMPLE } from "@/lib/shop/sample-catalog";
import { clearSampleHistory, loadMemory, loadSent, saveMemory, saveSent, sentKey } from "@/lib/shop/shop-data";
import {
  krogerAddToCart, krogerByIds, krogerConfigured, krogerDisconnect, krogerSearch, krogerSetStore, krogerStore, krogerStoresNear, type KrogerStore,
} from "@/lib/shop/kroger";
import { parseWalmartLink } from "@/lib/shop/walmart";
import type { Product, StoreId } from "@/lib/shop/types";
import { todayIso, tzFor } from "@/lib/week";

// Shopping is the Leber household's only (see CLAUDE.md > Shopping).
async function shopper(): Promise<"leber"> {
  const s = await currentSession();
  if (!s) throw new Error("Not signed in");
  if (s.household !== "leber") throw new Error("Shopping isn't set up for this household");
  return "leber";
}

const strip = (p: Product & { words?: string[] }): Product => {
  const rest = { ...p };
  delete rest.words;
  return rest;
};

async function search(store: StoreId, term: string, household: string): Promise<Product[]> {
  // The practice store only "stocks" what matches; a real store's own search decides that.
  // (It's small, so a half match is a different thing: thyme is not basil.)
  if (store === "sample") return SAMPLE.map((p) => ({ p, s: score(term, p) })).filter((x) => x.s >= 0.7).sort((a, b) => b.s - a.s).slice(0, 12).map((x) => strip(x.p));
  if (store === "fredmeyer") {
    if (!krogerConfigured()) return [];
    const where = await krogerStore(household);
    return inOrder(term, await krogerSearch(term, where?.id ?? null));
  }
  return [];
}

// Best matches first, then whatever else the store answered with.
function inOrder(term: string, products: Product[]): Product[] {
  const c = choose(term, products);
  return c.pick ? [c.pick, ...c.others] : [];
}

export type Found = { pick: Product | null; others: Product[]; usual: boolean; failed?: boolean };

// The product for each list line: the household's usual where there is one,
// else the best match on the shelf. A few lines at a time, so the screen fills in.
export async function lookUp(store: StoreId, lines: { key: string; name: string }[]): Promise<Record<string, Found>> {
  const household = await shopper();
  const memory = await loadMemory(household, store);
  const usualId = (key: string) => usual(memory, store, key)?.id ?? null;

  // Today's price for the usuals in one request where the store allows it.
  const known = new Map<string, Product>();
  const ids = [...new Set(lines.map((l) => usualId(l.key)).filter((x): x is string => !!x))];
  if (ids.length) {
    try {
      if (store === "fredmeyer" && krogerConfigured()) {
        const where = await krogerStore(household);
        for (const p of await krogerByIds(ids, where?.id ?? null)) known.set(p.id, p);
      } else if (store === "sample") {
        for (const p of SAMPLE) if (ids.includes(p.id)) known.set(p.id, strip(p));
      }
    } catch {}
  }

  const out: Record<string, Found> = {};
  await Promise.all(
    lines.map(async (l) => {
      const term = searchTerm(l.name);
      const mine = usualId(l.key);
      try {
        const results = await search(store, term, household);
        const withMine = mine && known.has(mine) && !results.some((p) => p.id === mine) ? [known.get(mine)!, ...results] : results;
        const theUsual = mine ? withMine.find((p) => p.id === mine) : undefined;
        const pick = theUsual ?? withMine[0] ?? null;
        out[l.key] = { pick, others: withMine.filter((p) => p !== pick).slice(0, 8), usual: !!theUsual };
      } catch {
        out[l.key] = { pick: mine ? (known.get(mine) ?? null) : null, others: [], usual: !!(mine && known.has(mine)), failed: true };
      }
    }),
  );
  return out;
}

// A search the shopper typed: show everything close, not only the sure matches.
export async function findProducts(store: StoreId, term: string): Promise<{ products: Product[]; error?: string }> {
  const household = await shopper();
  const t = term.trim().toLowerCase();
  if (t.length < 2) return { products: [] };
  try {
    if (store === "sample") {
      const want = words(t);
      const loose = SAMPLE.map((p) => ({ p, s: score(t, p), hit: want.some((w) => p.words.some((x) => x.startsWith(w) || w.startsWith(x))) }))
        .filter((x) => x.s > 0.2 || x.hit)
        .sort((a, b) => b.s - a.s);
      return { products: loose.slice(0, 15).map((x) => strip(x.p)) };
    }
    return { products: (await search(store, t, household)).slice(0, 15) };
  } catch (e) {
    return { products: [], error: e instanceof Error ? e.message : "Search failed" };
  }
}

export type SendInput = {
  store: StoreId;
  week: string;
  how: "PICKUP" | "DELIVERY";
  // everything wanted in the cart, list lines and extras ("extra:<name>" keys) alike
  cart: { key: string; name: string; product: Product; count: number; chosen?: boolean }[];
  left: string[]; // list lines the shopper said they already have
};
export type SendResult = { ok: true; sent: Sent; count: number } | { ok: false; signin?: boolean; message: string };

// Put what's new in the store's cart, then remember the trip. What's new is
// worked out here against the saved record, never taken from the phone, so two
// phones or a second tap can't double the cart. Nothing is ever bought here:
// checkout, the pickup time and payment all happen at the store.
export async function sendCart(input: SendInput): Promise<SendResult> {
  const household = await shopper();
  const today = todayIso(tzFor(household));
  const cart = input.cart.filter((c) => c.product?.id && c.count > 0).slice(0, 300);
  const before = (await loadSent(household))[sentKey(input.week, input.store)] ?? null;
  const { send } = pending(cart.map((c) => ({ key: c.key, name: c.name, id: c.product.id, count: c.count })), before);

  if (input.store === "fredmeyer" && send.length) {
    // one entry per product, however many lines chose it
    const byId = new Map<string, number>();
    for (const l of send) byId.set(l.id, (byId.get(l.id) ?? 0) + l.add);
    const r = await krogerAddToCart(household, [...byId].map(([id, count]) => ({ id, count })), input.how);
    if (!r.ok) return { ok: false, signin: r.reason === "signin", message: r.message };
  }
  // sample: nothing leaves the app. walmart: the phone opens Walmart's own add-to-cart link.

  // First thing after the store says yes: write down what's there.
  const sent = afterSending(before, send, new Date().toISOString(), input.how);
  await saveSent(household, input.week, input.store, sent);

  try {
    const total = cart.reduce<number | null>((s, x) => (x.product.price != null ? (s ?? 0) + x.product.price * x.count : s), null);
    const extra = (k: string) => k.startsWith("extra:");
    const memory = await loadMemory(household, input.store);
    await saveMemory(
      household,
      input.store,
      remember(memory, {
        store: input.store, today, week: input.week,
        bought: cart.filter((c) => !extra(c.key)).map((c) => ({ key: c.key, product: c.product, count: c.count, chosen: c.chosen })),
        left: input.left.slice(0, 300),
        extras: cart.filter((c) => extra(c.key)).map((c) => ({ name: c.name, product: c.product })),
        total: total != null ? Math.round(total * 100) / 100 : null,
      }),
    );
  } catch {
    // the cart is filled and recorded; what it learns from the trip can wait
  }
  revalidatePath(`/shop/${input.week}`);
  return { ok: true, sent, count: send.length };
}

// Walmart: save the product behind a pasted link as the usual for a line.
export async function saveWalmartLink(key: string, link: string): Promise<{ product: Product | null }> {
  const household = await shopper();
  const product = parseWalmartLink(link);
  if (!product) return { product: null };
  const memory = await loadMemory(household, "walmart");
  const picks = { ...(memory.picks.walmart ?? {}) };
  const k = memKey(key);
  picks[k] = { id: product.id, name: product.name, n: picks[k]?.id === product.id ? picks[k].n : 0, at: todayIso(tzFor(household)), chosen: true };
  await saveMemory(household, "walmart", { ...memory, picks: { ...memory.picks, walmart: picks } });
  return { product };
}
export async function forgetWalmartLink(key: string) {
  const household = await shopper();
  const memory = await loadMemory(household, "walmart");
  const picks = { ...(memory.picks.walmart ?? {}) };
  delete picks[memKey(key)];
  await saveMemory(household, "walmart", { ...memory, picks: { ...memory.picks, walmart: picks } });
}

export async function storesNear(zip: string): Promise<{ stores: KrogerStore[]; error?: string }> {
  await shopper();
  if (!/^\d{5}$/.test(zip.trim())) return { stores: [], error: "Enter a 5 digit ZIP code" };
  try {
    return { stores: await krogerStoresNear(zip.trim()) };
  } catch (e) {
    return { stores: [], error: e instanceof Error ? e.message : "Couldn't look up stores" };
  }
}
export async function chooseStore(store: KrogerStore, week: string) {
  const household = await shopper();
  await krogerSetStore(household, { id: String(store.id).slice(0, 12), name: String(store.name).slice(0, 80), address: String(store.address).slice(0, 120), chain: String(store.chain).slice(0, 40) });
  revalidatePath(`/shop/${week}`);
}
export async function signOutOfFredMeyer(week: string) {
  await krogerDisconnect(await shopper());
  revalidatePath(`/shop/${week}`);
}
export async function resetSample(week: string) {
  await clearSampleHistory(await shopper());
  revalidatePath(`/shop/${week}`);
}
