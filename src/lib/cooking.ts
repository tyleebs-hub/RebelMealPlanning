// The recipes being cooked right now, kept on this phone only (see CLAUDE.md >
// Cooking). Up to three; each remembers its batch size and the step it's on.

import { useSyncExternalStore } from "react";

export const MAX_GOING = 3;
// A recipe nobody has touched for this long comes off by itself, so last night's
// dinner isn't still "cooking" tomorrow.
export const STALE_MS = 6 * 60 * 60 * 1000;

export type Going = {
  id: string;
  title: string;
  mult: number;
  step: number | null; // index into the recipe's step lines; null before the first tap
  stepNo: number; // that step's number as shown (headings don't count), 0 before starting
  total: number; // numbered steps in the recipe, 0 until it has loaded
  at?: number; // when it was last started, opened or moved on (ms)
};
export type Cooking = { items: Going[]; open: string | null };

// What the cooking screen needs of a recipe, also kept so it opens with no wait.
export type CookRecipe = {
  id: string;
  title: string;
  base_servings: number;
  ingredients: { id: string; qty: number | null; unit: string | null; item: string; raw_text: string | null; is_pantry_staple: boolean }[];
  steps: string[];
};

const KEY = "cooking-v1";
const DATA_KEY = "cooking-recipes-v1";
const EVENT = "cooking-change";
const EMPTY: Cooking = { items: [], open: null };

let cachedRaw: string | null | undefined;
let cached: Cooking = EMPTY;
let cachedUntil = Infinity; // when the first of them goes stale

const fresh = (g: Going, now: number) => g.at == null || now - g.at < STALE_MS;

function read(): Cooking {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {}
  const now = Date.now();
  if (raw === cachedRaw && now < cachedUntil) return cached;
  cachedRaw = raw;
  try {
    const v = raw ? (JSON.parse(raw) as Cooking) : EMPTY;
    const items = Array.isArray(v.items) ? v.items.filter((g) => fresh(g, now)).slice(0, MAX_GOING) : [];
    const open = items.some((g) => g.id === v.open) ? v.open : (items[0]?.id ?? null);
    cached = items.length ? { items, open } : EMPTY;
  } catch {
    cached = EMPTY;
  }
  cachedUntil = Math.min(Infinity, ...cached.items.map((g) => (g.at ?? now) + STALE_MS));
  return cached;
}

function write(next: Cooking) {
  try {
    localStorage.setItem(KEY, JSON.stringify(next));
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

// Clear out what has gone stale, and start the clock on anything saved before
// there was one. Runs when a page opens, when the phone comes back to it, and
// once a minute while it's showing.
function sweep() {
  let raw: string | null = null;
  try {
    raw = localStorage.getItem(KEY);
  } catch {}
  if (!raw) return;
  const now = Date.now();
  const c = read();
  const items = c.items.map((g) => (g.at == null ? { ...g, at: now } : g));
  const next = JSON.stringify({ items, open: c.open });
  if (next === raw) return;
  if (items.length) write({ items, open: c.open });
  else forgetCooking();
  const keep = new Set(items.map((g) => g.id));
  const saved = savedRecipes();
  if (Object.keys(saved).some((id) => !keep.has(id))) saveRecipes(Object.fromEntries(Object.entries(saved).filter(([id]) => keep.has(id))));
}

function subscribe(fn: () => void) {
  const wake = () => document.visibilityState === "visible" && sweep();
  window.addEventListener(EVENT, fn);
  window.addEventListener("storage", fn);
  document.addEventListener("visibilitychange", wake);
  const tick = window.setInterval(sweep, 60_000);
  sweep();
  return () => {
    window.removeEventListener(EVENT, fn);
    window.removeEventListener("storage", fn);
    document.removeEventListener("visibilitychange", wake);
    window.clearInterval(tick);
  };
}

export function useCooking(): Cooking {
  return useSyncExternalStore(subscribe, read, () => EMPTY);
}

// Start a recipe, or bring it to the front if it's already going. False when
// three others are going and there's no room.
export function startCooking(recipe: { id: string; title: string; mult?: number }): boolean {
  const c = read();
  if (c.items.some((g) => g.id === recipe.id)) {
    write({ items: c.items.map((g) => (g.id === recipe.id ? { ...g, at: Date.now() } : g)), open: recipe.id });
    return true;
  }
  if (c.items.length >= MAX_GOING) return false;
  const mult = Math.max(1, Math.min(8, Math.round(recipe.mult ?? 1)));
  write({ items: [...c.items, { id: recipe.id, title: recipe.title, mult, step: null, stepNo: 0, total: 0, at: Date.now() }], open: recipe.id });
  return true;
}

export function openCooking(id: string) {
  const c = read();
  if (c.items.some((g) => g.id === id) && c.open !== id) write({ items: c.items.map((g) => (g.id === id ? { ...g, at: Date.now() } : g)), open: id });
}

export function updateCooking(id: string, patch: Partial<Omit<Going, "id">>) {
  const c = read();
  const at = c.items.findIndex((g) => g.id === id);
  if (at < 0) return;
  const cur = c.items[at];
  if ((Object.keys(patch) as (keyof typeof patch)[]).every((k) => cur[k] === patch[k])) return;
  const items = c.items.slice();
  // moving to another step or batch size is using it; the step count loading in is not
  const used = "step" in patch || "mult" in patch;
  items[at] = { ...cur, ...patch, ...(used ? { at: Date.now() } : {}) };
  write({ ...c, items });
}

// Take a recipe off the list. Returns what's needed to put it back.
export function finishCooking(id: string): { item: Going; at: number } | null {
  const c = read();
  const at = c.items.findIndex((g) => g.id === id);
  if (at < 0) return null;
  const items = c.items.filter((g) => g.id !== id);
  write({ items, open: c.open === id ? (items[Math.min(at, items.length - 1)]?.id ?? null) : c.open });
  return { item: c.items[at], at };
}

export function restoreCooking(undo: { item: Going; at: number }) {
  const c = read();
  if (c.items.some((g) => g.id === undo.item.id) || c.items.length >= MAX_GOING) return;
  const items = c.items.slice();
  items.splice(Math.min(undo.at, items.length), 0, { ...undo.item, at: Date.now() });
  write({ items, open: undo.item.id });
}

// Signing out leaves nothing of the household's on the phone.
export function forgetCooking() {
  try {
    localStorage.removeItem(KEY);
    localStorage.removeItem(DATA_KEY);
  } catch {}
  window.dispatchEvent(new Event(EVENT));
}

export function savedRecipes(): Record<string, CookRecipe> {
  try {
    return JSON.parse(localStorage.getItem(DATA_KEY) ?? "{}") as Record<string, CookRecipe>;
  } catch {
    return {};
  }
}

export function saveRecipes(all: Record<string, CookRecipe>) {
  try {
    localStorage.setItem(DATA_KEY, JSON.stringify(all));
  } catch {}
}
