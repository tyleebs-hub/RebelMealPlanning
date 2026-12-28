"use client";

// The shop screen: the week's grocery list as real products, ready to go in a
// store's cart. See CLAUDE.md > Shopping. Nothing is ever bought here; checkout
// happens at the store.

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { money } from "@/lib/cost";
import { howMany } from "@/lib/shop/packs";
import type { Suggestion } from "@/lib/shop/memory";
import type { Sent } from "@/lib/shop/shop-data";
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
  saved: Record<string, Product>; // Walmart: the product saved for a line
};
export type ShopProps = {
  start: string;
  needs: ShopNeed[];
  meals: number;
  main: StoreId; // "fredmeyer", or "sample" until it's set up
  fredMeyer: { live: boolean; connected: boolean; store: KrogerStore | null };
  note: string | null;
  first: StoreId;
  sides: [Side, Side];
};

export type ExtraItem = { name: string; count: number; product: Product | null };
export type Draft = {
  out: Record<string, boolean>; // true: left out by hand. false: added by hand.
  counts: Record<string, number>;
  picks: Record<string, Product>;
  extras: ExtraItem[];
  how: "PICKUP" | "DELIVERY";
};
const EMPTY: Draft = { out: {}, counts: {}, picks: {}, extras: [], how: "PICKUP" };

export function loadDraft(start: string, store: StoreId): Draft {
  try {
    const raw = localStorage.getItem(`shop:${start}:${store}`);
    return raw ? { ...EMPTY, ...(JSON.parse(raw) as Draft) } : EMPTY;
  } catch {
    return EMPTY;
  }
}
export function saveDraft(start: string, store: StoreId, d: Draft) {
  try {
    localStorage.setItem(`shop:${start}:${store}`, JSON.stringify(d));
  } catch {}
}

const noop = () => () => {};
export const extraKey = (name: string) => `extra:${name.trim().toLowerCase()}`;
export const STORE_NAME: Record<StoreId, string> = { fredmeyer: "Fred Meyer", walmart: "Walmart", sample: "Fred Meyer" };

export function ShopScreen(props: ShopProps) {
  const { main, first, sides, note } = props;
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
        <>
          {seen.includes(main) && (
            <div hidden={store !== main}>
              <StoreSide {...props} side={sides[0]} active={store === main} />
            </div>
          )}
          {seen.includes("walmart") && (
            <div hidden={store !== "walmart"}>
              <WalmartSide start={props.start} needs={props.needs} side={sides[1]} active={store === "walmart"} />
            </div>
          )}
        </>
      )}
    </div>
  );
}

// Which lines are going in the cart: everything a recipe needs, except what's
// usually in the kitchen already, unless the shopper says otherwise.
export function useLines(needs: ShopNeed[], have: string[], draft: Draft) {
  return useMemo(() => {
    const kitchen = new Set(have);
    const quiet = (n: ShopNeed) => n.staple || n.got || kitchen.has(n.key);
    const going = needs.filter((n) => (draft.out[n.key] === undefined ? !quiet(n) : !draft.out[n.key]));
    const rest = needs.filter((n) => !going.includes(n));
    const why = (n: ShopNeed) => (draft.out[n.key] ? "You said you have it" : n.got ? "Checked off your list" : kitchen.has(n.key) ? "You usually have this" : "Pantry staple");
    return { going, rest, why };
  }, [needs, have, draft.out]);
}

