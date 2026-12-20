"use client";

import { useMemo, useState, useTransition } from "react";
import {
  buildGroceryList,
  lineText,
  qtyText,
  toPlainText,
  type GroceryIngredient,
  type GroceryLine,
} from "@/lib/grocery";
import { money } from "@/lib/cost";
import { Icon } from "@/components/Icon";
import { setGroceryCheck, setIngredientPrice } from "@/app/week/[start]/grocery/actions";

type Event = {
  id: string;
  recipe_id: string;
  multiplier: number;
  title: string;
  kind: string;
  day: string | null;
  listed: boolean; // false: no ingredient list, so nothing from it is on this list
};

export function GroceryList({
  start,
  events,
  ingredientsByRecipe,
  initialChecks,
  initialPrices,
}: {
  start: string;
  events: Event[];
  ingredientsByRecipe: Record<string, GroceryIngredient[]>;
  initialChecks: Record<string, boolean>;
  initialPrices: Record<string, number>;
}) {
  const unlisted = events.filter((e) => !e.listed).map((e) => e.title);
  const [selected, setSelected] = useState<Set<string>>(new Set(events.map((e) => e.id)));
  const [checks, setChecks] = useState<Record<string, boolean>>(initialChecks);
  const [prices, setPrices] = useState<Record<string, number>>(initialPrices);
  const [copied, setCopied] = useState(false);
  const [editPrices, setEditPrices] = useState(false);
  // Aisles fold away once everything in them is in the cart; a tap overrides.
  const [openAisles, setOpenAisles] = useState<Record<string, boolean>>({});
  const [, startTransition] = useTransition();

  const built = useMemo(
    () => buildGroceryList(events, ingredientsByRecipe, selected),
    [events, ingredientsByRecipe, selected],
  );

  const toggleEvent = (id: string) => {
    setSelected((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  };

  const toggleCheck = (key: string) => {
    const next = !checks[key];
    setChecks((prev) => ({ ...prev, [key]: next }));
    startTransition(() => setGroceryCheck(start, key, next));
  };

  const lineCost = (l: GroceryLine): number | null =>
    l.qty != null && prices[l.key] != null ? l.qty * prices[l.key] : null;

  // Commit a line's total cost; store the derived per-unit price in the catalog.
  const commitPrice = (l: GroceryLine, raw: string) => {
    if (l.qty == null || l.qty === 0) return;
    const cost = parseFloat(raw);
    if (!Number.isFinite(cost) || cost <= 0) {
      setPrices((p) => {
        const n = { ...p };
        delete n[l.key];
        return n;
      });
      startTransition(() => setIngredientPrice(start, l.key, l.item, l.unit, null));
    } else {
      const unit = cost / l.qty;
      setPrices((p) => ({ ...p, [l.key]: unit }));
      startTransition(() => setIngredientPrice(start, l.key, l.item, l.unit, unit));
    }
  };

  const allLines = [...built.groups.flatMap((g) => g.lines), ...built.staples];
  const total = allLines.reduce((s, l) => s + (lineCost(l) ?? 0), 0);
  const unpriced = allLines.filter((l) => l.qty != null && prices[l.key] == null).length;
  const totalLines = allLines.length;

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(toPlainText(built));
      setCopied(true);
      setTimeout(() => setCopied(false), 1500);
    } catch {
      setCopied(false);
    }
  };

  const inCart = allLines.filter((l) => checks[l.key]).length;

  const forMeals = (l: GroceryLine) =>
    selected.size < 2 || l.from.length === 0 ? "" : l.from.length > 2 ? `${l.from.length} meals` : l.from.join(", ");

  const row = (l: GroceryLine) => {
    const sub = [qtyText(l), forMeals(l)].filter(Boolean).join(" · ");
    return (
      <li key={l.key} className="flex items-center gap-3 py-1">
        <label className="flex min-h-12 min-w-0 flex-1 cursor-pointer items-center gap-3.5">
          <input type="checkbox" checked={!!checks[l.key]} onChange={() => toggleCheck(l.key)} className="h-5 w-5 shrink-0" />
          <span className={`min-w-0 transition-colors ${checks[l.key] ? "text-ink2 line-through" : ""}`}>
            <span className="block leading-snug">{l.name}</span>
            {sub && <span className="line-clamp-1 text-sm text-ink2">{sub}</span>}
          </span>
        </label>
        {editPrices && <PriceCell line={l} current={lineCost(l)} onCommit={commitPrice} />}
      </li>
    );
  };

  return (
    <div className="mt-4">
      <div className="card p-5">
        <div className="flex items-baseline justify-between gap-4">
          <span className="text-sm text-ink2">
            <span className="text-lg font-semibold tabular-nums text-ink">{inCart}</span> of {totalLines} in the cart
          </span>
          <span className="text-sm text-ink2">
            About <span className="text-lg font-semibold tabular-nums text-ink">{money(total)}</span>
          </span>
        </div>
        <div className="mt-2 h-2 overflow-hidden rounded-full bg-rule2">
          <div className="h-full rounded-full bg-go transition-[width] duration-300 ease-out motion-reduce:transition-none" style={{ width: `${totalLines ? Math.round((inCart / totalLines) * 100) : 0}%` }} />
        </div>
        {editPrices && unpriced > 0 && (
          <p className="mt-2.5 text-sm text-ink2">
            {unpriced} {unpriced === 1 ? "item has" : "items have"} no price yet. Type what it cost and it&apos;s remembered.
          </p>
        )}

        <details className="mt-4 border-t border-rule2 pt-3">
          <summary className="flex cursor-pointer list-none items-center justify-between gap-2 text-sm font-medium">
            Shopping for {selected.size} of {events.length} meals
            <Icon name="down" size={18} className="text-ink2" />
          </summary>
          <div className="mt-1.5 grid grid-cols-1 gap-x-6 sm:grid-cols-2">
            {events.map((e) => (
              <label key={e.id} className="flex min-h-11 cursor-pointer items-center gap-3 text-[0.9375rem]">
                <input type="checkbox" checked={selected.has(e.id)} onChange={() => toggleEvent(e.id)} className="h-5 w-5 shrink-0" />
                <span className="leading-snug">
                  {e.day && <span className="text-ink2">{e.day} </span>}
                  {e.title}
                  {e.multiplier > 1 && <span className="text-ink2">, {e.multiplier}× batch</span>}
                </span>
              </label>
            ))}
          </div>
        </details>

        {unlisted.length > 0 && (
          <p className="mt-3 text-sm text-ink2">
            Not on this list, no ingredients saved: <span className="text-ink">{unlisted.join(", ")}</span>.
          </p>
        )}
      </div>

      <div className="mt-3 flex flex-wrap gap-2">
        <button type="button" onClick={copy} className="btn btn-sm">{copied ? "Copied" : "Copy list as text"}</button>
        <button type="button" onClick={() => setEditPrices((v) => !v)} aria-pressed={editPrices} className="btn btn-sm">
          {editPrices ? "Hide prices" : "Edit prices"}
        </button>
      </div>

      {/* Aisles flow into columns on wider screens so more fits without scrolling. */}
      <div className="mt-6 gap-x-10 sm:columns-2 lg:columns-3">
        {built.groups.map((g) => {
          const left = g.lines.filter((l) => !checks[l.key]).length;
          const open = openAisles[g.aisle] ?? left > 0;
          return (
            <section key={g.aisle} className="mb-6 break-inside-avoid-column">
              <h2>
                <button
                  type="button"
                  aria-expanded={open}
                  onClick={() => setOpenAisles((o) => ({ ...o, [g.aisle]: !open }))}
                  className="flex min-h-11 w-full items-center justify-between gap-3 text-left"
                >
                  <span className="section-title">{g.aisle}</span>
                  <span className={`text-sm ${left ? "text-ink2" : "font-medium text-go"}`}>{left ? `${left} left` : "Done"}</span>
                </button>
              </h2>
              {open && <ul className="divide-y divide-rule2">{g.lines.map(row)}</ul>}
            </section>
          );
        })}
      </div>

      {/* Pantry staples, collapsed */}
      {built.staples.length > 0 && (
        <details className="card px-5">
          <summary className="flex min-h-14 cursor-pointer list-none items-center justify-between gap-2 font-medium">
            Pantry staples you probably have ({built.staples.length})
            <Icon name="down" size={18} className="text-ink2" />
          </summary>
          <ul className="divide-y divide-rule2 border-t border-rule2 py-1">{built.staples.map(row)}</ul>
        </details>
      )}
    </div>
  );
}

