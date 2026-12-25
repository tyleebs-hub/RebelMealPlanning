// Puts each ingredient's amount into the step that uses it, so the cook reads
// one list instead of scrolling between two. Works from the stored text of any
// recipe: nothing is saved, so new recipes get it too.
//
// planSteps() finds the mentions once; the amounts in the result are base-batch
// numbers that the page multiplies by the batch size as it draws them.

import { STRIP, singular } from "@/lib/ingredient-canon";
import { leadAmount } from "@/lib/ingredient-line";
import { parseQty } from "@/lib/qty";

export type AmountIngredient = { qty: number | null; unit: string | null; item: string; raw_text?: string | null };

export type StepSeg =
  | { k: "t"; s: string }
  // lo (and hi for "2-3") are base-batch amounts. paren: shown after the word
  // in brackets ("half of the dill (1 bunch)"). total: a divided ingredient.
  | { k: "q"; lo: number; hi?: number; sep?: string; unit: string; paren?: boolean; total?: boolean };

export type StepPlan = { segs: StepSeg[]; extras: number[] };

type Tok = { norm: string; start: number; end: number };

const WORD = /[A-Za-zÀ-ÖØ-öø-ÿ]+/g;
const SYN: Record<string, string> = { scallion: "onion", coriander: "cilantro", confectioner: "powdered", icing: "powdered", stock: "broth", fat: "grease", mayo: "mayonnaise", yolk: "yolk" };
const norm = (w: string) => {
  const s = singular(w.toLowerCase());
  return SYN[s] ?? s;
};

function words(text: string): Tok[] {
  const out: Tok[] = [];
  for (const m of text.matchAll(WORD)) out.push({ norm: norm(m[0]), start: m.index, end: m.index + m[0].length });
  return out;
}

// Last words that can be left off when a step names the ingredient:
// "garlic" for garlic cloves, "chicken" for chicken breasts.
const DROPPABLE = new Set(
  "puree clove extract cheese breast thigh tenderloin fillet filet leaf sprig stalk floret kernel chip rib head bulb noodle roast loin chop wing drumstick link strip steak tender cutlet".split(" "),
);
const DROPPABLE_AFTER: Record<string, Set<string>> = { powder: new Set(["cocoa", "espresso"]), sauce: new Set(["worcestershire", "sriracha", "tabasco", "hoisin", "soy"]), syrup: new Set(["maple"]), seed: new Set(["sesame", "chia", "poppy"]) };
// Words that are something else when they stand alone, so a shortened name
// can't be just one of them ("cream" is not cream cheese).
const NOT_ALONE = new Set(
  "cream butter milk sugar flour oil water salt pepper egg rice corn bean pea nut baking sour heavy sweet hot red green yellow white black brown dark light dry dried ground whole extra virgin sea kosher all purpose plain low sodium fat free pure natural unsweetened semisweet bittersweet granulated powdered instant active italian french greek mexican smoked sharp mild olive vegetable wine apple".split(" "),
);
// A name's last word that says too little by itself ("the sauce", "the juice").
const VAGUE_HEAD = new Set(
  "sauce powder extract paste seasoning mix juice zest leaf clove seed flake stick piece slice cube wedge half mixture spray wash dressing filling topping".split(" "),
);
// "tomato" before "sauce" is tomato sauce, not the tomatoes.
const OTHER_THING = new Set(
  "bath dressing salad bread soup pie ganache frosting glaze icing cake cookie crust crumb drizzle topping mixture mix wash sauce powder paste juice zest extract filling batter dough layer broth seasoning water oil butter cream cheese flour sugar syrup milk shell skin peel pan dish bowl".split(" "),
);
const MORE_STRIP = new Set(
  "ground pure organic store bought good favorite lean and with in the for from an at on your if as such like not no any use used using see note notes can cans oz ounce ounces lb lbs each".split(" "),
);
const DESCRIBES = new Set(
  "diced chopped minced sliced grated shredded crushed mashed melted softened cubed halved quartered peeled beaten sifted packed chilled warmed thawed cooked uncooked boneless skinless trimmed finely coarsely thinly roughly freshly fresh large small medium ripe cold warm hot cool roasted toasted cooled crumbled dried ground frozen canned drained rinsed whole heavy pure prepared pressed".split(" "),
);
const VERB_AFTER = new Set("the a an your each both".split(" "));
const NOT_THIS = new Set("more extra additional enough remaining rest reserved remainder leftover".split(" "));

