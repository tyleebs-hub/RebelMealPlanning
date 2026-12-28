"use client";

import { useState, useTransition } from "react";
import { Icon } from "@/components/Icon";
import type { KrogerStore } from "@/lib/shop/kroger";
import { chooseStore, signOutOfFredMeyer, storesNear } from "@/app/shop/[start]/actions";

// Two things Fred Meyer needs once: which store (for its prices and what it
// stocks), and a sign-in (so the cart is yours). Quiet once both are done.
export function FredMeyerSetup({ start, connected, where }: { start: string; connected: boolean; where: KrogerStore | null }) {
  const [zip, setZip] = useState("");
  const [stores, setStores] = useState<KrogerStore[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [changing, setChanging] = useState(false);
  const [busy, startTransition] = useTransition();
  const signin = `/api/kroger/connect?back=${encodeURIComponent(`/shop/${start}`)}`;

  if (!where || changing) {
    return (
      <div className="card mt-3 p-4">
        <p className="font-semibold">Which Fred Meyer do you shop at?</p>
        <p className="mt-0.5 text-sm text-ink2">Prices and what&apos;s on the shelf come from that store.</p>
        <form
          className="mt-3 flex gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            startTransition(async () => {
              const res = await storesNear(zip);
              setStores(res.stores);
              setError(res.error ?? (res.stores.length ? null : "No stores found near that ZIP code"));
            });
          }}
        >
          <input className="field min-w-0 flex-1" inputMode="numeric" maxLength={5} value={zip} onChange={(e) => setZip(e.target.value.replace(/\D/g, ""))} placeholder="ZIP code" aria-label="ZIP code" />
          <button type="submit" className="btn" disabled={busy || zip.length !== 5}>{busy ? "Looking" : "Find stores"}</button>
        </form>
        {error && <p className="mt-2 text-sm text-[var(--amber-text)]">{error}</p>}
        {stores && stores.length > 0 && (
          <ul className="mt-2 divide-y divide-rule2">
            {stores.map((s) => (
              <li key={s.id}>
                <button type="button" className="flex min-h-14 w-full items-center justify-between gap-3 py-2 text-left" disabled={busy} onClick={() => startTransition(async () => { await chooseStore(s, start); setChanging(false); window.location.reload(); })}>
                  <span className="min-w-0">
                    <span className="block font-medium leading-snug">{s.name}</span>
                    <span className="block text-sm text-ink2">{s.address}</span>
                  </span>
                  <Icon name="right" size={18} className="shrink-0 text-ink2" />
                </button>
              </li>
            ))}
          </ul>
        )}
        {changing && <button type="button" className="link mt-2 text-sm" onClick={() => setChanging(false)}>Keep {where?.name}</button>}
      </div>
    );
  }

  return (
    <div className="mt-3 flex flex-wrap items-center justify-between gap-x-4 gap-y-1 text-sm text-ink2">
      <span>
        {where.name}{" "}
        <button type="button" className="link" onClick={() => setChanging(true)}>Change</button>
      </span>
      {connected ? (
        <button type="button" className="link" disabled={busy} onClick={() => startTransition(() => signOutOfFredMeyer(start))}>Sign out of Fred Meyer</button>
      ) : (
        <a className="btn btn-sm" href={signin}>Sign in to Fred Meyer</a>
      )}
    </div>
  );
}
