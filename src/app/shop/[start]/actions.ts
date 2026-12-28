"use server";

import { revalidatePath } from "next/cache";
import { currentSession } from "@/lib/session";
import { choose, score, searchTerm } from "@/lib/shop/match";
import { remember, type Bought } from "@/lib/shop/memory";
import { SAMPLE } from "@/lib/shop/sample-catalog";
import { clearSampleHistory, loadMemory, saveMemory, saveSent } from "@/lib/shop/shop-data";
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

export type Found = { pick: Product | null; others: Product[]; usual: boolean };

// The product for each list line: the household's usual where there is one,
// else the best match on the shelf. A few lines at a time, so the screen fills in.
export async function lookUp(store: StoreId, lines: { key: string; name: string }[]): Promise<Record<string, Found>> {
  const household = await shopper();
  const memory = await loadMemory(household, store);
  const usualId = (key: string) => memory.picks[store]?.[key]?.id ?? null;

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
        const usual = mine ? withMine.find((p) => p.id === mine) : undefined;
        const pick = usual ?? withMine[0] ?? null;
        out[l.key] = { pick, others: withMine.filter((p) => p !== pick).slice(0, 8), usual: !!usual };
      } catch {
        out[l.key] = { pick: mine ? (known.get(mine) ?? null) : null, others: [], usual: !!(mine && known.has(mine)) };
      }
    }),
  );
  return out;
}

export async function findProducts(store: StoreId, term: string): Promise<{ products: Product[]; error?: string }> {
  const household = await shopper();
  const t = term.trim().toLowerCase();
  if (t.length < 2) return { products: [] };
  try {
    return { products: (await search(store, t, household)).slice(0, 12) };
  } catch (e) {
    return { products: [], error: e instanceof Error ? e.message : "Search failed" };
  }
}

export type SendInput = {
  store: StoreId;
  week: string;
  how: "PICKUP" | "DELIVERY";
  bought: { key: string; product: Product; count: number }[]; // list lines going in the cart
  left: string[]; // list lines left out ("have it")
  extras: { name: string; product: Product | null; count: number }[]; // added by hand
  only?: string[]; // when sending again: just these keys go to the store
};
export type SendResult = { ok: true; sentAt: string; count: number } | { ok: false; signin?: boolean; message: string };

// Put the cart in the store, then remember the trip. Nothing is ever bought
// here: checkout, the pickup time and payment all happen at the store.
export async function sendCart(input: SendInput): Promise<SendResult> {
  const household = await shopper();
  const today = todayIso(tzFor(household));
  const extraKey = (name: string) => `extra:${name.trim().toLowerCase()}`;
  const all = [
    ...input.bought.map((b) => ({ key: b.key, product: b.product, count: b.count })),
    ...input.extras.filter((x) => x.product).map((x) => ({ key: extraKey(x.name), product: x.product!, count: x.count })),
  ];
  const going = input.only ? all.filter((x) => input.only!.includes(x.key)) : all;

  if (input.store === "fredmeyer") {
    if (going.length) {
      const r = await krogerAddToCart(household, going.map((g) => ({ id: g.product.id, count: g.count })), input.how);
      if (!r.ok) return { ok: false, signin: r.reason === "signin", message: r.message };
    }
  }
  // sample: nothing leaves the app. walmart: the phone opens Walmart's own add-to-cart link.

  const total = all.reduce<number | null>((s, x) => (x.product.price != null ? (s ?? 0) + x.product.price * x.count : s), null);
  const memory = await loadMemory(household, input.store);
  await saveMemory(
    household,
    input.store,
    remember(memory, {
      store: input.store, today, week: input.week,
      bought: input.bought as Bought[], left: input.left,
      extras: input.extras.map((x) => ({ name: x.name, product: x.product })),
      total: total != null ? Math.round(total * 100) / 100 : null,
    }),
  );
  await saveSent(household, input.week, input.store, Object.fromEntries(going.map((g) => [g.key, g.count])), input.how);
  revalidatePath(`/shop/${input.week}`);
  return { ok: true, sentAt: new Date().toISOString(), count: going.length };
}

// Walmart: save the product behind a pasted link as the usual for a line.
export async function saveWalmartLink(key: string, link: string): Promise<{ product: Product | null }> {
  const household = await shopper();
  const product = parseWalmartLink(link);
  if (!product) return { product: null };
  const memory = await loadMemory(household, "walmart");
  const picks = { ...(memory.picks.walmart ?? {}) };
  picks[key] = { id: product.id, name: product.name, n: picks[key]?.id === product.id ? picks[key].n : 0, at: todayIso(tzFor(household)) };
  await saveMemory(household, "walmart", { ...memory, picks: { ...memory.picks, walmart: picks } });
  return { product };
}
export async function forgetWalmartLink(key: string) {
  const household = await shopper();
  const memory = await loadMemory(household, "walmart");
  const picks = { ...(memory.picks.walmart ?? {}) };
  delete picks[key];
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
