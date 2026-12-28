import "server-only";
// Fred Meyer, through Kroger's public API (developer.kroger.com). It can search
// a store's shelves with today's prices and add to the signed-in shopper's cart.
// It cannot read the cart, take things out, check out, or see past orders.
//
// Needs KROGER_CLIENT_ID and KROGER_CLIENT_SECRET. Without them the shop screen
// runs on the sample store. Tokens for the shopper's cart live in app_settings
// (readable with the secret key only).

import { getSupabaseAdmin } from "@/lib/supabase/admin";
import type { Product } from "./types";

const BASE = process.env.KROGER_API_BASE ?? "https://api.kroger.com/v1";
const AUTH_KEY = "kroger_auth";
const STORE_KEY = "kroger_store";
export const KROGER_SCOPES = "cart.basic:write";

export const krogerConfigured = () => !!(process.env.KROGER_CLIENT_ID && process.env.KROGER_CLIENT_SECRET);
const basic = () => "Basic " + Buffer.from(`${process.env.KROGER_CLIENT_ID}:${process.env.KROGER_CLIENT_SECRET}`).toString("base64");

export function krogerRedirectUri(origin: string): string {
  return process.env.KROGER_REDIRECT_URI ?? `${origin}/api/kroger/callback`;
}

export function krogerAuthorizeUrl(origin: string, state: string): string {
  const q = new URLSearchParams({
    scope: KROGER_SCOPES,
    response_type: "code",
    client_id: process.env.KROGER_CLIENT_ID ?? "",
    redirect_uri: krogerRedirectUri(origin),
    state,
  });
  return `${BASE}/connect/oauth2/authorize?${q}`;
}