function PriceCell({
  line,
  current,
  onCommit,
}: {
  line: GroceryLine;
  current: number | null;
  onCommit: (l: GroceryLine, raw: string) => void;
}) {
  const [v, setV] = useState(current != null ? current.toFixed(2) : "");
  // Keep in sync when the derived cost changes (e.g. multiplier/selection change).
  const shown = current != null ? current.toFixed(2) : "";
  const [focused, setFocused] = useState(false);

  if (line.qty == null || line.qty === 0) {
    return <span className="w-[4.5rem] shrink-0" aria-hidden />;
  }

  return (
    <span className="flex w-[4.5rem] shrink-0 items-center justify-end">
      <span className="text-sm text-ink2">$</span>
      <input
        value={focused ? v : shown}
        onFocus={() => {
          setV(current != null ? current.toFixed(2) : "");
          setFocused(true);
        }}
        onChange={(e) => setV(e.target.value.replace(/[^0-9.]/g, ""))}
        onBlur={() => {
          setFocused(false);
          onCommit(line, v);
        }}
        onKeyDown={(e) => e.key === "Enter" && (e.target as HTMLInputElement).blur()}
        inputMode="decimal"
        placeholder="0.00"
        aria-label={`Cost of ${lineText(line)}`}
        className="w-14 rounded-md bg-transparent py-1 text-right text-base tabular-nums placeholder:text-ink2/50 hover:bg-rule2 focus:bg-rule2 sm:text-sm"
      />
    </span>
  );
}