type Name = { toks: string[]; ing: number };

function namesOf(item: string): string[][] {
  const base = item.toLowerCase().replace(/[’‘]/g, "'").replace(/\([^)]*\)?/g, " ").replace(/\s[-–—]\s*(?=or\b)/g, " ").split(",")[0];
  const out: string[][] = [];
  const alts = base.split(/\s+or\s+|\s*\/\s*/);
  for (const [n, alt] of alts.entries()) {
    const toks = [...alt.matchAll(WORD)]
      .map((m) => m[0])
      .filter((w) => w.length > 1 && !STRIP.has(w))
      .map(norm)
      .filter((w) => !STRIP.has(w) && !MORE_STRIP.has(w));
    // "light or dark brown sugar": the first half is only a describing word
    if (toks.length === 1 && NOT_ALONE.has(toks[0]) && n < alts.length - 1) continue;
    if (toks.length && toks.length <= 6) out.push(toks);
  }
  return out;
}

export const isHeadingItem = (i: AmountIngredient) => {
  const t = (i.raw_text ?? i.item).trim();
  return /^_.+_:?$/.test(t) || (i.qty == null && (/^\*\*.+\*\*/.test(t) || /:$/.test(t) || /^for the\b/i.test(t)));
};
const isDivided = (i: AmountIngredient) => /\bdivided\b/i.test(`${i.item} ${i.raw_text ?? ""}`);

// Words in the item after the part a step named, when the ingredient is counted
// ("2 garlic cloves" named as "garlic" -> " cloves").
function surfaceTail(item: string, tailLen: number): string {
  if (!tailLen) return "";
  const base = item.replace(/\([^)]*\)?/g, " ").split(",")[0].split(/\s+or\s+|\s*\/\s*/)[0];
  const ws = [...base.matchAll(WORD)].map((m) => m[0]).filter((w) => w.length > 1 && !STRIP.has(w.toLowerCase()));
  return " " + ws.slice(-tailLen).join(" ");
}

