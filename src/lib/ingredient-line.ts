// One ingredient as the cook reads it, at a batch size: "1½ cups flour (188g)".
// Every amount on the line follows the batch, not just the first: "250g (2 cups)
// flour", "150g/ 5oz bacon", "3–4 cups (360–480g) sugar", and lines the import
// never split into amount and name ("250ml buttermilk").

import { fmtQty, parseQty, unitFor } from "@/lib/qty";

type Line = { qty: number | null; unit: string | null; item: string; raw_text?: string | null };

const NUM = String.raw`(?:\d+[\s-]\s*\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d+(?:\.\d+)?\s?[⅛¼⅓⅜½⅝⅔¾⅞]|[⅛¼⅓⅜½⅝⅔¾⅞]|\d+(?:\.\d+)?)`;
const UNIT = String.raw`(?:g|grams?|kg|kilograms?|ml|milliliters?|millilitres?|l|liters?|litres?|oz|ounces?|lbs?|pounds?|cups?|tbsps?|tbs|tablespoons?|tsps?|teaspoons?|quarts?|qts?|pints?|sticks?|cloves?|slices?|pinch(?:es)?|dash(?:es)?)`;
const RANGE = String.raw`(?:(\s*[-–—]\s*|\s+to\s+)(${NUM}))?`;
// "2 cups", "250ml", "3–4 Tablespoons", "1/2 to 1 tsp"
const MEASURE = new RegExp(String.raw`(?<![\w/.,-])(${NUM})${RANGE}(\s*)(${UNIT})(?![\w-])`, "gi");
// What follows a size rather than an amount: "(15 ounce) can", "16 oz bag", "6 oz each"
const SIZE_AFTER = /^\.?\s*\)?\s*(?:cans?|jars?|packages?|pkgs?|bags?|bottles?|box(?:es)?|blocks?|containers?|bars?|packets?|envelopes?|tins?|cartons?|tubs?|loaf|loaves|each|apiece|per|slow cookers?|cookers?|pots?|pans?|skillets?|dish(?:es)?)\b/i;
// A line that opens with a size: "14-ounce can black beans", "16 oz bag frozen berries"
const LEAD_SIZE = new RegExp(String.raw`^[-•*–\s]*${NUM}(?:-\s?${UNIT}\b|\s*${UNIT}\.?\s*\)?\s*(?:cans?|jars?|packages?|pkgs?|bags?|bottles?|box(?:es)?|blocks?|containers?|bars?|packets?|tins?|cartons?|tubs?)\b)`, "i");
// A count with no unit at the start of a line: "22–24 Andes mints", "5–6 slices bacon"
const WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, six: 6 };
const LEAD_COUNT = new RegExp(
  String.raw`^((?:[A-Za-z][A-Za-z ,&'-]{0,40}:\s*|about\s+|(?:the\s+)?(?:juice|zest|seeds?|peel)\s+(?:and\s+\w+\s+)?(?:of|from)\s+)?)(?:(one|two|three|four|six)\b|(${NUM})${RANGE}(?![\w/.-]|\s*${UNIT}(?![\w-])))(?=\s+[A-Za-z(\d])`,
  "i",
);
const METRIC_PAREN = /\(\s*[^)]*?\b[\d.]+\s*(?:g|grams?|kg|kilograms?|ml|milliliters?|millilitres?|l|liters?|litres?)\b[^)]*?\)/i;

// "(about 2 lemons)", "(approx. 3–4 large egg whites)": a count that follows the batch too
const ABOUT = new RegExp(String.raw`(\((?:about|approx\.?|appx\.?|roughly|around|~)\s*)(${NUM})${RANGE}(?=\s+[a-z])(?!\s+(?:${UNIT})\b)`, "gi");

// A scaled number, written the way the original was: fractions stay fractions,
// "250" stays a plain number.
const num = (src: string) => parseQty(src.replace(/\s+(?=[⅛¼⅓⅜½⅝⅔¾⅞])/, "").replace(/^(\d+)-\s*(?=\d+\s*\/)/, "$1 "));
// "cup" or "cups", keeping the capital the line was written with
const LONG = /^(cup|tablespoon|teaspoon|ounce|pound|gram|kilogram|quart|pint|stick|clove|slice|liter|litre|milliliter|millilitre)s?$/i;
const plural = (unit: string, n: number) => {
  const m = unit.match(LONG);
  return m ? m[1] + (n > 1 ? "s" : "") : unit;
};
function scaleNum(src: string, mult: number): string | null {
  const v = num(src);
  if (v == null) return null;
  const n = v * mult;
  if (/[\/⅛¼⅓⅜½⅝⅔¾⅞]/.test(src)) return fmtQty(n);
  return String(Math.round(n * 100) / 100);
}

