// Amounts the way a cook reads them: "1½", "¾", "2".

const FRACTIONS: [number, string][] = [
  [0.125, "⅛"], [0.25, "¼"], [0.333, "⅓"], [0.375, "⅜"], [0.5, "½"],
  [0.625, "⅝"], [0.667, "⅔"], [0.75, "¾"], [0.875, "⅞"],
];
const GLYPH: Record<string, number> = Object.fromEntries(FRACTIONS.map(([v, s]) => [s, v === 0.333 ? 1 / 3 : v === 0.667 ? 2 / 3 : v]));

// Cooking-friendly number: whole + common fraction, else a trimmed decimal.
export function fmtQty(n: number): string {
  if (!Number.isFinite(n)) return "";
  const whole = Math.floor(n + 1e-6);
  const frac = n - whole;
  for (const [v, s] of FRACTIONS) {
    if (Math.abs(frac - v) < 0.04) return whole > 0 ? `${whole}${s}` : s;
  }
  if (frac < 0.04) return String(whole);
  if (frac > 0.96) return String(whole + 1);
  return String(Math.round(n * 100) / 100);
}

// "1 1/2", "1/2", "1½", "½", "0.75", "2" -> number.
export function parseQty(s: string): number | null {
  const t = s.trim();
  let m = t.match(/^(\d+)\s+(\d+)\s*\/\s*(\d+)$/);
  if (m) return +m[3] ? +m[1] + +m[2] / +m[3] : null;
  m = t.match(/^(\d+)\s*\/\s*(\d+)$/);
  if (m) return +m[2] ? +m[1] / +m[2] : null;
  m = t.match(/^(\d+(?:\.\d+)?)?\s*([⅛¼⅓⅜½⅝⅔¾⅞])$/);
  if (m) return (m[1] ? +m[1] : 0) + GLYPH[m[2]];
  if (!/^\d+(?:\.\d+)?$/.test(t)) return null;
  return parseFloat(t);
}

const PLURAL: Record<string, string> = {
  cup: "cups", tablespoon: "tablespoons", teaspoon: "teaspoons", pound: "pounds", ounce: "ounces", can: "cans",
  clove: "cloves", head: "heads", stick: "sticks", slice: "slices", bunch: "bunches", pinch: "pinches",
  package: "packages", quart: "quarts", pint: "pints", gram: "grams", stalk: "stalks", sprig: "sprigs", jar: "jars",
  bag: "bags", box: "boxes", ear: "ears", piece: "pieces", strip: "strips", sheet: "sheets", loaf: "loaves",
  dash: "dashes", handful: "handfuls", packet: "packets", bottle: "bottles", container: "containers",
};
const SINGLE: Record<string, string> = Object.fromEntries(Object.entries(PLURAL).map(([a, b]) => [b, a]));

// "2 cup" -> "2 cups", "1 cups" -> "1 cup". Short forms (tbsp, oz) stay as written.
export function unitFor(unit: string, qty: number): string {
  const u = unit.trim();
  const low = u.toLowerCase();
  if (qty > 1 && PLURAL[low]) return PLURAL[low];
  if (qty <= 1 && SINGLE[low]) return SINGLE[low];
  return u;
}
