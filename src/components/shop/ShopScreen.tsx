"use client";

// The shop screen: the week's grocery list as real products, ready to go in a
// store's cart. See CLAUDE.md > Shopping. Nothing is ever bought here; checkout
// happens at the store.

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { money } from "@/lib/cost";
import { howMany } from "@/lib/shop/packs";
import { pending, type CartLine, type Sent } from "@/lib/shop/sent";
import type { Suggestion } from "@/lib/shop/memory";
import type { KrogerStore } from "@/lib/shop/kroger";
import type { Need, Product, StoreId } from "@/lib/shop/types";
import { findProducts, lookUp, resetSample, sendCart, type Found } from "@/app/shop/[start]/actions";
import { ProductSheet, SendSheet, Stepper, Thumb } from "@/components/shop/ShopSheets";
import { FredMeyerSetup } from "@/components/shop/FredMeyerSetup";
import { WalmartSide } from "@/components/shop/WalmartSide";

export type ShopNeed = Need & { aisle: string; got: boolean };
export type Side = {
  store: StoreId;
  have: string[]; // list lines usually already in the kitchen
  suggestions: Suggestion[];
  sent: Sent | null;
  trips: number;
  saved: Record<string, Product>; // Walmart: the product saved for a thing
};
export type ShopProps = {
  start: string;
  needs: ShopNeed[];
  meals: number;
  unlisted: string[]; // meals with no ingredient list
  main: StoreId; // "fredmeyer", or "sample" until it's set up
  fredMeyer: { live: boolean; connected: boolean; store: KrogerStore | null };
  note: string | null;
  first: StoreId;
  sides: [Side, Side];
};

// What's on the list is the same whichever store it goes to; which product and
// how many is the store's own.
export type Shared = { out: Record<string, boolean>; extras: string[] }; // out: true = I have it, false = added back
export type Draft = { counts: Record<string, number>; picks: Record<string, Product>; how: "PICKUP" | "DELIVERY" };
const NO_SHARED: Shared = { out: {}, extras: [] };
const NO_DRAFT: Draft = { counts: {}, picks: {}, how: "PICKUP" };

function load<T>(key: string, empty: T): T {
  try {
    const raw = localStorage.getItem(key);
    return raw ? { ...empty, ...(JSON.parse(raw) as T) } : empty;
  } catch {
    return empty;
  }
}
function save(key: string, value: unknown) {
  try {
    localStorage.setItem(key, JSON.stringify(value));
  } catch {}
}
export const loadDraft = (start: string, store: StoreId) => load<Draft>(`shop2:${start}:${store}`, NO_DRAFT);
export const saveDraft = (start: string, store: StoreId, d: Draft) => save(`shop2:${start}:${store}`, d);

const noop = () => () => {};
export const extraKey = (name: string) => `extra:${name.trim().toLowerCase()}`;
export const STORE_NAME: Record<StoreId, string> = { fredmeyer: "Fred Meyer", walmart: "Walmart", sample: "Fred Meyer" };
export type SharedApi = { shared: Shared; setShared: (fn: (s: Shared) => Shared) => void };

export function ShopScreen(props: ShopProps) {
  const { main, first, note } = props;
  // The draft lives on this phone, so the list is drawn once the page is in the browser.
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const [store, setStore] = useState<StoreId>(first);
  const [seen, setSeen] = useState<StoreId[]>([first]);
  const pick = (s: StoreId) => {
    setStore(s);
    setSeen((v) => (v.includes(s) ? v : [...v, s]));
  };

  return (
    <div className="mt-4">
      <div className="grid grid-cols-2 gap-1 rounded-2xl bg-rule2 p-1" role="tablist" aria-label="Store">
        {[main, "walmart" as StoreId].map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={store === s}
            onClick={() => pick(s)}
            className={`min-h-11 rounded-xl text-[0.9375rem] font-semibold transition-colors ${store === s ? "bg-card text-ink shadow-sm" : "text-ink2"}`}
          >
            {STORE_NAME[s]}
          </button>
        ))}
      </div>

      {note && <p className="mt-3 rounded-xl bg-go-soft px-4 py-2.5 text-sm text-[var(--teal-text)]" role="status">{note}</p>}

      {!mounted ? (
        <div className="mt-4 space-y-3" aria-hidden>
          <div className="skeleton h-20" />
          <div className="skeleton h-16" />
          <div className="skeleton h-16" />
          <div className="skeleton h-16" />
        </div>
      ) : (
        <Sides {...props} store={store} seen={seen} />
      )}
    </div>
  );
}