// Scale every amount in a piece of text. `from` skips anything before that index.
function scaleMeasures(text: string, mult: number, from = 0): string {
  if (mult === 1) return text;
  return scaleUnits(text, mult, from).replace(ABOUT, (all, pre: string, lo: string, sep: string | undefined, hi: string | undefined, at: number) => {
    const a = scaleNum(lo, mult);
    const b = hi ? scaleNum(hi, mult) : null;
    return at < from || a == null || (hi && b == null) ? all : pre + a + (hi ? sep! + b! : "");
  });
}
function scaleUnits(text: string, mult: number, from: number): string {
  return text.replace(MEASURE, (all, lo: string, sep: string | undefined, hi: string | undefined, gap: string, unit: string, at: number) => {
    if (at < from) return all;
    if (SIZE_AFTER.test(text.slice(at + all.length))) return all;
    const a = scaleNum(lo, mult);
    const b = hi ? scaleNum(hi, mult) : null;
    if (a == null || (hi && b == null)) return all;
    // "one 4 ounce bar": the weight of each, not how much
    if (/\b(?:one|two|three|four|six|a|an)\s+$/i.test(text.slice(0, at))) return all;
    return a + (hi ? sep! + b! : "") + gap + plural(unit, num(hi ?? lo)! * mult);
  });
}

// A line the import left whole ("250ml buttermilk", "2–3 cloves garlic"), split
// so the steps can show its amount too. Null when it doesn't open with one.
const LEAD_AMOUNT = new RegExp(String.raw`^[-•*–\s]*(${NUM})(?!\s*[-–—/]\s*\d|\s+to\s+\d|\.\s)\s*(${UNIT})?\.?(?![\w-])\s*(?:\([^)]*\)\s*|\/\s*${NUM}\s*${UNIT}\s+)?(?:of\s+)?([A-Za-z].*|\d+%.*)$`, "i");
export function leadAmount<T extends Line>(ing: T): T {
  if (ing.qty != null) return ing;
  const text = ((ing.raw_text && ing.raw_text.trim()) || ing.item || "").trim();
  if (LEAD_SIZE.test(text) || /:$/.test(text)) return ing;
  const m = text.match(LEAD_AMOUNT);
  const qty = m && num(m[1]);
  if (!m || !qty) return ing;
  return { ...ing, qty, unit: m[2] ?? "", item: m[3] };
}

export function ingredientLine(ing: Line, mult: number): string {
  if (ing.qty == null) {
    // Never split into amount and name: scale the amounts where they stand.
    const whole = (ing.raw_text && ing.raw_text.trim()) || ing.item;
    if (mult === 1 || !whole) return whole;
    const bullet = whole.match(/^[-•*–\s]*/)![0];
    const text = whole.slice(bullet.length);
    if (LEAD_SIZE.test(text)) return `${mult} × ${text}`;
    // a count up front with no unit: "22–24 mints", "optional: 1 drop", "two 4-ounce bars", "zest of 1 lime"
    const lead = text.match(LEAD_COUNT);
    if (lead) {
      const [all, label, word, lo, sep, hi] = lead;
      const n = word ? String(WORDS[word.toLowerCase()] * mult) : scaleNum(lo, mult);
      const m = hi ? scaleNum(hi, mult) : null;
      if (n != null && (!hi || m != null)) {
        const rest = text.slice(all.length);
        // after "two", a measure is the size of each ("two 4-ounce bars"): leave it alone
        const size = word ? (rest.match(/^\s+\(?[\d.–-]+\s?-?\s?(?:oz|ounces?|lbs?|pounds?|g)\b/i)?.[0].length ?? 0) : 0;
        return bullet + label + n + (hi ? sep! + m : "") + (word ? " ×" : "") + scaleMeasures(rest, mult, size);
      }
    }
    return bullet + scaleMeasures(text, mult);
  }
  // A measure in brackets right after a bare count is a size: "2 (6 oz) fillets".
  const raw = ing.item ?? "";
  const skip = !(ing.unit ?? "").trim() && /^\s*\(/.test(raw) ? raw.indexOf(")") + 1 : 0;
  // "8 to 10 sprigs" is stored as 8 + "to 10 sprigs": the top of the range scales too
  const top = raw.match(new RegExp(String.raw`^(\s*(?:to|-|–|—)\s*)(${NUM})(?=\s)`, "i"));
  const upper = top && mult !== 1 ? scaleNum(top[2], mult) : null;
  const body = upper ? top![1] + upper + scaleMeasures(raw.slice(top![0].length), mult) : scaleMeasures(raw, mult, skip);
  const item = body.replace(/\s{2,}/g, " ").trim();
  const q = ing.qty * mult;
  const primary = [fmtQty(q), unitFor(ing.unit ?? "", q), item].filter(Boolean).join(" ").trim();
  // The grams the original line gave, when the name was stored without them.
  const extra = !METRIC_PAREN.test(raw) ? ing.raw_text?.match(METRIC_PAREN)?.[0] : null;
  return extra && !SIZE_AFTER.test(ing.raw_text!.slice(ing.raw_text!.indexOf(extra) + extra.length - 1)) ? `${primary} ${scaleMeasures(extra, mult)}` : primary;
}

// Paprika imports mark sub-headings as _Alfredo Sauce_; show them as headings.
export const ingredientHeading = (ing: Line) => (ing.raw_text ?? ing.item).trim().match(/^_(.+)_:?$/)?.[1];
