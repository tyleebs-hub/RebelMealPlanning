"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import { Sheet } from "@/components/Sheet";
import { money } from "@/lib/cost";
import type { Product, StoreId } from "@/lib/shop/types";
import type { SendResult } from "@/app/shop/[start]/actions";

const NAME: Record<StoreId, string> = { fredmeyer: "Fred Meyer", walmart: "Walmart", sample: "Fred Meyer" };

export function Thumb({ product, loading }: { product: Product | null; loading?: boolean }) {
  if (loading) return <span className="skeleton h-14 w-14 shrink-0" aria-hidden />;
  return (
    <span className="grid h-14 w-14 shrink-0 place-items-center overflow-hidden rounded-xl border border-rule2 bg-paper text-ink2" aria-hidden>
      {product?.image ? (
        // The store's own product photo; sizes vary, so it's fitted, not cropped.
        // eslint-disable-next-line @next/next/no-img-element
        <img src={product.image} alt="" loading="lazy" className="h-full w-full object-contain" />
      ) : product ? (
        <span className="text-lg font-semibold text-ink2/70">{product.name.trim().charAt(0).toUpperCase()}</span>
      ) : (
        <Icon name="search" size={22} />
      )}
    </span>
  );
}

const show = (v: number) => (Number.isInteger(v) ? String(v) : v.toFixed(1));

// How many to buy. Things sold by the pound step by half pounds.
export function Stepper({ label, value, byWeight, onChange }: { label: string; value: number; byWeight: boolean; onChange: (v: number) => void }) {
  const step = byWeight ? 0.5 : 1;
  return (
    <span className="flex shrink-0 items-center rounded-full border border-rule bg-card">
      <button type="button" className="grid h-11 w-10 place-items-center rounded-l-full text-ink2 hover:text-ink" aria-label={value <= step ? `Take ${label} off` : `Less ${label}`} onClick={() => onChange(Math.round((value - step) * 10) / 10)}>
        <Icon name={value <= step ? "close" : "minus"} size={17} />
      </button>
      <span className="min-w-[2.25rem] text-center text-[0.9375rem] font-semibold tabular-nums" aria-live="polite">
        {show(value)}{byWeight && <span className="text-xs font-medium text-ink2"> lb</span>}
      </span>
      <button type="button" className="grid h-11 w-10 place-items-center rounded-r-full text-ink2 hover:text-ink" aria-label={`More ${label}`} onClick={() => onChange(Math.round((value + step) * 10) / 10)}>
        <Icon name="plus" size={17} />
      </button>
    </span>
  );
}

function Option({ p, chosen, onPick }: { p: Product; chosen?: boolean; onPick: () => void }) {
  return (
    <li>
      <button type="button" onClick={onPick} aria-pressed={!!chosen} className={`flex w-full items-center gap-3 px-5 py-2.5 text-left ${chosen ? "bg-go-soft" : "hover:bg-rule2"}`}>
        <Thumb product={p} />
        <span className="min-w-0 flex-1">
          <span className="line-clamp-2 font-medium leading-snug">{p.name}</span>
          <span className="flex flex-wrap items-center gap-x-2 text-sm text-ink2">
            {[p.brand, p.size].filter(Boolean).join(" · ")}
            {p.was != null && <span className="tag bg-amber-soft text-[var(--amber-text)]">On sale</span>}
          </span>
        </span>
        <span className="shrink-0 text-right">
          {p.price != null && <span className="block font-semibold tabular-nums">{money(p.price)}{p.byWeight && <span className="text-xs font-medium text-ink2"> a lb</span>}</span>}
          {p.was != null && <span className="block text-xs tabular-nums text-ink2 line-through">{money(p.was)}</span>}
          {chosen && <span className="mt-0.5 inline-flex items-center gap-1 text-xs font-semibold text-[var(--teal-text)]"><Icon name="check" size={13} />Chosen</span>}
        </span>
      </button>
    </li>
  );
}