// Holds the part of the list both stores share. Only drawn in the browser, so
// it can start from what this phone saved.
function Sides(props: ShopProps & { store: StoreId; seen: StoreId[] }) {
  const { start, main, sides, store, seen } = props;
  const [shared, setSharedState] = useState<Shared>(() => load<Shared>(`shop2:${start}`, NO_SHARED));
  const api: SharedApi = {
    shared,
    setShared: (fn) =>
      setSharedState((s) => {
        const next = fn(s);
        save(`shop2:${start}`, next);
        return next;
      }),
  };
  return (
    <>
      {seen.includes(main) && (
        <div hidden={store !== main}>
          <StoreSide {...props} {...api} side={sides[0]} active={store === main} />
        </div>
      )}
      {seen.includes("walmart") && (
        <div hidden={store !== "walmart"}>
          <WalmartSide start={start} needs={props.needs} unlisted={props.unlisted} {...api} side={sides[1]} active={store === "walmart"} />
        </div>
      )}
    </>
  );
}

const SPOON = /^(tsp|tbsp|teaspoons?|tablespoons?|pinch|dash)$/i;
// A spoonful or two of something from the pantry shelf isn't worth a whole new jar.
const spoonful = (n: ShopNeed) => n.aisle === "Pantry" && SPOON.test(n.unit ?? "") && (n.qty ?? 0) <= (/^tb|^tablespoon/i.test(n.unit ?? "") ? 2 : 6);

// Which lines are going in the cart: everything a recipe needs, except what's
// probably in the kitchen already, unless the shopper says otherwise.
export function useLines(needs: ShopNeed[], have: string[], out: Shared["out"]) {
  return useMemo(() => {
    const kitchen = new Set(have);
    const quiet = (n: ShopNeed) => n.staple || n.got || kitchen.has(n.key) || spoonful(n);
    const going = needs.filter((n) => (out[n.key] === undefined ? !quiet(n) : !out[n.key]));
    const rest = needs.filter((n) => !going.includes(n));
    const why = (n: ShopNeed) =>
      out[n.key] ? "You said you have it" : n.got ? "Checked off your grocery list" : kitchen.has(n.key) ? "You usually have this" : spoonful(n) ? "Only a spoonful needed" : "You probably have this";
    // only what the shopper said themselves teaches the app anything
    const said = needs.filter((n) => out[n.key] === true).map((n) => n.key);
    return { going, rest, why, said };
  }, [needs, have, out]);
}

// Add something by hand; says so instead when it's already there.
export function useAddExtra({ shared, setShared }: SharedApi, going: ShopNeed[]) {
  const [notice, setNotice] = useState<string | null>(null);
  const add = (name: string): string | null => {
    const typed = name.trim().replace(/\s+/g, " ");
    if (!typed) return null;
    const clean = typed.charAt(0).toUpperCase() + typed.slice(1);
    const same = (a: string) => a.trim().toLowerCase() === clean.toLowerCase();
    if (shared.extras.some(same) || going.some((n) => same(n.name))) {
      setNotice(`${clean} is already on your list.`);
      return null;
    }
    setNotice(null);
    setShared((s) => ({ ...s, extras: [...s.extras, clean] }));
    return clean;
  };
  return { add, notice };
}

export type Undo = { label: string; run: () => void } | null;
export function useUndo() {
  const [undo, setUndo] = useState<Undo>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const offer = (u: Undo) => {
    if (timer.current) clearTimeout(timer.current);
    setUndo(u);
    if (u) timer.current = setTimeout(() => setUndo(null), 6000);
  };
  return { undo, offer };
}

export function UndoBar({ undo, onDone }: { undo: Undo; onDone: () => void }) {
  if (!undo) return null;
  return (
    <div className="mx-auto mb-2 flex max-w-2xl items-center justify-between gap-3 rounded-2xl bg-ink px-4 py-2 text-sm text-paper shadow-[var(--shadow-sheet)]" role="status">
      <span className="truncate">{undo.label}</span>
      <button type="button" className="shrink-0 font-semibold underline underline-offset-2" onClick={() => { undo.run(); onDone(); }}>Undo</button>
    </div>
  );
}