const NUM = String.raw`(?:\d+\s+\d+\s*\/\s*\d+|\d+\s*\/\s*\d+|\d+(?:\.\d+)?\s?[⅛¼⅓⅜½⅝⅔¾⅞]|\d+(?:\.\d+)?|[⅛¼⅓⅜½⅝⅔¾⅞])`;
const UNIT = String.raw`(?:cups?|c\.|tablespoons?|tbsps?\.?|tbs\.?|teaspoons?|tsps?\.?|ounces?|oz\.?|pounds?|lbs?\.?|grams?|g|kg|ml|liters?|litres?|l|quarts?|qt\.?|pints?|sticks?|cloves?|cans?|pinch(?:es)?|dash(?:es)?|sprigs?|stalks?|slices?|heads?|bunch(?:es)?|packages?|pkgs?\.?|handfuls?|ears?|strips?|drops?|jars?|bags?|boxes|box|packets?|envelopes?|fl\.? oz\.?)`;
// A number the step already gives for this ingredient, just before its name:
// "1/2 cup of the softened butter", "2 lightly beaten eggs".
const OWN_QTY = new RegExp(
  String.raw`(?<![\d.\/°x×-]|\d\s)(${NUM})(?:(\s*(?:-|–|to)\s*)(${NUM}))?(\s*-?\s*${UNIT})?(\s*\([^)]*\))?(\s+of)?(?:\s+the)?((?:\s+[a-z][a-z'-]*){0,3})\s+$`,
  "i",
);
const NOT_ADJ = new Set(
  "minute minutes min mins hour hours hr hrs second seconds inch inches in degree degrees x by more additional or and to at for into with on until about then times time day days week weeks batch batches layer layers pan pans sheet sheets bowl bowls piece pieces portion portions ball balls serving servings quart qt of the a an from per each inch-thick thick".split(" "),
);
const PARTITIVE = /(?:\b(?:half|third|quarter|some|most|all|part|two[- ]thirds|one[- ]third|a little|a bit|a portion)|\d\s*\/\s*\d+|[⅛¼⅓⅜½⅝⅔¾⅞])(?:\s+of)?(?:\s+the)?(?:\s+[a-z-]+){0,2}\s+$/i;
// "Combine all ingredients", "whisk the dressing ingredients": steps that use
// ingredients without naming them. "Dry" and "wet" point back at a bowl
// already mixed, so they don't count.
const GROUP = /\b((?:[\w']+\s+){0,4})ingredients\b/gi;
const GROUP_ALL = new Set("all remaining rest other listed".split(" "));
const GROUP_PART = new Set(
  "dressing sauce marinade glaze icing frosting filling topping crust salad streusel crumble crumb batter dough seasoning spice rub salsa vinaigrette slaw brine syrup".split(" "),
);
const GREASING = /\b(?:greas(?:e|ed|ing)|spray(?:ed)?|dust(?:ed|ing)?|floured|sprinkle with(?: a little)?(?: more)?)\b[^.,;]{0,24}$/i;

// null: not a group step. "": all that's left. Otherwise the part it names.
function groupOf(step: string): string | null {
  for (const m of step.matchAll(GROUP)) {
    const lead = m[1].toLowerCase().split(/\s+/).filter(Boolean);
    if (lead.includes("dry") || lead.includes("wet")) continue;
    const q = lead[lead.length - 1] ?? "";
    if (GROUP_PART.has(q)) return q;
    if (lead.some((w) => GROUP_ALL.has(w))) return "";
  }
  return null;
}

// Same test the step list uses for "For the sauce:" lines.
export function isStepHeading(s: string): boolean {
  const t = s.trim();
  if (!t || t.length > 60) return false;
  return t.endsWith(":") || (/[A-Z]/.test(t) && t === t.toUpperCase() && t.split(/\s+/).length >= 2);
}

type Cand = { ing: number; i: number; len: number; nameLen: number; head: boolean; tail: number };

export function planSteps(steps: string[], ingredients: AmountIngredient[]): StepPlan[] {
  return planStepsDetailed(steps, ingredients).plans;
}

// Ingredients with an amount that no step ended up showing.
export function unplaced(ingredients: AmountIngredient[], placed: Set<number>): number[] {
  return ingredients.map((_, i) => i).filter((i) => !placed.has(i) && leadAmount(ingredients[i]).qty != null && !isHeadingItem(ingredients[i]));
}

export function planStepsDetailed(steps: string[], ingredients: AmountIngredient[]): { plans: StepPlan[]; placed: Set<number> } {
  // lines the import never split ("250ml buttermilk") still have an amount to show
  ingredients = ingredients.map(leadAmount);
  const names: Name[] = [];
  ingredients.forEach((ing, idx) => {
    if (isHeadingItem(ing)) return;
    for (const toks of namesOf(ing.item)) names.push({ toks, ing: idx });
  });
  const used = new Set<number>();
  const plans: StepPlan[] = [];

  for (const text of steps) {
    if (isStepHeading(text)) {
      plans.push({ segs: [{ k: "t", s: text }], extras: [] });
      continue;
    }
    const W = words(text);
    const joined = (a: number) => /^['’]?[\s-]{1,2}$/.test(text.slice(W[a].end, W[a + 1].start));
    const cands: Cand[] = [];
    for (let i = 0; i < W.length; i++) {
      for (const n of names) {
        for (let j = 0; j < n.toks.length; j++) {
          if (n.toks[j] !== W[i].norm) continue;
          let len = 1;
          while (j + len < n.toks.length && i + len < W.length && joined(i + len - 1) && n.toks[j + len] === W[i + len].norm) len++;
          const tail = n.toks.length - (j + len);
          const head = tail === 0;
          const first = n.toks[j];
          if (head) {
            if (len === 1 && n.toks.length > 1 && VAGUE_HEAD.has(first)) continue;
          } else {
            const rest = n.toks.slice(j + len);
            const last = n.toks[j + len - 1];
            const ok = rest.every((t, r) => DROPPABLE.has(t) || (r === 0 && DROPPABLE_AFTER[t]?.has(last)));
            if (!ok) continue;
            if (len === 1 && NOT_ALONE.has(first)) continue;
            const nextWord = W[i + len];
            if (nextWord && joined(i + len - 1) && OTHER_THING.has(nextWord.norm)) continue;
          }
          cands.push({ ing: n.ing, i, len, nameLen: n.toks.length, head, tail });
        }
      }
    }
    // Longest name wins a stretch of words; ties go to the exact name, then a
    // name's own last word, then an ingredient not placed yet, then list order.
    cands.sort(
      (a, b) =>
        b.len - a.len ||
        Number(b.head && b.nameLen === b.len) - Number(a.head && a.nameLen === a.len) ||
        Number(b.head) - Number(a.head) ||
        Number(used.has(a.ing)) - Number(used.has(b.ing)) ||
        a.ing - b.ing ||
        a.i - b.i,
    );
    const taken = new Array<boolean>(W.length).fill(false);
    const picks: Cand[] = [];
    for (const c of cands) {
      let free = true;
      for (let k = c.i; k < c.i + c.len; k++) if (taken[k]) free = false;
      if (!free) continue;
      // one ingredient is placed once in a step unless the step repeats it with numbers
      for (let k = c.i; k < c.i + c.len; k++) taken[k] = true;
      picks.push(c);
    }
    picks.sort((a, b) => a.i - b.i);

    const segs: StepSeg[] = [];
    let pos = 0;
    const push = (s: string) => {
      if (!s) return;
      const last = segs[segs.length - 1];
      if (last?.k === "t") last.s += s;
      else segs.push({ k: "t", s });
    };
    const seenHere = new Set<number>();
    for (const p of picks) {
      const ing = ingredients[p.ing];
      const mStart = W[p.i].start;
      const mEnd = W[p.i + p.len - 1].end;
      if (mStart < pos) continue;
      const before = text.slice(pos, mStart);
      const prevWord = p.i > 0 ? W[p.i - 1].norm : "";
      const nextWord = W[p.i + p.len];
      const nextNorm = nextWord && /^\s+$/.test(text.slice(mEnd, nextWord.start)) ? nextWord.norm : "";

      if (nextNorm && OTHER_THING.has(nextNorm) && !ing.item.toLowerCase().includes(nextNorm)) continue;
      if (GREASING.test(before)) continue;

      // "Both sugars": every ingredient that goes by that word, each with its amount.
      const surface = text.slice(mStart, mEnd);
      if (p.len === 1 && p.head && /s$/i.test(surface)) {
        const same = [...new Set(names.filter((n) => n.toks[n.toks.length - 1] === W[p.i].norm).map((n) => n.ing))].filter(
          (k) => ingredients[k].qty != null && !used.has(k),
        );
        if (same.length >= 2 && same.length <= 3 && same.every((k) => (namesOf(ingredients[k].item)[0]?.length ?? 0) <= 3)) {
          push(text.slice(pos, mEnd) + " (");
          same.forEach((k, n) => {
            const label = namesOf(ingredients[k].item)[0].slice(0, -1).join(" ");
            if (n) push(", ");
            segs.push({ k: "q", lo: ingredients[k].qty!, unit: (ingredients[k].unit ?? "").trim() });
            if (label) push(" " + label);
            used.add(k);
            seenHere.add(k);
          });
          push(")");
          pos = mEnd;
          continue;
        }
      }

      // The step gives its own number: scale that one in place.
      const own = before.match(OWN_QTY);
      if (own) {
        const adj = (own[7] ?? "").trim().split(/\s+/).filter(Boolean);
        const lo = parseQty(own[1]);
        const hi = own[3] ? parseQty(own[3]) : null;
        const hasUnit = Boolean(own[4]);
        const adjOk = adj.every((a) => !NOT_ADJ.has(a.toLowerCase()));
        const perEach = /^\s+(?:at a time|each|per|apiece|for each|(?:in|into|onto|on|over|to|for)\s+(?:each|every))\b/i.test(text.slice(mEnd, mEnd + 22));
        // "1 tablespoon at a time", "into each cookie": not the recipe's amount, so leave it be
        if (perEach && lo != null && adjOk && hasUnit) continue;
        if (lo != null && lo > 0 && (hi == null || hi > lo) && adjOk && (hasUnit || (adj.length <= 2 && !own[6]))) {
          const numStart = pos + own.index!;
          push(text.slice(pos, numStart));
          // "1 cup" carries its unit so it can become "2 cups"; "8-ounce" stays as written
          const ownUnit = own[4] && !own[4].includes("-") ? own[4] : "";
          segs.push({ k: "q", lo, ...(hi != null ? { hi, sep: own[2].trim() === "to" ? " to " : "-" } : {}), unit: ownUnit.trim() });
          const afterNum = numStart + own[1].length + (own[3] ? own[2].length + own[3].length : 0) + ownUnit.length;
          // a weight note in brackets was for the unscaled amount; the list has it
          const note = own[5] && /\d\s*(?:g|grams?|ml|kg|oz|ounces?|l|liters?|litres?)\b/i.test(own[5]) ? own[5] : "";
          const rest = text.slice(afterNum, mEnd);
          push(note ? rest.replace(note, "") : rest);
          pos = mEnd;
          used.add(p.ing);
          seenHere.add(p.ing);
          continue;
        }
      }

      const skip =
        ing.qty == null ||
        ing.qty <= 0 ||
        seenHere.has(p.ing) ||
        (NOT_THIS.has(prevWord) && !(isDivided(ing) && used.has(p.ing))) ||
        (/[\d⅛¼⅓⅜½⅝⅔¾⅞][^.,;:]{0,22}$/.test(before) && !PARTITIVE.test(before)) ||
        /\b(?:rest|remainder) of(?: the)?\s+$/i.test(before) ||
        (p.len === 1 && VERB_AFTER.has(nextNorm)) ||
        (used.has(p.ing) && !(isDivided(ing) && NOT_THIS.has(prevWord)));
      if (skip) continue;

      const unit = (ing.unit ?? "").trim();
      const q = { k: "q" as const, lo: ing.qty!, unit };
      const tail = !unit && !p.head ? surfaceTail(ing.item, p.tail) : "";
      const already = used.has(p.ing);
      if (PARTITIVE.test(before) || /\bhalf\b[^.,;]{0,30}$/i.test(before) || already || isDivided(ing)) {
        push(text.slice(pos, mEnd));
        segs.push({ ...q, paren: true, total: isDivided(ing) });
      } else {
        // "Add the olive oil" reads better as "Add 1 tbsp olive oil".
        // The amount goes ahead of the words describing the ingredient:
        // "the diced onion" -> "1 diced onion", not "the diced 1 onion".
        let lead = before;
        let desc = "";
        const itemWords = new Set(ing.item.toLowerCase().match(WORD) ?? []);
        for (let n = 0; n < 3; n++) {
          const w = lead.match(/(^|[\s(])([A-Za-z][A-Za-z-]*)\s+$/);
          if (!w || !(DESCRIBES.has(w[2].toLowerCase()) || (itemWords.has(w[2].toLowerCase()) && w[2].length > 3))) break;
          desc = lead.slice(w.index! + w[1].length) + desc;
          lead = lead.slice(0, w.index! + w[1].length);
        }
        const the = lead.match(/(^|\s)the\s+$/i);
        push(the ? lead.slice(0, the.index! + the[1].length) : lead);
        segs.push(q);
        push(" " + desc + text.slice(mStart, mEnd) + tail);
      }
      pos = mEnd;
      used.add(p.ing);
      seenHere.add(p.ing);
    }
    push(text.slice(pos));
    plans.push({ segs, extras: [] });
  }

  // Steps that say "all ingredients" or "the dressing ingredients" get the
  // ones no step named listed under them. A named part takes its own section
  // of the ingredient list when there is one.
  const section: string[] = [];
  let cur = "";
  ingredients.forEach((ing, i) => {
    if (isHeadingItem(ing)) cur = (ing.raw_text ?? ing.item).toLowerCase();
    section[i] = cur;
  });
  // a garnish isn't part of "all the sauce ingredients"
  const forLater = (i: AmountIngredient) => /\b(?:garnish|for serving|to serve|for topping|optional toppings?)\b/i.test(`${i.item} ${i.raw_text ?? ""}`);
  const left = new Set(ingredients.map((_, i) => i).filter((i) => !used.has(i) && !isHeadingItem(ingredients[i]) && !forLater(ingredients[i])));
  const groups = steps.map((s, i) => ({ i, g: isStepHeading(s) ? null : groupOf(s) })).filter((x) => x.g != null) as { i: number; g: string }[];
  const take = (at: number, which: number[]) => {
    for (const k of which) {
      left.delete(k);
      used.add(k);
    }
    plans[at].extras = which;
  };
  const stem = (g: string) => g.replace(/ing$/, "");
  for (const { i, g } of groups) {
    if (!g) continue;
    const mine = [...left].filter((k) => section[k].includes(stem(g)));
    if (mine.length) take(i, mine);
  }
  for (const { i } of groups) {
    if (plans[i].extras.length || !left.size) continue;
    take(i, [...left]);
  }
  return { plans, placed: used };
}