type Token = { access_token: string; expires_in: number; refresh_token?: string };
async function token(body: Record<string, string>): Promise<Token> {
  const res = await fetch(`${BASE}/connect/oauth2/token`, {
    method: "POST",
    headers: { Authorization: basic(), "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams(body),
    cache: "no-store",
  });
  if (!res.ok) throw Object.assign(new Error(`Fred Meyer sign-in failed (${res.status})`), { status: res.status });
  return (await res.json()) as Token;
}

// Searching needs no shopper: the app's own token, kept while this server is warm.
let appToken: { value: string; until: number } | null = null;
async function appAccess(): Promise<string> {
  if (appToken && Date.now() < appToken.until) return appToken.value;
  const t = await token({ grant_type: "client_credentials", scope: "product.compact" });
  appToken = { value: t.access_token, until: Date.now() + (t.expires_in - 120) * 1000 };
  return appToken.value;
}

// ---- the shopper's cart sign-in, per household ----

type SavedAuth = { access: string; until: number; refresh: string };

async function setting(household: string, key: string): Promise<string | null> {
  const { data } = await getSupabaseAdmin().from("app_settings").select("value").eq("household_id", household).eq("key", key).maybeSingle();
  return (data?.value as string | undefined) ?? null;
}
async function saveSetting(household: string, key: string, value: string | null) {
  const sb = getSupabaseAdmin();
  if (value == null) await sb.from("app_settings").delete().eq("household_id", household).eq("key", key);
  else await sb.from("app_settings").upsert({ household_id: household, key, value }, { onConflict: "household_id,key" });
}

export async function krogerConnected(household: string): Promise<boolean> {
  return !!(await setting(household, AUTH_KEY));
}
export async function krogerDisconnect(household: string) {
  await saveSetting(household, AUTH_KEY, null);
}

// Trade the code from the sign-in redirect for tokens and keep them.
export async function krogerFinishSignIn(household: string, code: string, origin: string) {
  const t = await token({ grant_type: "authorization_code", code, redirect_uri: krogerRedirectUri(origin) });
  if (!t.refresh_token) throw new Error("Fred Meyer didn't return a lasting sign-in");
  const saved: SavedAuth = { access: t.access_token, until: Date.now() + (t.expires_in - 120) * 1000, refresh: t.refresh_token };
  await saveSetting(household, AUTH_KEY, JSON.stringify(saved));
}

// A cart token that works right now. The refresh token is single-use, so the
// new one is saved before anything else happens. Null means sign in again.
async function shopperAccess(household: string): Promise<string | null> {
  const raw = await setting(household, AUTH_KEY);
  if (!raw) return null;
  let saved: SavedAuth;
  try {
    saved = JSON.parse(raw) as SavedAuth;
  } catch {
    return null;
  }
  if (Date.now() < saved.until) return saved.access;
  try {
    const t = await token({ grant_type: "refresh_token", refresh_token: saved.refresh });
    const next: SavedAuth = { access: t.access_token, until: Date.now() + (t.expires_in - 120) * 1000, refresh: t.refresh_token ?? saved.refresh };
    await saveSetting(household, AUTH_KEY, JSON.stringify(next));
    return next.access;
  } catch (e) {
    // Only a refused token ends the sign-in. A hiccup at Fred Meyer, or another
    // phone having just refreshed (the token is single-use), must not.
    const status = (e as { status?: number }).status;
    if (status !== 400 && status !== 401) throw e;
    const now = await setting(household, AUTH_KEY);
    if (now && now !== raw) {
      try {
        const other = JSON.parse(now) as SavedAuth;
        if (Date.now() < other.until) return other.access;
      } catch {}
    }
    await saveSetting(household, AUTH_KEY, null);
    return null;
  }
}

// ---- which store ----

export type KrogerStore = { id: string; name: string; address: string; chain: string };

export async function krogerStore(household: string): Promise<KrogerStore | null> {
  const raw = await setting(household, STORE_KEY);
  if (raw) {
    try {
      return JSON.parse(raw) as KrogerStore;
    } catch {}
  }
  const id = process.env.KROGER_LOCATION_ID;
  return id ? { id, name: "Fred Meyer", address: "", chain: "FRED MEYER" } : null;
}
export async function krogerSetStore(household: string, store: KrogerStore) {
  await saveSetting(household, STORE_KEY, JSON.stringify(store));
}

type RawLocation = { locationId: string; name: string; chain: string; address?: { addressLine1?: string; city?: string; state?: string } };
export async function krogerStoresNear(zip: string): Promise<KrogerStore[]> {
  const q = new URLSearchParams({ "filter.zipCode.near": zip, "filter.limit": "20", "filter.radiusInMiles": "20" });
  const res = await fetch(`${BASE}/locations?${q}`, { headers: { Authorization: `Bearer ${await appAccess()}`, Accept: "application/json" }, cache: "no-store" });
  if (!res.ok) throw new Error(`Couldn't look up stores (${res.status})`);
  const all = (((await res.json()) as { data?: RawLocation[] }).data ?? []).map((l) => ({
    id: l.locationId,
    name: l.name,
    chain: l.chain ?? "",
    address: [l.address?.addressLine1, l.address?.city].filter(Boolean).join(", "),
  }));
  // Fred Meyer first; other Kroger banners (QFC) after, in case that's the nearest.
  const fred = all.filter((s) => /fred/i.test(s.chain) || /fred meyer/i.test(s.name));
  return [...fred, ...all.filter((s) => !fred.includes(s))].slice(0, 8);
}

// ---- products ----

type RawProduct = {
  productId: string;
  upc?: string;
  description?: string;
  brand?: string;
  productPageURI?: string;
  images?: { perspective?: string; featured?: boolean; sizes?: { size?: string; url?: string }[] }[];
  aisleLocations?: { description?: string; number?: string }[];
  items?: { size?: string; soldBy?: string; price?: { regular?: number; promo?: number }; inventory?: { stockLevel?: string } }[];
};

export function fromKroger(p: RawProduct): Product {
  const item = p.items?.[0];
  const reg = item?.price?.regular ?? null;
  const promo = item?.price?.promo && item.price.promo > 0 ? item.price.promo : null;
  const img = p.images?.find((i) => i.featured) ?? p.images?.find((i) => i.perspective === "front") ?? p.images?.[0];
  const pic = (s: string) => img?.sizes?.find((x) => x.size === s)?.url;
  const aisle = p.aisleLocations?.[0];
  return {
    id: p.upc ?? p.productId,
    name: p.description ?? "Item",
    brand: p.brand ?? null,
    size: item?.size ?? null,
    price: promo ?? reg,
    was: promo && reg && reg > promo ? reg : null,
    byWeight: /weight/i.test(item?.soldBy ?? ""),
    image: pic("medium") ?? pic("small") ?? pic("thumbnail") ?? img?.sizes?.[0]?.url ?? null,
    aisle: aisle?.description ? (aisle.number && !/\d/.test(aisle.description) ? `${aisle.description} ${aisle.number}` : aisle.description) : null,
    url: p.productPageURI ? `https://www.fredmeyer.com${p.productPageURI}` : null,
  };
}

async function products(q: URLSearchParams): Promise<Product[]> {
  const res = await fetch(`${BASE}/products?${q}`, { headers: { Authorization: `Bearer ${await appAccess()}`, Accept: "application/json" }, cache: "no-store" });
  if (res.status === 429) throw new Error("Fred Meyer is limiting how often the app can ask. Try again in a bit.");
  if (!res.ok) throw new Error(`Fred Meyer search failed (${res.status})`);
  const data = ((await res.json()) as { data?: RawProduct[] }).data ?? [];
  // out of stock goes last, never away: the shopper may still want to see it
  const out = (p: RawProduct) => (p.items?.[0]?.inventory?.stockLevel === "TEMPORARILY_OUT_OF_STOCK" ? 1 : 0);
  return [...data].sort((a, b) => out(a) - out(b)).map(fromKroger);
}

// Kroger takes 3+ characters and at most 8 words.
export async function krogerSearch(term: string, locationId: string | null, limit = 12): Promise<Product[]> {
  const t = term.split(/\s+/).slice(0, 8).join(" ");
  if (t.length < 3) return [];
  const q = new URLSearchParams({ "filter.term": t, "filter.limit": String(limit) });
  if (locationId) q.set("filter.locationId", locationId);
  return products(q);
}

// Today's price for products already known (the household's usuals), 50 at a time.
export async function krogerByIds(ids: string[], locationId: string | null): Promise<Product[]> {
  const out: Product[] = [];
  for (let i = 0; i < ids.length; i += 50) {
    const q = new URLSearchParams({ "filter.productId": ids.slice(i, i + 50).join(","), "filter.limit": "50" });
    if (locationId) q.set("filter.locationId", locationId);
    out.push(...(await products(q)));
  }
  return out;
}

// ---- cart ----

export type CartResult = { ok: true } | { ok: false; reason: "signin" | "failed"; message: string };

// Adds to the shopper's Fred Meyer cart. There is no undo and no way to read
// the cart back, so the caller keeps its own record of what was sent.
export async function krogerAddToCart(household: string, items: { id: string; count: number }[], how: "PICKUP" | "DELIVERY"): Promise<CartResult> {
  const unsure = "Fred Meyer didn't answer, so it's not clear whether your cart was filled. Look at your cart there before trying again.";
  let access: string | null;
  try {
    access = await shopperAccess(household);
  } catch {
    return { ok: false, reason: "failed", message: "Fred Meyer isn't answering right now. Nothing was added. Try again in a minute." };
  }
  if (!access) return { ok: false, reason: "signin", message: "Sign in to Fred Meyer again to send your cart." };
  let res: Response;
  try {
    res = await fetch(`${BASE}/cart/add`, {
      method: "PUT",
      headers: { Authorization: `Bearer ${access}`, "Content-Type": "application/json", Accept: "application/json" },
      // whole numbers only: the screen already shows Fred Meyer amounts rounded up
      body: JSON.stringify({ items: items.map((i) => ({ upc: i.id, quantity: Math.max(1, Math.ceil(i.count)), modality: how })) }),
      cache: "no-store",
    });
  } catch {
    return { ok: false, reason: "failed", message: unsure };
  }
  if (res.status === 401 || res.status === 403) {
    await krogerDisconnect(household);
    return { ok: false, reason: "signin", message: "Sign in to Fred Meyer again to send your cart." };
  }
  if (res.status >= 500) return { ok: false, reason: "failed", message: unsure };
  if (!res.ok) return { ok: false, reason: "failed", message: `Fred Meyer didn't take the cart (${res.status}). Nothing was added.` };
  return { ok: true };
}