export function Unlisted({ names }: { names: string[] }) {
  if (names.length === 0) return null;
  return (
    <p className="mt-3 rounded-xl bg-amber-soft px-4 py-2.5 text-sm text-[var(--amber-text)]">
      Not on this list: <span className="font-semibold">{names.join(", ")}</span>. {names.length === 1 ? "It has" : "They have"} no ingredients saved, so add what {names.length === 1 ? "it needs" : "they need"} below.
    </p>
  );
}

export function LeftOut({ rest, why, onAdd }: { rest: ShopNeed[]; why: (n: ShopNeed) => string; onAdd: (n: ShopNeed) => void }) {
  const [show, setShow] = useState(false);
  if (rest.length === 0) return null;
  return (
    <section className="card mt-6 px-4">
      <button type="button" aria-expanded={show} onClick={() => setShow((v) => !v)} className="flex min-h-14 w-full items-center justify-between gap-3 text-left">
        <span>
          <span className="block font-semibold">Left out: probably in your kitchen</span>
          <span className="block text-sm text-ink2">{rest.length} {rest.length === 1 ? "thing" : "things"} your meals use. Add any you&apos;re out of.</span>
        </span>
        <Icon name="down" size={18} className={`shrink-0 text-ink2 transition-transform ${show ? "rotate-180" : ""}`} />
      </button>
      {show && (
        <ul className="divide-y divide-rule2 border-t border-rule2">
          {rest.map((n) => (
            <li key={n.key} className="flex min-h-14 items-center justify-between gap-3 py-1.5">
              <span className="min-w-0">
                <span className="block leading-snug">{n.name}{n.amount && <span className="text-ink2"> · {n.amount}</span>}</span>
                <span className="block text-sm text-ink2">{why(n)}</span>
              </span>
              <button type="button" className="btn btn-sm shrink-0" onClick={() => onAdd(n)}><Icon name="plus" size={15} />Add</button>
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

type Row = { key: string; name: string; amount: string; need: ShopNeed | null };

function StoreSide({ start, needs, meals, unlisted, main, fredMeyer, side, active, shared, setShared }: ShopProps & SharedApi & { side: Side; active: boolean }) {
  const store = main;
  const sample = store === "sample";
  const [draft, setDraft] = useState<Draft>(() => loadDraft(start, store));
  const [found, setFound] = useState<Record<string, Found>>({});
  const [sent, setSent] = useState<Sent | null>(side.sent);
  const [open, setOpen] = useState<string | null>(null); // row key whose sheet is open
  const [sending, setSending] = useState(false);
  const [again, setAgain] = useState(0); // bumped to retry failed lookups
  const asked = useRef(new Set<string>());
  const [, startTransition] = useTransition();
  const { undo, offer } = useUndo();

  const change = (fn: (d: Draft) => Draft) =>
    setDraft((d) => {
      const next = fn(d);
      saveDraft(start, store, next);
      return next;
    });

  const { going, rest, why, said } = useLines(needs, side.have, shared.out);
  const { add, notice } = useAddExtra({ shared, setShared }, going);
  const canSearch = sample || (fredMeyer.live && !!fredMeyer.store);
  const rows: Row[] = useMemo(
    () => [
      ...going.map((n) => ({ key: n.key, name: n.name, amount: n.amount, need: n })),
      ...shared.extras.map((name) => ({ key: extraKey(name), name, amount: "", need: null })),
    ],
    [going, shared.extras],
  );

  // Find a product for each row, a few at a time so the list fills in from the
  // top instead of all waiting on the slowest one. Each row is asked once; one
  // the store couldn't answer is asked again on "Try again".
  useEffect(() => {
    if (!canSearch) return;
    const todo = rows.filter((r) => !asked.current.has(r.key));
    if (todo.length === 0) return;
    for (const r of todo) asked.current.add(r.key);
    void (async () => {
      for (let i = 0; i < todo.length; i += 6) {
        const batch = todo.slice(i, i + 6).map((r) => ({ key: r.key, name: r.name }));
        let res: Record<string, Found>;
        try {
          res = await lookUp(store, batch);
        } catch {
          res = Object.fromEntries(batch.map((b) => [b.key, { pick: null, others: [], usual: false, failed: true }]));
        }
        for (const [k, f] of Object.entries(res)) if (f.failed) asked.current.delete(k);
        setFound((f) => ({ ...f, ...res }));
      }
    })();
  }, [rows, store, canSearch, again]);

  // Fred Meyer takes whole numbers, so that's what the screen shows for it.
  const whole = store === "fredmeyer";
  const lines = useMemo(() => {
    const first = new Map<string, string>(); // product id -> the row that already has it
    return rows.map((r) => {
      const product = draft.picks[r.key] ?? found[r.key]?.pick ?? null;
      const f = found[r.key];
      const base = { row: r, product, loading: canSearch && !f && !draft.picks[r.key], failed: !product && !!f?.failed, usual: !draft.picks[r.key] && !!f?.usual, chosen: !!draft.picks[r.key] };
      if (!product) return { ...base, count: 0, covered: null as string | null };
      // Two lines that come to the same product (butter by the spoon and by the
      // stick): one package covers both unless the shopper asks for another.
      const earlier = first.get(product.id);
      if (earlier && draft.counts[r.key] === undefined) return { ...base, count: 0, covered: earlier };
      if (!earlier) first.set(product.id, r.name);
      const raw = draft.counts[r.key] ?? (r.need ? howMany(r.need, product).count : product.byWeight ? 1 : 1);
      return { ...base, count: whole ? Math.ceil(raw) : raw, covered: null as string | null };
    });
  }, [rows, draft, found, canSearch, whole]);

  const cart: (CartLine & { product: Product; chosen: boolean })[] = lines
    .filter((l) => l.product && l.count > 0)
    .map((l) => ({ key: l.row.key, name: l.row.name, id: l.product!.id, count: l.count, product: l.product!, chosen: l.chosen }));
  const names = Object.fromEntries(needs.map((n) => [n.key, n.name]));
  const todo = pending(cart, sent, names);
  const price = (id: string) => cart.find((c) => c.id === id)?.product.price ?? 0;
  const total = cart.reduce((s, c) => s + (c.product.price ?? 0) * c.count, 0);
  const totalNew = todo.send.reduce((s, l) => s + price(l.id) * l.add, 0);
  const waiting = lines.some((l) => l.loading);
  const missing = lines.filter((l) => !l.product && !l.loading).map((l) => l.row.name);
  const unpriced = cart.some((c) => c.product.price == null);

  const takeOff = (r: Row) => {
    if (r.need) {
      const before = shared.out[r.key];
      setShared((s) => ({ ...s, out: { ...s.out, [r.key]: true } }));
      offer({ label: `Took off ${r.name}`, run: () => setShared((s) => { const out = { ...s.out }; if (before === undefined) delete out[r.key]; else out[r.key] = before; return { ...s, out }; }) });
    } else {
      setShared((s) => ({ ...s, extras: s.extras.filter((e) => e !== r.name) }));
      offer({ label: `Took off ${r.name}`, run: () => setShared((s) => (s.extras.includes(r.name) ? s : { ...s, extras: [...s.extras, r.name] })) });
    }
  };
  const setCount = (r: Row, v: number) => (v <= 0 ? takeOff(r) : change((d) => ({ ...d, counts: { ...d.counts, [r.key]: v } })));

  const openRow = open ? rows.find((r) => r.key === open) ?? null : null;
  const openLine = openRow ? lines.find((l) => l.row.key === openRow.key) : null;
  const offered = side.suggestions.filter((s) => !shared.extras.some((x) => x.toLowerCase() === s.key));
  const inCart = sample ? "Sent" : "In your cart";

  const renderRow = (l: (typeof lines)[number]) => {
    const { row, product, count, loading, failed, usual, covered } = l;
    const was = sent?.items[row.key];
    const more = was && product && (!was.id || was.id === product.id) && count > was.n ? Math.round((count - was.n) * 10) / 10 : 0;
    return (
      <li key={row.key} className="flex items-center gap-2 py-2.5">
        <button type="button" onClick={() => (failed ? setAgain((n) => n + 1) : setOpen(row.key))} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl py-1 text-left">
          <Thumb product={product} loading={loading} />
          <span className="min-w-0 flex-1">
            <span className="flex flex-wrap items-baseline gap-x-2">
              <span className="font-semibold leading-snug">{row.name}</span>
              {row.amount && <span className="text-sm text-ink2">{row.amount}</span>}
            </span>
            {loading ? (
              <span className="skeleton mt-1.5 block h-3.5 w-40" />
            ) : covered ? (
              <span className="mt-0.5 block text-sm leading-snug text-ink2">Same {product!.name.toLowerCase()} as {covered}. One covers both.</span>
            ) : product ? (
              <span className="mt-0.5 block text-sm leading-snug text-ink2">
                <span className="line-clamp-1">{product.name}{product.size ? `, ${product.size}` : ""}</span>
                <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                  {product.price != null && <span className="tabular-nums">{money(product.price)}{product.byWeight ? " a lb" : ""}</span>}
                  {product.was != null && <span className="tag bg-amber-soft text-[var(--amber-text)]">On sale</span>}
                  {usual && <span className="tag tag-go">Your usual</span>}
                  {was && was.id && was.id !== product.id ? <span className="tag bg-amber-soft text-[var(--amber-text)]">Changed, not sent yet</span> : more ? <span className="tag bg-amber-soft text-[var(--amber-text)]">{more} more to send</span> : was ? <span className="tag tag-go">{inCart}</span> : null}
                </span>
              </span>
            ) : failed ? (
              <span className="mt-0.5 block text-sm text-[var(--amber-text)]">Couldn&apos;t reach the store. Tap to try again.</span>
            ) : (
              <span className="mt-0.5 block text-sm text-[var(--amber-text)]">{canSearch ? "Not found. Tap to search." : "Waiting on Fred Meyer setup"}</span>
            )}
          </span>
        </button>
        {covered ? (
          <button type="button" className="btn btn-sm shrink-0" onClick={() => change((d) => ({ ...d, counts: { ...d.counts, [row.key]: 1 } }))}>Add another</button>
        ) : product ? (
          <Stepper label={row.name} value={count} byWeight={!!product.byWeight && !whole} onChange={(v) => setCount(row, v)} />
        ) : !row.need ? (
          <button type="button" className="icon-btn shrink-0" aria-label={`Take ${row.name} off`} onClick={() => takeOff(row)}><Icon name="close" size={18} /></button>
        ) : null}
      </li>
    );
  };

  return (
    <>
      {sample ? (
        <div className="mt-3 rounded-2xl border border-dashed border-rule px-4 py-3 text-sm text-ink2">
          <p><span className="font-semibold text-ink">Practice store.</span> Fred Meyer isn&apos;t connected yet, so these products and prices are made up and nothing leaves the app.</p>
          {(side.trips > 0 || sent) && (
            <button
              type="button"
              className="link mt-1.5"
              onClick={() => startTransition(async () => {
                await resetSample(start);
                try {
                  for (const k of Object.keys(localStorage)) if (k.startsWith("shop2:") && k.endsWith(":sample")) localStorage.removeItem(k);
                } catch {}
                window.location.reload();
              })}
            >
              Start practice over
            </button>
          )}
        </div>
      ) : (
        <FredMeyerSetup start={start} connected={fredMeyer.connected} where={fredMeyer.store} />
      )}
      <Unlisted names={unlisted} />

      <section className="mt-5" aria-label="Going in your cart">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="section-title">From your meals</h2>
          <span className="text-sm text-ink2">{going.length} {going.length === 1 ? "item" : "items"}, {meals} {meals === 1 ? "meal" : "meals"}</span>
        </div>
        {going.length === 0 ? (
          <p className="mt-2 text-sm text-ink2">Everything this week&apos;s meals need is already in your kitchen.</p>
        ) : (
          <ul className="mt-1 divide-y divide-rule2">{lines.filter((l) => l.row.need).map(renderRow)}</ul>
        )}
      </section>

      <section className="mt-6" aria-label="Anything else">
        <h2 className="section-title">Anything else?</h2>
        {shared.extras.length > 0 && <ul className="mt-1 divide-y divide-rule2">{lines.filter((l) => !l.row.need).map(renderRow)}</ul>}
        {offered.length > 0 && (
          <div className="mt-2.5">
            <p className="text-sm text-ink2">You often get these too</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {offered.map((s) => (
                <button key={s.key} type="button" className="chip" title={s.why} onClick={() => add(s.name)}>
                  <Icon name="plus" size={15} />
                  {s.name}
                </button>
              ))}
            </div>
          </div>
        )}
        <AddBox onAdd={add} />
        {notice && <p className="mt-2 text-sm text-ink2" role="status">{notice}</p>}
      </section>

      {todo.extra.length > 0 && (
        <p className="mt-6 rounded-xl bg-amber-soft px-4 py-3 text-sm text-[var(--amber-text)]" role="status">
          <span className="font-semibold">{sample ? "In a real cart, these would still be there:" : "Still in your Fred Meyer cart:"}</span>{" "}
          {todo.extra.map((e) => `${e.name} (${e.n})`).join(", ")}. This app can only add, so take {todo.extra.length === 1 && todo.extra[0].n === 1 ? "it" : "them"} out at Fred Meyer.
        </p>
      )}

      <LeftOut rest={rest} why={why} onAdd={(n) => setShared((s) => ({ ...s, out: { ...s.out, [n.key]: false } }))} />

      {active && (
        <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-20 px-3 sm:bottom-4">
          <UndoBar undo={undo} onDone={() => offer(null)} />
          <div className="mx-auto flex max-w-2xl items-center gap-3 rounded-2xl border border-rule bg-card p-2.5 pl-4 shadow-[var(--shadow-sheet)]">
            <div className="min-w-0 flex-1">
              <p className="font-semibold tabular-nums leading-tight">{waiting ? "Finding products…" : `About ${money(total)}`}</p>
              <p className="truncate text-sm text-ink2">
                {sent && todo.send.length === 0
                  ? `${cart.length} ${cart.length === 1 ? "item" : "items"}, all ${sample ? "sent" : "in your cart"}`
                  : sent
                    ? `${todo.send.length} to send, about ${money(totalNew)}`
                    : `${cart.length} ${cart.length === 1 ? "item" : "items"}${missing.length ? `, ${missing.length} not found` : unpriced ? ", some without a price" : ""}`}
              </p>
            </div>
            {sent && todo.send.length === 0 ? (
              sample ? (
                <span className="btn" aria-disabled>Practice done</span>
              ) : (
                <a className="btn btn-primary" href="https://www.fredmeyer.com/cart" target="_blank" rel="noreferrer">Check out at Fred Meyer</a>
              )
            ) : (
              <button type="button" className="btn btn-primary" disabled={todo.send.length === 0 || waiting} onClick={() => setSending(true)}>
                {sent ? "Send the changes" : "Add to cart"}
              </button>
            )}
          </div>
        </div>
      )}

      {openRow && (
        <ProductSheet
          store={store}
          title={openRow.name}
          subtitle={openRow.need ? [openRow.amount, openRow.need.from.length ? `for ${openRow.need.from.slice(0, 2).join(", ")}${openRow.need.from.length > 2 ? ` and ${openRow.need.from.length - 2} more` : ""}` : ""].filter(Boolean).join(" · ") : "Added by you"}
          current={openLine?.product ?? null}
          options={[found[openRow.key]?.pick, ...(found[openRow.key]?.others ?? [])].filter((p): p is Product => !!p)}
          canSearch={canSearch}
          search={(term) => findProducts(store, term)}
          onPick={(p) => {
            change((d) => {
              const counts = { ...d.counts };
              delete counts[openRow.key]; // a different package size: work the count out again
              return { ...d, counts, picks: { ...d.picks, [openRow.key]: p } };
            });
            setOpen(null);
          }}
          leaveOut={{ label: openRow.need ? "I already have this" : "Take it off", run: () => { takeOff(openRow); setOpen(null); } }}
          onClose={() => setOpen(null)}
        />
      )}
      {sending && (
        <SendSheet
          store={store}
          canSend={sample || fredMeyer.connected}
          start={start}
          how={draft.how}
          setHow={(how) => change((d) => ({ ...d, how }))}
          count={todo.send.length}
          again={!!sent}
          total={sent ? totalNew : total}
          missing={missing}
          rounded={whole && cart.some((c) => c.product.byWeight)}
          onClose={() => setSending(false)}
          send={async () => {
            const res = await sendCart({
              store, week: start, how: draft.how,
              cart: cart.map((c) => ({ key: c.key, name: c.name, product: c.product, count: c.count, chosen: c.chosen })),
              left: said,
            });
            if (res.ok) setSent(res.sent);
            return res;
          }}
        />
      )}
    </>
  );
}

export function AddBox({ onAdd, placeholder = "Add milk, bananas, paper towels…" }: { onAdd: (name: string) => void; placeholder?: string }) {
  const [v, setV] = useState("");
  return (
    <form
      className="mt-3 flex gap-2"
      onSubmit={(e) => {
        e.preventDefault();
        // "milk, eggs, bananas" adds three things
        for (const part of v.split(/,|\n/)) onAdd(part);
        setV("");
      }}
    >
      <input className="field min-w-0 flex-1" value={v} onChange={(e) => setV(e.target.value)} placeholder={placeholder} aria-label="Add something else" enterKeyHint="done" />
      <button type="submit" className="btn" disabled={!v.trim()}>Add</button>
    </form>
  );
}