// Swap the product for a line: the other matches, or search the store.
export function ProductSheet({
  store, title, subtitle, current, options, canSearch, search, onPick, leaveOut, onClose,
}: {
  store: StoreId;
  title: string;
  subtitle: string;
  current: Product | null;
  options: Product[];
  canSearch: boolean;
  search: (term: string) => Promise<{ products: Product[]; error?: string }>;
  onPick: (p: Product) => void;
  leaveOut: { label: string; run: () => void };
  onClose: () => void;
}) {
  const [term, setTerm] = useState("");
  const [results, setResults] = useState<Product[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  const run = () => {
    if (term.trim().length < 2) return;
    startTransition(async () => {
      const res = await search(term);
      setResults(res.products);
      setError(res.error ?? null);
    });
  };
  const list = results ?? options;

  return (
    <Sheet title={title} subtitle={subtitle || undefined} onClose={onClose} tall footer={<button type="button" className="btn w-full" onClick={leaveOut.run}>{leaveOut.label}</button>}>
      {canSearch && (
        <form className="flex gap-2 px-5 pt-4" onSubmit={(e) => { e.preventDefault(); run(); }}>
          <input className="field min-w-0 flex-1" value={term} onChange={(e) => { setTerm(e.target.value); if (!e.target.value) setResults(null); }} placeholder={`Search ${NAME[store]}`} aria-label={`Search ${NAME[store]}`} enterKeyHint="search" />
          <button type="submit" className="btn" disabled={busy || term.trim().length < 2}><Icon name="search" size={17} />{busy ? "Looking" : "Search"}</button>
        </form>
      )}
      {error && <p className="px-5 pt-3 text-sm text-[var(--amber-text)]">{error}</p>}
      <ul className="py-3">
        {current && !results && <Option p={current} chosen onPick={onClose} />}
        {list.filter((p) => results || p.id !== current?.id).map((p) => <Option key={p.id} p={p} chosen={!!results && p.id === current?.id} onPick={() => onPick(p)} />)}
      </ul>
      {results && results.length === 0 && !error && <p className="px-5 pb-4 text-sm text-ink2">Nothing found for &ldquo;{term}&rdquo;. Try a plainer word.</p>}
      {!results && !current && options.length === 0 && <p className="px-5 pb-4 text-sm text-ink2">{canSearch ? "No match came up for this one. Search for it above." : "Products show up here once Fred Meyer is set up."}</p>}
    </Sheet>
  );
}

// The last step: say plainly what happens, then send.
export function SendSheet({
  store, canSend, start, how, setHow, count, again, total, missing, rounded, send, onClose,
}: {
  rounded?: boolean;
  store: StoreId;
  canSend: boolean;
  start: string;
  how: "PICKUP" | "DELIVERY";
  setHow: (h: "PICKUP" | "DELIVERY") => void;
  count: number;
  again: boolean;
  total: number;
  missing: string[];
  send: () => Promise<SendResult>;
  onClose: () => void;
}) {
  const [result, setResult] = useState<SendResult | null>(null);
  const [busy, startTransition] = useTransition();
  const sample = store === "sample";
  const signin = `/api/kroger/connect?back=${encodeURIComponent(`/shop/${start}`)}`;

  if (result?.ok) {
    return (
      <Sheet
        title={sample ? "That's how it works" : "In your Fred Meyer cart"}
        onClose={onClose}
        footer={
          sample ? (
            <button type="button" className="btn btn-primary w-full" onClick={onClose}>Done</button>
          ) : (
            <a className="btn btn-primary w-full" href="https://www.fredmeyer.com/cart" target="_blank" rel="noreferrer">Check out at Fred Meyer</a>
          )
        }
      >
        <div className="px-5 py-5">
          <span className="grid h-12 w-12 place-items-center rounded-full bg-go-soft text-[var(--teal-text)]"><Icon name="check" size={26} /></span>
          <p className="mt-3 text-lg font-semibold leading-snug">
            {sample ? `${result.count} ${result.count === 1 ? "item" : "items"} would now be in your Fred Meyer cart.` : `${result.count} ${result.count === 1 ? "item is" : "items are"} in your cart.`}
          </p>
          <p className="mt-1.5 text-ink2">
            {sample
              ? "Nothing was sent, since this is the practice store. Products you chose yourself are remembered as your usuals."
              : "Nothing is ordered yet. Pick your time, look the cart over and pay at Fred Meyer. Products you chose yourself are remembered as your usuals."}
          </p>
        </div>
      </Sheet>
    );
  }

  return (
    <Sheet
      title={again ? "Send the changes" : `Add to your ${NAME[store]} cart`}
      onClose={onClose}
      footer={
        canSend ? (
          <button type="button" className="btn btn-primary w-full" disabled={busy || count === 0} onClick={() => startTransition(async () => setResult(await send()))}>
            {busy ? "Adding…" : `Add ${count} ${count === 1 ? "item" : "items"} to my cart`}
          </button>
        ) : (
          <a className="btn btn-primary w-full" href={signin}>Sign in to Fred Meyer first</a>
        )
      }
    >
      <div className="space-y-4 px-5 py-5">
        <div className="flex items-baseline justify-between gap-3">
          <span className="text-ink2">{count} {count === 1 ? "item" : "items"}</span>
          <span className="text-lg font-semibold tabular-nums">About {money(total)}</span>
        </div>
        {!sample && (
          <div>
            <p className="label">How are you getting it?</p>
            <div className="mt-1.5 flex gap-2">
              <button type="button" className="chip" aria-pressed={how === "PICKUP"} onClick={() => setHow("PICKUP")}>Pickup</button>
              <button type="button" className="chip" aria-pressed={how === "DELIVERY"} onClick={() => setHow("DELIVERY")}>Delivery</button>
            </div>
          </div>
        )}
        <ul className="space-y-2 text-[0.9375rem] text-ink2">
          <li className="flex gap-2.5"><Icon name="check" size={18} className="mt-0.5 shrink-0 text-go" /><span>{sample ? "Practice only: nothing leaves the app." : "This only fills your cart. You check out and pay at Fred Meyer."}</span></li>
          {!sample && <li className="flex gap-2.5"><Icon name="check" size={18} className="mt-0.5 shrink-0 text-go" /><span>They go on top of anything already in your cart. Take things out at Fred Meyer, not here.</span></li>}
          {!again && <li className="flex gap-2.5"><Icon name="check" size={18} className="mt-0.5 shrink-0 text-go" /><span>The total is for whole packages, so it runs higher than the grocery list&apos;s estimate, which counts only what the recipes use.</span></li>}
          {rounded && <li className="flex gap-2.5"><Icon name="check" size={18} className="mt-0.5 shrink-0 text-go" /><span>Things sold by weight go in as whole numbers. Adjust the weight at Fred Meyer if you want less.</span></li>}
          {missing.length > 0 && <li className="flex gap-2.5"><Icon name="search" size={18} className="mt-0.5 shrink-0 text-[var(--amber)]" /><span>Not found, so not added: <span className="font-medium text-ink">{missing.slice(0, 6).join(", ")}{missing.length > 6 ? ` and ${missing.length - 6} more` : ""}</span>.</span></li>}
        </ul>
        {result && !result.ok && <p className="rounded-xl bg-amber-soft px-4 py-3 text-sm text-[var(--amber-text)]" role="alert">{result.message}{result.signin && <> <a className="font-semibold underline" href={signin}>Sign in</a></>}</p>}
      </div>
    </Sheet>
  );
}
