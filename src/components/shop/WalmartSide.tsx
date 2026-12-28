"use client";

// Walmart doesn't let an app search its shelves or fill a cart, so this side
// works with links. Each thing has a "Find" link; once its product page has
// been saved, it goes into the cart with everything else in one tap.

import { useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { Sheet } from "@/components/Sheet";
import { searchTerm } from "@/lib/shop/match";
import { walmartCartUrl, walmartSearchUrl } from "@/lib/shop/walmart";
import type { Product } from "@/lib/shop/types";
import { forgetWalmartLink, saveWalmartLink, sendCart } from "@/app/shop/[start]/actions";
import { AddBox, extraKey, loadDraft, saveDraft, useLines, type Draft, type ShopNeed, type Side } from "@/components/shop/ShopScreen";
import { Stepper } from "@/components/shop/ShopSheets";

export function WalmartSide({ start, needs, side, active }: { start: string; needs: ShopNeed[]; side: Side; active: boolean }) {
  const [draft, setDraft] = useState<Draft>(() => loadDraft(start, "walmart"));
  const [saved, setSaved] = useState<Record<string, Product>>(side.saved);
  const [open, setOpen] = useState<string | null>(null);
  const [showRest, setShowRest] = useState(false);
  const [sentNow, setSentNow] = useState(false);
  const [, startTransition] = useTransition();
  const change = (fn: (d: Draft) => Draft) =>
    setDraft((d) => {
      const next = fn(d);
      saveDraft(start, "walmart", next);
      return next;
    });

  const { going, rest, why } = useLines(needs, side.have, draft);
  const rows = [
    ...going.map((n) => ({ key: n.key, name: n.name, amount: n.amount, extra: false })),
    ...draft.extras.map((x) => ({ key: extraKey(x.name), name: x.name, amount: "", extra: true })),
  ];
  const countOf = (key: string) => Math.max(1, Math.round(draft.counts[key] ?? 1));
  const ready = rows.filter((r) => saved[r.key]);
  const toFind = rows.length - ready.length;
  const cart = walmartCartUrl(ready.map((r) => ({ id: saved[r.key].id, count: countOf(r.key) })));
  const offered = side.suggestions.filter((s) => !draft.extras.some((x) => extraKey(x.name) === `extra:${s.key}`));
  const openRow = rows.find((r) => r.key === open) ?? null;

  const addExtra = (name: string) => {
    const typed = name.trim().replace(/\s+/g, " ");
    const clean = typed.charAt(0).toUpperCase() + typed.slice(1);
    if (!clean || draft.extras.some((x) => extraKey(x.name) === extraKey(clean))) return;
    change((d) => ({ ...d, extras: [...d.extras, { name: clean, count: 1, product: null }] }));
  };
  const remove = (r: { key: string; name: string; extra: boolean }) =>
    change((d) => (r.extra ? { ...d, extras: d.extras.filter((e) => e.name !== r.name) } : { ...d, out: { ...d.out, [r.key]: true } }));

  // Tapping the cart link opens Walmart; the trip is remembered on the way out.
  const record = () => {
    setSentNow(true);
    startTransition(async () => {
      await sendCart({
        store: "walmart", week: start, how: "PICKUP",
        bought: going.filter((n) => saved[n.key]).map((n) => ({ key: n.key, product: saved[n.key], count: countOf(n.key) })),
        left: rest.map((n) => n.key),
        extras: draft.extras.map((x) => ({ name: x.name, product: saved[extraKey(x.name)] ?? null, count: countOf(extraKey(x.name)) })),
      });
    });
  };

  return (
    <>
      <p className="mt-3 rounded-2xl border border-dashed border-rule px-4 py-3 text-sm text-ink2">
        <span className="font-semibold text-ink">Walmart works with links.</span> It doesn&apos;t let apps search its shelves or fill a cart. Find something once and save its link here, and from then on it goes in your cart with one tap.
      </p>

      <section className="mt-5" aria-label="Your Walmart list">
        <div className="flex items-baseline justify-between gap-3">
          <h2 className="section-title">Your list</h2>
          <span className="text-sm text-ink2">{ready.length} of {rows.length} saved</span>
        </div>
        <ul className="mt-1 divide-y divide-rule2">
          {rows.map((r) => {
            const p = saved[r.key];
            return (
              <li key={r.key} className="flex items-center gap-2 py-2.5">
                <button type="button" onClick={() => setOpen(r.key)} className="min-w-0 flex-1 rounded-xl py-1 text-left">
                  <span className="flex flex-wrap items-baseline gap-x-2">
                    <span className="font-semibold leading-snug">{r.name}</span>
                    {r.amount && <span className="text-sm text-ink2">{r.amount}</span>}
                  </span>
                  {p ? (
                    <span className="mt-0.5 flex items-center gap-2 text-sm text-ink2"><span className="tag tag-go shrink-0">Your usual</span><span className="line-clamp-1">{p.name}</span></span>
                  ) : (
                    <span className="mt-0.5 block text-sm text-ink2">Not saved yet</span>
                  )}
                </button>
                {p ? (
                  <Stepper label={r.name} value={countOf(r.key)} byWeight={false} onChange={(v) => (v <= 0 ? remove(r) : change((d) => ({ ...d, counts: { ...d.counts, [r.key]: v } })))} />
                ) : (
                  <a className="btn btn-sm shrink-0" href={walmartSearchUrl(searchTerm(r.name))} target="_blank" rel="noreferrer"><Icon name="search" size={15} />Find</a>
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
              <button key={s.key} type="button" className="chip" title={s.why} onClick={() => addExtra(s.name)}><Icon name="plus" size={15} />{s.name}</button>
            ))}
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
                  <button type="button" className="btn btn-sm shrink-0" onClick={() => change((d) => ({ ...d, out: { ...d.out, [n.key]: false } }))}><Icon name="plus" size={15} />Add</button>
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
              <p className="font-semibold leading-tight">{ready.length} ready for your cart</p>
              <p className="truncate text-sm text-ink2">{sentNow ? "Opened in Walmart. Check out there." : toFind ? `${toFind} to find at Walmart first` : "Everything on the list is saved"}</p>
            </div>
            {cart ? (
              <a className="btn btn-primary" href={cart} target="_blank" rel="noreferrer" onClick={record}>Add to Walmart cart</a>
            ) : (
              <span className="btn" aria-disabled>Nothing saved yet</span>
            )}
          </div>
        </div>
      )}

      {openRow && (
        <WalmartSheet
          row={openRow}
          product={saved[openRow.key] ?? null}
          onSaved={(p) => { setSaved((s) => ({ ...s, [openRow.key]: p })); setOpen(null); }}
          onForget={() => { setSaved((s) => { const n = { ...s }; delete n[openRow.key]; return n; }); startTransition(() => forgetWalmartLink(openRow.key)); }}
          onLeaveOut={() => { remove(openRow); setOpen(null); }}
          onClose={() => setOpen(null)}
        />
      )}
    </>
  );
}

function WalmartSheet({
  row, product, onSaved, onForget, onLeaveOut, onClose,
}: {
  row: { key: string; name: string; amount: string; extra: boolean };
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
    <Sheet title={row.name} subtitle={row.amount || undefined} onClose={onClose} footer={<button type="button" className="btn w-full" onClick={onLeaveOut}>{row.extra ? "Take it off" : "I already have this"}</button>}>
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
          <p className="label">{product ? "Switch to something else" : "Save it for one-tap adding"}</p>
          <ol className="mt-2 space-y-2 text-[0.9375rem] text-ink2">
            <li className="flex gap-2.5"><span className="font-semibold text-ink">1.</span><span><a className="link" href={walmartSearchUrl(searchTerm(row.name))} target="_blank" rel="noreferrer">Find {row.name.toLowerCase()} at Walmart</a> and open the one you buy.</span></li>
            <li className="flex gap-2.5"><span className="font-semibold text-ink">2.</span><span>Tap Share, then Copy, and paste it here.</span></li>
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
