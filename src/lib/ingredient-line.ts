// One ingredient as the cook reads it, at a batch size: "1½ cups flour (188g)".

import { fmtQty, parseQty, unitFor } from "@/lib/qty";

type Line = { qty: number | null; unit: string | null; item: string; raw_text?: string | null };

// A metric alt-measure written in parentheses, e.g. "(313g)" or "(360 ml)".
const METRIC_NUM =
  /\(\s*([\d.]+(?:\s+\d+\/\d+)?|\d+\s*\/\s*\d+)\s*(g|grams?|kg|kilograms?|ml|milliliters?|millilitres?|l|liters?|litres?)\b/i;
const METRIC_PAREN =
  /\(\s*[^)]*?\b[\d.]+\s*(?:g|grams?|kg|kilograms?|ml|milliliters?|millilitres?|l|liters?|litres?)\b[^)]*?\)/gi;

// Scale a metric alt-measure (grams/ml) from the original line so it tracks the
// primary amount, e.g. at x2 "(313g)" -> " (626g)".
function scaledMetric(ing: Line, mult: number): string {
  const src = ing.raw_text && METRIC_NUM.test(ing.raw_text) ? ing.raw_text : ing.item;
  const m = src?.match(METRIC_NUM);
  if (!m) return "";
  const base = parseQty(m[1]);
  if (base == null) return "";
  const v = base * mult;
  const shown = Number.isInteger(v) ? String(v) : String(Math.round(v * 10) / 10);
  return ` (${shown}${m[2]})`;
}

export function ingredientLine(ing: Line, mult: number): string {
  // No parsed quantity: show the original line unchanged.
  if (ing.qty == null) return (ing.raw_text && ing.raw_text.trim()) || ing.item;
  // Strip any metric alt-measure from the item text; it's re-added, scaled, below.
  const item = (ing.item ?? "").replace(METRIC_PAREN, " ").replace(/\s{2,}/g, " ").trim();
  const q = ing.qty * mult;
  const primary = [fmtQty(q), unitFor(ing.unit ?? "", q), item].filter(Boolean).join(" ").trim();
  return primary + scaledMetric(ing, mult);
}

// Paprika imports mark sub-headings as _Alfredo Sauce_; show them as headings.
export const ingredientHeading = (ing: Line) => (ing.raw_text ?? ing.item).trim().match(/^_(.+)_:?$/)?.[1];
