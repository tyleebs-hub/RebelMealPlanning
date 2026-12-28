// A store's cart can't be read back, so the app keeps its own record of what it
// put there. Everything about "what still needs sending" is worked out from
// that record, the same way on the phone and on the server.

export type SentItem = { id: string; n: number }; // product and how many
export type Sent = { at: string; how?: string; items: Record<string, SentItem> }; // by list line
export type CartLine = { key: string; name: string; id: string; count: number };

// Older records held a bare count.
export function readSent(raw: unknown): Sent | null {
  if (!raw || typeof raw !== "object") return null;
  const s = raw as { at?: string; how?: string; items?: Record<string, unknown> };
  const items: Record<string, SentItem> = {};
  for (const [k, v] of Object.entries(s.items ?? {})) {
    if (typeof v === "number") items[k] = { id: "", n: v };
    else if (v && typeof v === "object") items[k] = { id: String((v as SentItem).id ?? ""), n: Number((v as SentItem).n) || 0 };
  }
  return { at: s.at ?? "", how: s.how, items };
}

export type Pending = {
  send: (CartLine & { add: number })[]; // what to put in the store's cart now
  // Already in the store's cart and no longer wanted (taken off, turned down,
  // or swapped for something else). The app can't take things out.
  extra: { key: string; name: string; n: number }[];
};

const round = (n: number) => Math.round(n * 10) / 10;

export function pending(cart: CartLine[], sent: Sent | null, names: Record<string, string> = {}): Pending {
  const out: Pending = { send: [], extra: [] };
  const was = sent?.items ?? {};
  const inCart = new Set<string>();
  for (const line of cart) {
    if (line.count <= 0) continue;
    inCart.add(line.key);
    const s = was[line.key];
    if (!s) out.send.push({ ...line, add: line.count });
    else if (s.id && s.id !== line.id) {
      // a different product: the new one goes in, the old one is still there
      out.send.push({ ...line, add: line.count });
      out.extra.push({ key: line.key, name: `${line.name} (the one you had before)`, n: s.n });
    } else if (line.count > s.n) out.send.push({ ...line, add: round(line.count - s.n) });
    else if (line.count < s.n) out.extra.push({ key: line.key, name: line.name, n: round(s.n - line.count) });
  }
  for (const [key, s] of Object.entries(was)) if (!inCart.has(key) && s.n > 0) out.extra.push({ key, name: names[key] ?? key.replace(/^extra:/, "").split("|")[0], n: s.n });
  return out;
}

// The record after `send` has gone to the store.
export function afterSending(sent: Sent | null, send: Pending["send"], at: string, how?: string): Sent {
  const items = { ...(sent?.items ?? {}) };
  for (const l of send) {
    const s = items[l.key];
    items[l.key] = s && (!s.id || s.id === l.id) ? { id: l.id, n: round(s.n + l.add) } : { id: l.id, n: l.add };
  }
  return { at, how: how ?? sent?.how, items };
}
