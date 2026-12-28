"use client";

// Walmart doesn't let an app search its shelves or fill a cart, so this side
// works with links. Each thing has a "Find" link; once its product page has
// been saved, it goes into the cart with everything else in one tap.

import { useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { Sheet } from "@/components/Sheet";
import { searchTerm } from "@/lib/shop/match";
import { memKey } from "@/lib/shop/memory";
import { howMany } from "@/lib/shop/packs";
import { pending, type Sent } from "@/lib/shop/sent";
import { walmartCartUrl, walmartSearchUrl } from "@/lib/shop/walmart";
import type { Product } from "@/lib/shop/types";
import { forgetWalmartLink, saveWalmartLink, sendCart } from "@/app/shop/[start]/actions";
import { AddBox, LeftOut, UndoBar, Unlisted, extraKey, loadDraft, saveDraft, useAddExtra, useLines, useUndo, type Draft, type SharedApi, type ShopNeed, type Side } from "@/components/shop/ShopScreen";
import { Stepper } from "@/components/shop/ShopSheets";

type Row = { key: string; name: string; amount: string; need: ShopNeed | null };

export function WalmartSide({ start, needs, unlisted, side, active, shared, setShared }: SharedApi & { start: string; needs: ShopNeed[]; unlisted: string[]; side: Side; active: boolean }) {
  const [draft, setDraft] = useState<Draft>(() => loadDraft(start, "walmart"));
  const [saved, setSaved] = useState<Record<string, Product>>(side.saved); // by what the thing is
  const [sent, setSent] = useState<Sent | null>(side.sent);
  const [open, setOpen] = useState<string | null>(null);
  const [, startTransition] = useTransition();
  const { undo, offer } = useUndo();
  const change = (fn: (d: Draft) => Draft) =>
    setDraft((d) => {
      const next = fn(d);
      saveDraft(start, "walmart", next);
      return next;
    });

  const { going, rest, why, said } = useLines(needs, side.have, shared.out);
  const { add, notice } = useAddExtra({ shared, setShared }, going);
  const rows: Row[] = [
    ...going.map((n) => ({ key: n.key, name: n.name, amount: n.amount, need: n })),
    ...shared.extras.map((name) => ({ key: extraKey(name), name, amount: "", need: null })),
  ];
  const productOf = (r: Row): Product | null => saved[memKey(r.key)] ?? null;
  // Walmart tells the app nothing about package sizes, so only "3 cans" is counted; the rest start at 1.
  const countOf = (r: Row) => Math.max(1, Math.round(draft.counts[r.key] ?? (r.need ? howMany(r.need, { id: "", name: r.name }).count : 1)));
  const cart = rows.filter(productOf).map((r) => ({ key: r.key, name: r.name, id: productOf(r)!.id, count: countOf(r), product: productOf(r)! }));
  const todo = pending(cart, sent, Object.fromEntries(needs.map((n) => [n.key, n.name])));
  const toFind = rows.length - cart.length;
  const link = walmartCartUrl(todo.send.map((l) => ({ id: l.id, count: l.add })));
  const offered = side.suggestions.filter((s) => !shared.extras.some((x) => x.toLowerCase() === s.key));
  const openRow = rows.find((r) => r.key === open) ?? null;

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

  // Tapping the cart link opens Walmart; what went with it is written down on the way out.
  const record = () =>
    startTransition(async () => {
      const res = await sendCart({ store: "walmart", week: start, how: "PICKUP", cart: cart.map((c) => ({ ...c, chosen: true })), left: said });
      if (res.ok) setSent(res.sent);
    });

  return (
    <>
      <p className="mt-3 rounded-2xl border border-dashed border-rule px-4 py-3 text-sm text-ink2">
        <span className="font-semibold text-ink">Walmart takes one setup per item.</span> Walmart doesn&apos;t let apps look things up, so the first time, tap an item and show the app which one you buy. After that it goes in your cart with everything else, every week.
      </p>
      <Unlisted names={unlisted} />

      <section className="mt-5" aria-label="Your Walmart list">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="section-title">Your list</h2>
          <span className="text-sm text-ink2">{cart.length} of {rows.length} set up</span>
        </div>
        <ul className="mt-1 divide-y divide-rule2">
          {rows.map((r) => {
            const p = productOf(r);
            const was = sent?.items[r.key];
            return (
              <li key={r.key} className="flex items-center gap-2 py-2.5">
                <button type="button" onClick={() => setOpen(r.key)} className="min-w-0 flex-1 rounded-xl py-1 text-left">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-semibold leading-snug">{r.name}</span>
                    {r.amount && <span className="text-sm text-ink2">{r.amount}</span>}
                  </span>
                  {p ? (
                    <span className="mt-0.5 flex items-center gap-2 text-sm text-ink2">
                      {was && was.n >= countOf(r) ? <span className="tag tag-go shrink-0">In your cart</span> : <span className="tag tag-go shrink-0">Your usual</span>}
                      <span className="line-clamp-1">{p.name}</span>
                    </span>
                  ) : (
                    <span className="mt-0.5 block text-sm text-ink2">Not set up yet</span>
                  )}
                </button>
                {p ? (
                  <Stepper label={r.name} value={countOf(r)} byWeight={false} onChange={(v) => (v <= 0 ? takeOff(r) : change((d) => ({ ...d, counts: { ...d.counts, [r.key]: v } })))} />
                ) : (
                  <button type="button" className="btn btn-sm shrink-0" onClick={() => setOpen(r.key)}>Set up</button>
                )}
              </li>
            );
          })}
        </ul>
        {rows.length === 0 && <p className="mt-2 text-sm text-ink2">Everything this week&apos;s meals need is already in your kitchen.</p>}
      </section>

      <section className="mt-6" aria-label="Anything else">
        <h2 className="section-title">Anything else?</h2>
        {offered.length > 0 && (
          <div className="mt-2 flex flex-wrap gap-2">
            {offered.map((s) => (
              <button key={s.key} type="button" className="chip" title={s.why} onClick={() => add(s.name)}><Icon name="plus" size={15} />{s.name}</button>
            ))}
          </div>
        )}
        <AddBox onAdd={add} />
        {notice && <p className="mt-2 text-sm text-ink2" role="status">{notice}</p>}
      </section>

      {todo.extra.length > 0 && (
        <p className="mt-6 rounded-xl bg-amber-soft px-4 py-3 text-sm text-[var(--amber-text)]" role="status">
          <span className="font-semibold">Still in your Walmart cart:</span> {todo.extra.map((e) => `${e.name} (${e.n})`).join(", ")}. This app can only add, so take {todo.extra.length === 1 && todo.extra[0].n === 1 ? "it" : "them"} out at Walmart.
        </p>
      )}

      <LeftOut rest={rest} why={why} onAdd={(n) => setShared((s) => ({ ...s, out: { ...s.out, [n.key]: false } }))} />

      {active && (
        <div className="fixed inset-x-0 bottom-[calc(4.25rem+env(safe-area-inset-bottom))] z-20 px-3 sm:bottom-4">
          <UndoBar undo={undo} onDone={() => offer(null)} />
          <div className="mx-auto flex max-w-2xl items-center gap-3 rounded-2xl border border-rule bg-card p-2.5 pl-4 shadow-[var(--shadow-sheet)]">
            <div className="min-w-0 flex-1">
              <p className="font-semibold leading-tight">{sent && !link ? `${cart.length} in your Walmart cart` : `${todo.send.length} ready for your cart`}</p>
              <p className="truncate text-sm text-ink2">{toFind ? `${toFind} still to set up` : "Everything on the list is set up"}</p>
            </div>
            {link ? (
              <a className="btn btn-primary" href={link} target="_blank" rel="noreferrer" onClick={record}>{sent ? "Add the new ones" : "Add to Walmart cart"}</a>
            ) : sent ? (
              <a className="btn btn-primary" href="https://www.walmart.com/cart" target="_blank" rel="noreferrer">Check out at Walmart</a>
            ) : (
              <span className="btn" aria-disabled>Nothing set up yet</span>
            )}
          </div>
        </div>
      )}

      {openRow && (
        <WalmartSheet
          row={openRow}
          product={productOf(openRow)}
          onSaved={(p) => { setSaved((s) => ({ ...s, [memKey(openRow.key)]: p })); setOpen(null); }}
          onForget={() => { setSaved((s) => { const n = { ...s }; delete n[memKey(openRow.key)]; return n; }); startTransition(() => forgetWalmartLink(openRow.key)); }}
          onLeaveOut={() => { takeOff(openRow); setOpen(null); }}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

function WalmartSheet({
  row, product, onSaved, onForget, onLeaveOut, onClose,
}: {
  row: Row;
  product: Product | null;
  onSaved: (p: Product) => void;
  onForget: () => void;
  onLeaveOut: () => void;
  onClose: () => void;
}) {
  const [link, setLink] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();
  return (
    <Sheet title={row.name} subtitle={row.amount || undefined} onClose={onClose} footer={<button type="button" className="btn w-full" onClick={onLeaveOut}>{row.need ? "I already have this" : "Take it off"}</button>}>
      <div className="space-y-5 px-5 py-5">
        {product && (
          <div>
            <p className="label">Your usual</p>
            <p className="mt-1 font-medium leading-snug">{product.name}</p>
            <div className="mt-2 flex flex-wrap gap-2">
              <a className="btn btn-sm" href={product.url ?? "#"} target="_blank" rel="noreferrer">See it at Walmart</a>
              <button type="button" className="btn btn-sm btn-quiet" onClick={onForget}>Forget it</button>
            </div>
          </div>
        )}
        <div>
          <p className="label">{product ? "Switch to something else" : "Show the app which one you buy"}</p>
          <ol className="mt-2 space-y-2 text-[0.9375rem] text-ink2">
            <li className="flex gap-2.5"><span className="font-semibold text-ink">1.</span><span><a className="link" href={walmartSearchUrl(searchTerm(row.name))} target="_blank" rel="noreferrer">Find {row.name.toLowerCase()} at Walmart</a> and open the one you buy.</span></li>
            <li className="flex gap-2.5"><span className="font-semibold text-ink">2.</span><span>Tap Share, then Copy. Come back here and paste it below.</span></li>
          </ol>
          <form
            className="mt-3 flex gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              startTransition(async () => {
                const res = await saveWalmartLink(row.key, link);
                if (res.product) onSaved(res.product);
                else setError("That doesn't look like a Walmart product link. It should have /ip/ in it.");
              });
            }}
          >
            <input className="field min-w-0 flex-1" value={link} onChange={(e) => { setLink(e.target.value); setError(null); }} placeholder="Paste the Walmart link" aria-label="Walmart product link" inputMode="url" autoCapitalize="none" autoCorrect="off" />
            <button type="submit" className="btn" disabled={busy || !link.trim()}>Save</button>
          </form>
          {error && <p className="mt-2 text-sm text-[var(--amber-text)]">{error}</p>}
        </div>
      </div>
    </Sheet>
  );
}