function StoreSide({ start, needs, meals, main, fredMeyer, side, active }: ShopProps & { side: Side; active: boolean }) {
  const store = main;
  const sample = store === "sample";
  const [draft, setDraft] = useState<Draft>(() => loadDraft(start, store));
  const [found, setFound] = useState<Record<string, Found>>({});
  const [sent, setSent] = useState<Sent | null>(side.sent);
  const [open, setOpen] = useState<string | null>(null); // line key whose sheet is open
  const [sending, setSending] = useState(false);
  const [showRest, setShowRest] = useState(false);
  const asked = useRef(new Set<string>());
  const [, startTransition] = useTransition();

  const change = (fn: (d: Draft) => Draft) =>
    setDraft((d) => {
      const next = fn(d);
      saveDraft(start, store, next);
      return next;
    });

  const { going, rest, why } = useLines(needs, side.have, draft);
  const canSearch = sample || (fredMeyer.live && !!fredMeyer.store);

  // Find a product for each line going in the cart, a few at a time so the
  // list fills in from the top instead of all waiting on the slowest one.
  useEffect(() => {
    if (!canSearch) return;
    const todo = going.filter((n) => !asked.current.has(n.key));
    if (todo.length === 0) return;
    for (const n of todo) asked.current.add(n.key);
    // Not cancelled when the list changes: each line is asked for once, and its
    // answer is still wanted if the line has since been taken off.
    void (async () => {
      for (let i = 0; i < todo.length; i += 6) {
        const batch = todo.slice(i, i + 6).map((n) => ({ key: n.key, name: n.name }));
        let res: Record<string, Found>;
        try {
          res = await lookUp(store, batch);
        } catch {
          res = Object.fromEntries(batch.map((b) => [b.key, { pick: null, others: [], usual: false }]));
        }
        setFound((f) => ({ ...f, ...res }));
      }
    })();
  }, [going, store, canSearch]);

  const productFor = (n: ShopNeed) => draft.picks[n.key] ?? found[n.key]?.pick ?? null;
  const countFor = (n: ShopNeed, p: Product) => draft.counts[n.key] ?? howMany(n, p).count;

  const lines = going.map((n) => {
    const product = productFor(n);
    const count = product ? countFor(n, product) : 0;
    return { need: n, product, count, loading: canSearch && !found[n.key] && !draft.picks[n.key], usual: !draft.picks[n.key] && !!found[n.key]?.usual };
  });
  const ready = lines.filter((l) => l.product);
  const extrasReady = draft.extras.filter((x) => x.product);
  const total = [...ready.map((l) => (l.product!.price ?? 0) * l.count), ...extrasReady.map((x) => (x.product!.price ?? 0) * x.count)].reduce((a, b) => a + b, 0);
  const unpriced = ready.some((l) => l.product!.price == null);
  const count = ready.length + extrasReady.length;
  const waiting = lines.some((l) => l.loading);
  const missing = lines.filter((l) => !l.product && !l.loading).length + draft.extras.filter((x) => !x.product).length;

  // After a first send, only what's new can be sent again: the store's cart
  // can't be read back, so a second full send would double everything.
  const allKeys = [...ready.map((l) => l.need.key), ...extrasReady.map((x) => extraKey(x.name))];
  const fresh = sent ? allKeys.filter((k) => sent.items[k] === undefined) : allKeys;

  const addExtra = (name: string) => {
    const typed = name.trim().replace(/\s+/g, " ");
    const clean = typed.charAt(0).toUpperCase() + typed.slice(1);
    if (!clean || draft.extras.some((x) => extraKey(x.name) === extraKey(clean))) return;
    change((d) => ({ ...d, extras: [...d.extras, { name: clean, count: 1, product: null }] }));
    if (!canSearch) return;
    startTransition(async () => {
      const res = await lookUp(store, [{ key: extraKey(clean), name: clean }]);
      const f = res[extraKey(clean)];
      setFound((v) => ({ ...v, ...res }));
      if (f?.pick) change((d) => ({ ...d, extras: d.extras.map((x) => (extraKey(x.name) === extraKey(clean) && !x.product ? { ...x, product: f.pick } : x)) }));
    });
  };

  const openNeed = open && !open.startsWith("extra:") ? needs.find((n) => n.key === open) : null;
  const openExtra = open?.startsWith("extra:") ? draft.extras.find((x) => extraKey(x.name) === open) : null;
  const offered = side.suggestions.filter((s) => !draft.extras.some((x) => extraKey(x.name) === `extra:${s.key}`));

  return (
    <>
      {sample ? (
        <div className="mt-3 rounded-2xl border border-dashed border-rule px-4 py-3 text-sm text-ink2">
          <p><span className="font-semibold text-ink">Practice store.</span> Fred Meyer isn&apos;t connected yet, so these products and prices are made up and nothing leaves the app.</p>
          {(side.trips > 0 || sent) && (
            <button type="button" className="link mt-1.5" onClick={() => startTransition(async () => { await resetSample(start); setSent(null); })}>
              Clear what practice has learned
            </button>
          )}
        </div>
      ) : (
        <FredMeyerSetup start={start} connected={fredMeyer.connected} where={fredMeyer.store} />
      )}

      <section className="mt-5" aria-label="Going in your cart">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="section-title">From your meals</h2>
          <span className="text-sm text-ink2">{going.length} {going.length === 1 ? "item" : "items"}, {meals} {meals === 1 ? "meal" : "meals"}</span>
        </div>
        {going.length === 0 ? (
          <p className="mt-2 text-sm text-ink2">Everything this week&apos;s meals need is already in your kitchen.</p>
        ) : (
          <ul className="mt-1 divide-y divide-rule2">
            {lines.map(({ need, product, count: c, loading, usual }) => (
              <li key={need.key} className="flex items-center gap-2 py-2.5">
                <button type="button" onClick={() => setOpen(need.key)} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl py-1 text-left">
                  <Thumb product={product} loading={loading} />
                  <span className="min-w-0 flex-1">
                    <span className="flex flex-wrap items-baseline gap-x-2">
                      <span className="font-semibold leading-snug">{need.name}</span>
                      {need.amount && <span className="text-sm text-ink2">{need.amount}</span>}
                    </span>
                    {loading ? (
                      <span className="skeleton mt-1.5 block h-3.5 w-40" />
                    ) : product ? (
                      <span className="mt-0.5 block text-sm leading-snug text-ink2">
                        <span className="line-clamp-1">{product.name}{product.size ? `, ${product.size}` : ""}</span>
                        <span className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                          {product.price != null && <span className="tabular-nums">{money(product.price)}{product.byWeight ? " a lb" : ""}</span>}
                          {product.was != null && <span className="tag bg-amber-soft text-[var(--amber-text)]">On sale</span>}
                          {usual && <span className="tag tag-go">Your usual</span>}
                          {sent?.items[need.key] !== undefined && <span className="tag tag-go">In your cart</span>}
                        </span>
                      </span>
                    ) : (
                      <span className="mt-0.5 block text-sm text-[var(--amber-text)]">{canSearch ? "No match found. Tap to search." : "Waiting on Fred Meyer setup"}</span>
                    )}
                  </span>
                </button>
                {product && (
                  <Stepper
                    label={need.name}
                    value={c}
                    byWeight={!!product.byWeight}
                    onChange={(v) => (v <= 0 ? change((d) => ({ ...d, out: { ...d.out, [need.key]: true } })) : change((d) => ({ ...d, counts: { ...d.counts, [need.key]: v } })))}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      <section className="mt-6" aria-label="Anything else">
        <h2 className="section-title">Anything else?</h2>
        {draft.extras.length > 0 && (
          <ul className="mt-1 divide-y divide-rule2">
            {draft.extras.map((x) => (
              <li key={x.name} className="flex items-center gap-2 py-2.5">
                <button type="button" onClick={() => setOpen(extraKey(x.name))} className="flex min-w-0 flex-1 items-center gap-3 rounded-xl py-1 text-left">
                  <Thumb product={x.product} loading={canSearch && !x.product && !found[extraKey(x.name)]} />
                  <span className="min-w-0 flex-1">
                    <span className="block font-semibold leading-snug">{x.name}</span>
                    {x.product ? (
                      <span className="mt-0.5 block text-sm leading-snug text-ink2">
                        <span className="line-clamp-1">{x.product.name}{x.product.size ? `, ${x.product.size}` : ""}</span>
                        <span className="flex flex-wrap items-center gap-x-2">
                          {x.product.price != null && <span className="tabular-nums">{money(x.product.price)}{x.product.byWeight ? " a lb" : ""}</span>}
                          {sent?.items[extraKey(x.name)] !== undefined && <span className="tag tag-go">In your cart</span>}
                        </span>
                      </span>
                    ) : canSearch && !found[extraKey(x.name)] ? (
                      <span className="skeleton mt-1.5 block h-3.5 w-40" />
                    ) : (
                      <span className="mt-0.5 block text-sm text-[var(--amber-text)]">{canSearch ? "No match found. Tap to search." : "Waiting on Fred Meyer setup"}</span>
                    )}
                  </span>
                </button>
                <Stepper
                  label={x.name}
                  value={x.count}
                  byWeight={!!x.product?.byWeight}
                  onChange={(v) => change((d) => ({ ...d, extras: v <= 0 ? d.extras.filter((e) => e.name !== x.name) : d.extras.map((e) => (e.name === x.name ? { ...e, count: v } : e)) }))}
                />
              </li>
            ))}
          </ul>
        )}
        {offered.length > 0 && (
          <div className="mt-2.5">
            <p className="text-sm text-ink2">You often get these too</p>
            <div className="mt-1.5 flex flex-wrap gap-2">
              {offered.map((s) => (
                <button key={s.key} type="button" className="chip" title={s.why} onClick={() => addExtra(s.name)}>
                  <Icon name="plus" size={15} />
                  {s.name}
                  {s.due && <span className="text-xs text-ink2">due</span>}
                </button>
              ))}
            </div>
          </div>
        )}
        <AddBox onAdd={addExtra} />
      </section>

      {rest.length > 0 && (
        <section className="card mt-6 px-4">
          <button type="button" aria-expanded={showRest} onClick={() => setShowRest((v) => !v)} className="flex min-h-14 w-full items-center justify-between gap-3 text-left">
            <span>
              <span className="block font-semibold">Left out: probably in your kitchen</span>
              <span className="block text-sm text-ink2">{rest.length} {rest.length === 1 ? "thing" : "things"} your meals use. Add any you&apos;re out of.</span>
            </span>
            <Icon name="down" size={18} className={`shrink-0 text-ink2 transition-transform ${showRest ? "rotate-180" : ""}`} />
          </button>
          {showRest && (
            <ul className="divide-y divide-rule2 border-t border-rule2">
              {rest.map((n) => (
                <li key={n.key} className="flex min-h-14 items-center justify-between gap-3 py-1.5">
                  <span className="min-w-0">
                    <span className="block leading-snug">{n.name}{n.amount && <span className="text-ink2"> · {n.amount}</span>}</span>
                    <span className="block text-sm text-ink2">{why(n)}</span>
                  </span>
                  <button type="button" className="btn btn-sm shrink-0" onClick={() => change((d) => ({ ...d, out: { ...d.out, [n.key]: false } }))}>
                    <Icon name="plus" size={15} />Add
                  </button>
                </li>
              ))}
            </ul>
          )}
        </section>
      )}

      {active && (
        <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-20 px-3 sm:bottom-4">
          <div className="mx-auto flex max-w-2xl items-center gap-3 rounded-2xl border border-rule bg-card p-2.5 pl-4 shadow-[var(--shadow-sheet)]">
            <div className="min-w-0 flex-1">
              <p className="font-semibold tabular-nums leading-tight">{waiting ? "Finding products…" : `About ${money(total)}`}</p>
              <p className="truncate text-sm text-ink2">
                {sent && fresh.length === 0
                  ? `${Object.keys(sent.items).length} sent to your cart`
                  : `${count} ${count === 1 ? "item" : "items"}${missing ? `, ${missing} to sort out` : unpriced ? ", some without a price" : ""}`}
              </p>
            </div>
            {sent && fresh.length === 0 ? (
              sample ? (
                <span className="btn" aria-disabled>Sent (practice)</span>
              ) : (
                <a className="btn btn-primary" href="https://www.fredmeyer.com/cart" target="_blank" rel="noreferrer">Check out at Fred Meyer</a>
              )
            ) : (
              <button type="button" className="btn btn-primary" disabled={count === 0 || waiting || fresh.length === 0} onClick={() => setSending(true)}>
                {sent ? `Add ${fresh.length} more` : "Add to cart"}
              </button>
            )}
          </div>
        </div>
      )}

      {openNeed && (
        <ProductSheet
          store={store}
          title={openNeed.name}
          subtitle={[openNeed.amount, openNeed.from.length ? `for ${openNeed.from.slice(0, 2).join(", ")}${openNeed.from.length > 2 ? ` and ${openNeed.from.length - 2} more` : ""}` : ""].filter(Boolean).join(" · ")}
          current={productFor(openNeed)}
          options={found[openNeed.key]?.others ?? []}
          canSearch={canSearch}
          search={(term) => findProducts(store, term)}
          onPick={(p) => {
            change((d) => {
              const counts = { ...d.counts };
              delete counts[openNeed.key]; // a different package size: work the count out again
              return { ...d, counts, picks: { ...d.picks, [openNeed.key]: p }, out: { ...d.out, [openNeed.key]: false } };
            });
            setOpen(null);
          }}
          leaveOut={{ label: "I already have this", run: () => { change((d) => ({ ...d, out: { ...d.out, [openNeed.key]: true } })); setOpen(null); } }}
          onClose={() => setOpen(null)}
        />
      )}
      {openExtra && (
        <ProductSheet
          store={store}
          title={openExtra.name}
          subtitle="Added by you"
          current={openExtra.product}
          options={found[extraKey(openExtra.name)]?.others ?? []}
          canSearch={canSearch}
          search={(term) => findProducts(store, term)}
          onPick={(p) => { change((d) => ({ ...d, extras: d.extras.map((e) => (e.name === openExtra.name ? { ...e, product: p } : e)) })); setOpen(null); }}
          leaveOut={{ label: "Take it off", run: () => { change((d) => ({ ...d, extras: d.extras.filter((e) => e.name !== openExtra.name) })); setOpen(null); } }}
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
          count={fresh.length}
          again={!!sent}
          total={total}
          missing={missing}
          onClose={() => setSending(false)}
          send={async () => {
            const res = await sendCart({
              store, week: start, how: draft.how,
              bought: ready.map((l) => ({ key: l.need.key, product: l.product!, count: l.count })),
              left: rest.map((n) => n.key),
              extras: draft.extras.map((x) => ({ name: x.name, product: x.product, count: x.count })),
              only: sent ? fresh : undefined,
            });
            if (res.ok) setSent((s) => ({ at: res.sentAt, how: draft.how, items: { ...(s?.items ?? {}), ...Object.fromEntries(fresh.map((k) => [k, 1])) } }));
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
