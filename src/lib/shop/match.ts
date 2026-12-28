// Picking the product a list line means. Stores answer "onion" with onion
// powder and onion rings as readily as onions, so results are re-ranked here.

import type { Product } from "./types";

const STOP = new Set("a an and or of the for with in fresh large small medium whole raw organic boneless skinless extra virgin ripe heirloom lean thin thick cut low sodium reduced full fat free wedge wedges".split(" "));
// A word that makes it a different thing unless the list asked for it.
const CHANGES = new Set(
  "vinegar tortilla tortillas noodle noodles lettuce breaded wine cake cookie cookies muffin pie butter milk cream cheese yogurt water starch syrup broth stock bouillon jerky gravy powder powdered sauce paste juice seasoning mix soup chips rings frozen dehydrated canned pickled flakes salt oil extract flavored flavor dip dressing spread snack snacks crackers cereal bar bars candy drink soda tea kit meal dinner pizza pet dog cat seeds plant".split(" "),
);

const stem = (w: string) => (w.length > 3 && /(?:ches|shes|sses|xes)$/.test(w) ? w.slice(0, -2) : w.length > 3 && w.endsWith("ies") ? w.slice(0, -3) + "y" : w.length > 3 && w.endsWith("oes") ? w.slice(0, -2) : w.length > 2 && w.endsWith("s") && !w.endsWith("ss") ? w.slice(0, -1) : w);
export const words = (s: string) => s.toLowerCase().replace(/[’']/g, "").split(/[^a-z0-9%]+/).filter(Boolean).map(stem);

// What to type into the store's search box for a list line:
// "Black beans, 15 oz can" -> "black beans", "Few tbsp nutritional yeast" ->
// "nutritional yeast", "Oregano/basil each" -> "oregano".
const VAGUE = /^(?:a\s+)?(?:few|couple|handful|pinch|dash|splash|some|bit|drizzle|knob|about)\b(?:\s+(?:tbsps?|tsps?|tablespoons?|teaspoons?|cups?))?(?:\s+of)?\s+/;
// "2 lb. russet potatoes", "3 oz portions of ramen": an amount the import left in the name
const LEAD = /^[\d\s./½¼¾⅓⅔-]+(?:(?:lbs?|pounds?|oz|ounces?|g|kg|ml|cups?|tbsps?|tsps?|cans?|slices?|portions?|pieces?|cloves?|sprigs?|bunch(?:es)?)\b\.?)?(?:\s+(?:slices?|portions?|pieces?))?(?:\s+of)?\s+/;
const PREP = /\b(?:soaked|chopped|minced|diced|sliced|grated(?! parmesan| cheese)|shredded(?! cheese| cheddar| mozzarella| parmesan| mexican)|crushed(?! tomato| red pepper| pineapple)|peeled|trimmed|rinsed|drained|melted|softened|cooked|soft-boiled|hard-boiled|boiled|toasted|canned|leaves|each|to taste|for serving|for garnish|optional)\b/g;
const SAME: [RegExp, string][] = [[/\bfresh coriander\b|\bcoriander leaves\b/, "cilantro"], [/\bscallions?\b/, "green onions"], [/^stock$/, "chicken broth"], [/\bstock$/, "broth"], [/^ramen$/, "ramen noodles"], [/\bfilet\b/, "fillet"], [/\bcapsicum\b/, "bell pepper"], [/^slices? of /, ""], [/^eggs?$/, "eggs"]];
// "chicken or vegetable broth" means chicken broth; "chives or green onion" means chives.
const KIND = /\b(broth|stock|oil|sauce|cheese|beans|vinegar|flour|sugar|milk|cream|juice|paste|powder|seasoning|bread|pasta|rice|wine|butter|sausage|tortillas|noodles)$/;
export function searchTerm(name: string): string {
  let t = name.toLowerCase().split(",")[0].replace(/\([^)]*\)/g, " ").replace(/\s+/g, " ").trim();
  const alts = t.split(/\s*\/\s*|\s+or\s+|\s*\+\s*/);
  const kind = alts.length > 1 ? alts[alts.length - 1].match(KIND)?.[1] : null;
  t = kind && !alts[0].includes(" ") && !alts[0].endsWith(kind) ? `${alts[0]} ${kind}` : alts[0];
  t = t.replace(LEAD, "").replace(VAGUE, "").replace(PREP, " ").replace(/\s+/g, " ").trim();
  for (const [re, to] of SAME) t = t.replace(re, to).trim();
  return t || name.toLowerCase().trim();
}

// 0..1ish: how well a product answers a search. Below 0.5 isn't worth showing first.
export function score(term: string, p: { name: string; words?: string[] }): number {
  const want = words(term).filter((w) => !STOP.has(w));
  if (want.length === 0) return 0;
  const name = words(p.name);
  const all = new Set([...name, ...(p.words ?? []).map(stem)]);
  const hit = want.filter((w) => all.has(w)).length / want.length;
  if (hit === 0) return 0;
  const wantSet = new Set(want);
  const changed = name.filter((w) => CHANGES.has(w) && !wantSet.has(w)).length;
  const extra = name.filter((w) => !wantSet.has(w) && !STOP.has(w)).length;
  // the head word of the search ("onion" in "yellow onion") matters most
  const head = want[want.length - 1];
  const headHit = name.includes(head) ? 0.15 : all.has(head) ? 0.05 : -0.25;
  return hit + headHit - changed * 0.45 - Math.min(extra, 6) * 0.03;
}

export function rank<T extends { name: string; words?: string[] }>(term: string, products: T[]): T[] {
  return products
    .map((p, i) => ({ p, s: score(term, p), i }))
    .filter((x) => x.s > 0.2)
    .sort((a, b) => b.s - a.s || a.i - b.i)
    .map((x) => x.p);
}

// The one to put in the cart: what was bought last time if the store still has
// it, else the best match. `usualId` wins even when it isn't the top result.
// The store's own answers back up the ranking: it knows cilantro is coriander
// when the names share no word, so with nothing ranked its first result is used.
export function choose<T extends Product>(term: string, products: T[], usualId?: string | null): { pick: T | null; others: T[]; usual: boolean } {
  const ranked = rank(term, products);
  const order = [...ranked, ...products.filter((p) => !ranked.includes(p))];
  const mine = usualId ? products.find((p) => p.id === usualId) : null;
  if (mine) return { pick: mine, others: order.filter((p) => p.id !== mine.id), usual: true };
  return { pick: order[0] ?? null, others: order.slice(1), usual: false };
}
