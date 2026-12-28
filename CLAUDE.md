# Meal Planner

A private household meal planner. The primary household is Tyler and Charity Leber.
A second household (Tyler's mom) uses the same app with its own login. Not a
product. Optimize for the actual people using it, not for generality. See
Households below for how the two are kept separate.

## Stack

- Next.js (App Router) on Vercel
- Supabase Postgres + Supabase Storage for dish photos
- Tailwind
- No third-party auth provider. See Auth below.

Deploy via the Vercel GitHub integration. Every push to `main` ships.

## The one idea that matters

Most meal planners assume one recipe fills one meal. This one doesn't.
Tyler cooks once and that cook feeds multiple slots across multiple days and both meal types.

**Cook events produce servings. Slots consume them.** Never model a slot as owning a recipe
directly. A slot points at a cook event.

Constants:

```
DINNER_SERVINGS = 4    // 2 adults + 2 kids
LUNCH_SERVINGS  = 2    // Tyler + Charity
TARGET_DINNERS  = 5    // per week; the other 2 nights are Costco pizza or eating out
TARGET_LUNCHES  = 5    // per week, x2 people = 10 portions
```

A typical week: Monday chili cooked at 3x yields 12 servings. Four are eaten Monday night,
eight get packaged and claimed by four lunch slots. One Sunday prep session covers the rest.

The headline readout on the admin week view is coverage: dinners filled out of 5, lunch
portions covered out of 10. When Tyler raises a multiplier, the lunch bar fills. That
interaction is the product.

## Two kinds of cooking

Both are cook events. They differ only in what they produce.

1. **Recipe at a multiplier.** Chili at 3x. Produces `base_servings * multiplier` servings
   of a finished dish.
2. **Component batch.** Three pounds of shredded chicken, a tray of roasted vegetables.
   Marked `is_component = true`. Produces servings that are ingredients for lunches rather
   than a finished meal. A lunch built from components is component + sauce + carb.

Do not collapse these into one concept. Tyler uses both and they behave differently in
the grocery list and in what a lunch slot displays.

## Sauces

Store-bought sauces are how the same batch stops feeling like the same lunch four days
running. This is load-bearing, not a nice-to-have.

Every leftover lunch slot has an optional `sauce` field. Default rotation list:
chimichurri, teriyaki, chipotle mayo, pesto. Freeform text, not an enum.

When four lunch slots point at the same cook event, prompt to vary the sauce.

## Meal type labels

`recipes.meal_types` is an array, not a single value. Allowed values:

```
breakfast | lunch | dinner | snack | drink | dessert | side
```

Chili is both lunch and dinner. Sourdough waffles are breakfast and dessert. A single-value
column would force bad data.

Labeling is not the same as planning. The library holds every meal type, and the library
view filters on them. The week planner still only plans lunch and dinner slots. The Paprika
import will bring in breakfasts, drinks, and desserts whether or not they get planned, and
they need somewhere to live without polluting the dinner picker.

The dinner slot picker filters to recipes tagged `dinner`. The lunch picker filters to
`lunch`. Untagged recipes appear in both with a "needs a label" prompt, since the import
will not always infer a type.

## What gets cooked

Usage is a short list of regulars: about a dozen dishes make up most dinners, out of a
library of thousands. The app leans on that (`src/lib/cook-history.ts`):

- The dinner picker opens with **Your regulars** (most-cooked first) for one-tap adds,
  then search. Typing a name searches every meal type, made-before dishes first. A filled
  slot's sheet also has "Move to" day chips, a "Leftovers go to lunches" switch (the
  recipe's `reheats_well`, which re-syncs lunches), and "Change it to". A tap shows on its
  slot while it saves, and a removed meal can be undone for a few seconds. The full recipe list is not sent with the week page; it loads from
  `/api/recipes` the first time a slot is opened.
- The library sorts cooked recipes first, shows "Made N times", and has a "Made before"
  filter.
- The current week's page asks **How was last week?** about each dinner the signed-in
  person hasn't rated: Loved it (5 stars), It was fine (3), Not again (1). Those ratings
  steer the AI planner. Skipping is always allowed.

## Time

Recipes carry `active_min` and `total_min` separately. Active time is what Tyler is
actually standing at the counter for. A 55 minute chili with 15 active minutes is a
different decision than 40 minutes of grilling onions.

Recipes also carry `scales_cheaply` (boolean). Doubling a pot of soup costs nothing extra
in active time. Doubling anything seared, grilled, or cooked in batches multiplies it.

```
displayed_active_min = scales_cheaply ? active_min : active_min * multiplier
displayed_total_min  = scales_cheaply ? total_min  : total_min  * multiplier
```

## Paprika integration

Tyler's recipes live in Paprika on his phone. This app is the planner; Paprika is the
kitchen reader. Two directions, both using schema.org.

**Out (app to Paprika).** Every recipe page emits `schema.org/Recipe` JSON-LD in the
document head: `name`, `image`, `totalTime` (ISO 8601 duration), `recipeYield`,
`recipeIngredient` (array of strings), `recipeInstructions` (array of HowToStep).
From Safari, Share to Paprika imports it clean. Build one recipe page and verify the
share sheet works before building anything else on top of this.

**In (Paprika to app).** Paprika offers two export formats. Use **Paprika Recipe Format**
(`.paprikarecipes`), a ZIP archive of gzipped JSON files, one per recipe. The HTML export
exists as a human-readable backup only; do not parse it unless the JSON path fails.

Write a one-time import script at `scripts/import-paprika.ts` that reads the archive and
seeds the database. Map Paprika ingredient lines into structured rows where parseable and
preserve the original line in `raw_text` either way. Infer `meal_types` from Paprika
categories where possible and leave empty otherwise rather than guessing.

Add `*.paprikarecipes` and `*.html` exports to `.gitignore`. The archive is personal data
and can be large.

**Also in (web to app).** Paste a recipe URL, fetch it, parse the same JSON-LD, prefill
the add-recipe form. Most food blogs emit it. This is what saves Tyler from data entry.

## Auth

No accounts, no email, no magic-link email flow. Two people, both trusted.

- `HOUSEHOLD_PASSWORD` env var. Entered once, sets a signed httpOnly cookie with a long
  expiry. Never asked again on that device.
- `ADMIN_PASSWORD` env var. Upgrades the same cookie to admin. Admin unlocks the recipe
  library, week editing, and grocery generation.
- Charity gets in via a signed token in a URL (`/vote/<token>`), which sets the household
  cookie on arrival. She never types a password. The Ping Charity button generates the
  message containing this link.
- `MOM_PASSWORD` env var signs into the second household (see Households). The session
  cookie carries both `who` (tyler | charity | mom) and `household` (leber | mom); every
  plan/price/setting/recipe read and write is scoped to that household, derived from the
  cookie and never from the URL. Old cookies with no household default to `leber`.

That is the entire auth system. Do not add Supabase Auth, do not add roles tables, do not
add password reset.

## Households

Two households share one app and one database, but nothing crosses between them:
each owns its **own** recipe library, weeks, cook events, slots, grocery, prices,
budgets, and settings. Households live in a `households` table keyed by a text
slug (`leber`, `mom`) that is also the value stored in the session cookie, so
scoping needs no id lookup.

- **Ownership.** `recipes.household_id` marks the owner; `weeks`, `app_settings`,
  and `ingredient_prices` carry `household_id` directly. Everything downstream of a
  week (`cook_events`, `slots`, `suggestions`, `votes`, `grocery_checks`) and of a
  recipe (`ingredients`, `steps`, `ratings`) is scoped transitively through its
  parent. `weeks` is unique on `(household_id, start_date)`, not `start_date` alone.
- **Mom's library was seeded once** as a copy of Leber's recipes (with ingredients
  and steps) and then evolves independently — new recipes on either side do not
  cross over. Seeded copies share the original `image_path`; photo deletes are
  reference-counted so removing one household's photo never breaks the other's.
- **Per household, editable** (in `app_settings`): `dinner_servings`,
  `lunch_servings`, `target_dinners`, `target_lunches`, and the two budgets. Mom is
  three adults (dinner 3, lunch 3); Leber is the constants below. The `DINNER_SERVINGS`
  etc. in code are the Leber defaults until the settings-driven values are wired in.
- **Voting is Leber-only.** `households.voting_enabled` is false for Mom: no vote
  page, no Ping, no Charity's-votes section.
- **Home is Today.** `/` sends Tyler and Mom to Today and Charity to the vote page.
  Today lists lunch then dinner; an empty meal links straight to that slot's picker
  (`/week/<start>?pick=<day>-<meal>`).
  Today points to the week when there is a suggested plan waiting or nothing planned yet.

## Cooking

Two things make a recipe readable at the stove without scrolling between the ingredient
list and the steps.

**Amounts in the steps.** Every step shows the amount of each ingredient it uses, in bold,
at the batch size being read ("Add 1 tbsp olive oil, 2 garlic cloves"). Change the batch
and the steps change with the list. Nothing is stored: `planSteps` in
`src/lib/step-amounts.ts` works it out from the recipe's own text each time, so every
recipe has it, including ones added later. `BatchScope` (`src/components/Batch.tsx`) is
what ties the ingredient list's batch picker to the steps. The rules, all covered in
`step-amounts.test.ts`:

- An amount shows the first time a step names the ingredient. Later mentions stay plain,
  except an ingredient marked "divided", which shows its total at "the remaining butter".
- A number the step already gives ("cream 1/2 cup butter") is scaled in place.
- Times, temperatures, pan sizes and per-piece amounts ("1 tablespoon at a time") are
  never scaled.
- "Half of the dill" keeps its wording and adds the whole amount in brackets.
- A step that says "combine all ingredients" or "whisk the dressing ingredients" lists
  the ones no step named underneath it.
- Amounts no step could place are listed above the steps as "Not named in a step".
- The Paprika share (JSON-LD) still sends the steps exactly as written.

About 93% of amounts in the library land in a step; the rest are the last two cases.

Every amount on an ingredient line follows the batch, not only the first one
(`ingredientLine` in `src/lib/ingredient-line.ts`): "250g (2 cups) flour", ranges, and
lines the import never split into amount and name ("250ml buttermilk"), which the steps
read too. A package size is counted, not resized: "14-ounce can" becomes "2 × 14-ounce can".

**The cooking screen** (`/cook`, `src/components/cook/`). "Start cooking" on a recipe, or
on a dinner on Today, puts it on the cooking screen. Up to three can be going. One recipe
fills the screen; the others are large colored buttons along the bottom, each showing
the step it's on. Tapping a step marks it as the one being worked on, "Next" moves on, and
switching recipes comes back to that step. "Leave" keeps everything going; a recipe only
comes off with "Finish this recipe", which can be undone for a few seconds. On every other
page a button above the tabs ("Cooking: Chili, step 3 of 6") leads back. The screen stays
awake while it's open.

A recipe nobody has touched for 6 hours comes off by itself (`STALE_MS`). Starting it,
opening it, moving a step or changing the batch counts as touching it.

What's going is kept on that phone only (`src/lib/cooking.ts`, in the browser's storage),
with a copy of those recipes so the screen opens without waiting. Charity's phone doesn't
see what Tyler is cooking. Signing out clears it. This layout was picked from four mocked
ideas by three independent reviews; the others were a strip of chips on every page, one
long page of all the recipes, and a card per recipe showing only its current step.

## Opening from the Home Screen

The phone answers a fresh launch itself (`public/sw.js`, with `src/components/FastLaunch.tsx`
as the page's half), so the icon never opens on a black screen. If the phone saved Today
earlier the same day it shows that copy, then refreshes it in place; otherwise it shows
placeholder boxes while the real page loads. A copy from another day is never shown, and
signing out deletes it. Phones and tablets only, production builds only. Charity's phone
gets the placeholder, since her home is Vote. To turn it off, replace `sw.js` with one that
unregisters itself; deleting the file leaves the old one running on phones.

## Schema

```sql
recipes
  id uuid pk
  title text not null
  meal_types text[] default '{}'   -- see Meal type labels below
  source_name text            -- 'NYT Cooking', 'Paprika import', 'House recipe'
  source_url text
  image_path text             -- Supabase Storage path
  active_min int
  total_min int
  base_servings int not null default 4
  scales_cheaply bool default true
  reheats_well bool default false     -- gates lunch candidacy. critical.
  kids_like bool default false
  is_component bool default false
  notes text
  last_made_at date
  household_id text not null default 'leber'  -- owning household; see Households
  created_at timestamptz default now()

ingredients
  id uuid pk
  recipe_id uuid fk -> recipes on delete cascade
  sort_order int
  qty numeric
  unit text                   -- '', 'lb', 'cups', 'cloves', 'g', ...
  item text not null
  aisle text                  -- Produce | Meat | Dairy | Pantry | Frozen | Bakery
  is_pantry_staple bool default false
  raw_text text               -- original line, preserved for export fidelity

steps
  id uuid pk
  recipe_id uuid fk -> recipes on delete cascade
  sort_order int
  body text

ratings
  recipe_id uuid fk -> recipes on delete cascade
  who text check (who in ('tyler','charity','mom'))
  stars int check (stars between 1 and 5)
  updated_at timestamptz
  primary key (recipe_id, who)

households
  id text pk                  -- slug: 'leber' | 'mom'; also the cookie value
  name text                   -- shown in the header
  voting_enabled bool default true

weeks
  id uuid pk
  start_date date             -- Sunday
  household_id text not null default 'leber'
  unique (household_id, start_date)
  created_at timestamptz

cook_events                   -- the supply side
  id uuid pk
  week_id uuid fk -> weeks on delete cascade
  recipe_id uuid fk -> recipes
  multiplier int default 1 check (multiplier between 1 and 8)
  day text                    -- mon..sun
  kind text check (kind in ('dinner','prep'))
  -- produced = recipes.base_servings * multiplier
  -- reserved = (kind = 'dinner') ? DINNER_SERVINGS : 0

slots                         -- the demand side
  id uuid pk
  week_id uuid fk -> weeks on delete cascade
  day text                    -- mon..sun
  meal text check (meal in ('lunch','dinner'))
  fill_type text check (fill_type in ('cook','leftover','out'))
  cook_event_id uuid fk -> cook_events on delete cascade   -- cook | leftover
  out_label text                                           -- 'Costco pizza', 'Out to dinner'
  sauce text                                               -- leftover lunches only
  unique (week_id, day, meal)

suggestions
  id uuid pk
  week_id uuid fk -> weeks on delete cascade
  recipe_id uuid fk -> recipes
  sort_order int
  note text                   -- 'have frozen chicken to use up'

votes
  suggestion_id uuid fk -> suggestions on delete cascade
  who text check (who in ('tyler','charity','mom'))
  vote text check (vote in ('yes','sure','pass'))
  primary key (suggestion_id, who)

grocery_checks
  week_id uuid fk -> weeks on delete cascade
  item_key text               -- normalized 'item|unit'
  checked bool default false
  primary key (week_id, item_key)
```

Note the `on delete cascade` from `cook_events` to `slots`. Deleting a dinner cook must
clear the lunches that depended on it rather than leaving them pointing at nothing.

### Ledger math

```
produced  = recipe.base_servings * cook_event.multiplier
reserved  = kind == 'dinner' ? DINNER_SERVINGS : 0
claimed   = count(slots where cook_event_id = this and fill_type = 'leftover') * LUNCH_SERVINGS
available = produced - reserved - claimed
```

`available` going negative means overcommitted. Surface it on the slot in red rather than
silently allowing it.

Lunches fill themselves. There is no auto-fill button: after any change to the cooking
(add, remove, move, multiplier, accepting a suggestion), `syncLunches` runs
`rebalanceLunches` from `src/lib/week.ts`. It drops leftover lunches a cook can no longer
cover (smaller batch, cook moved later or removed), then fills open lunch days, weekdays
first, up to the weekly lunch target, from cook events where `available >= LUNCH_SERVINGS`
and `recipe.reheats_well = true`, preferring the event with the most available. Never
fill from a recipe that doesn't reheat. Lunches set by hand ("out", a chosen leftover)
are left alone. Removing a leftover lunch marks that day "No lunch" (an out slot) so it
stays empty; removing "No lunch" opens the day again. A day that has already gone by is
never filled after the fact. A cook eaten fresh in a lunch slot uses a lunch's worth of its
own batch. The sauce for a leftover lunch is picked from chips in that lunch's sheet. When lunches are short, the coverage card offers the one bigger batch that
would cover the most (`biggerBatchIdea`), as a single tap. If leftovers on hand could
already cover more (a week planned before lunches were automatic), it offers "Fill it in"
instead, which runs the same sync.

A slot never keeps a cook it no longer shows: replacing a filled dinner (another recipe,
"out", a typed-in meal) deletes the old cook event first, so it can't linger in the
grocery list or the week's cost.

## Grocery list

Select which cook events to shop for, then generate. Merge ingredients across selected
events by `item|unit`, scaling each by its cook event's multiplier. Group by aisle.
Pantry staples go in a separate collapsed section since Tyler usually has them.
Checkbox state persists to `grocery_checks` so he can shop across two trips.
Include a "copy as plain text" action.

Tyler shops from this list on his phone at Walmart or Fred Meyer, so it reads like a
shopping list, not a recipe. Each line shows a clean name (`shopName()` in
`src/lib/grocery.ts`: "garlic cloves -minced" becomes "Garlic"), with the amount and the
meal it's for underneath. Recipe sub-headings are left off. Aisles come in store-walk
order (Produce, Bakery, Meat, Pantry, Dairy, Frozen), show how many items are left, and
fold away when done. The aisle is inferred from the item name first (`src/lib/aisle.ts`),
falling back to the stored `aisle`. Price inputs are hidden behind "Edit prices"; the
estimated total always shows.

## Shopping

Leber household only (`/shop/<week start>`, linked from Groceries as "Order it instead").
It turns the week's grocery list into store products and puts them in a store's cart.
**It never buys anything**: checkout, the pickup time and payment happen at the store.
Code is in `src/lib/shop/`, `src/app/shop/`, `src/components/shop/`, `src/app/api/kroger/`.

- **Fred Meyer** goes through Kroger's public API (`kroger.ts`): product search with the
  chosen store's prices, and add-to-cart for the signed-in shopper. The cart is add-only
  and can't be read back, and there is no order history. Needs `KROGER_CLIENT_ID` and
  `KROGER_CLIENT_SECRET` (optional `KROGER_REDIRECT_URI`, `KROGER_LOCATION_ID`); the
  shopper's tokens are JSON in `app_settings` (`kroger_auth`), server-only. Until the keys
  are set, that tab is a **practice store** (`sample-catalog.ts`, made-up products) that
  sends nothing anywhere and keeps its own history.
- **Walmart** has no cart or search for apps. Each thing is set up once by pasting its
  Walmart product link; after that one link (`walmartCartUrl`) adds them all.
- **What goes in the cart.** Everything the meals need except pantry staples, lines
  checked off the grocery list, things usually left off, and a spoonful or two from the
  pantry shelf. Those sit under "Left out: probably in your kitchen", one tap to add.
  Extras typed by hand ("milk, eggs") and the "I already have this" choices are shared by
  both store tabs; products and counts are each store's own. Drafts live on the phone.
- **Which product.** `searchTerm` cleans the list line ("Few tbsp nutritional yeast" to
  "nutritional yeast"), the store searches, `choose` re-ranks so "rice" isn't rice vinegar.
  **Your usual** is a product picked by hand, or bought two weeks running; a guess sent
  once isn't one, and never replaces one.
- **How many.** `howMany` in `packs.ts`: package math where sizes are known, one bunch,
  one head for a few cloves, half pounds by weight. Two lines that land on the same
  product share one package ("Same ... One covers both").
- **Sending twice.** `sent.ts` keeps what was put in each store's cart per week (product
  and count, in `app_settings` under `shop_sent`). The server works out what's new from
  that record, so a second tap or a second phone sends only the difference. Things taken
  off after sending are listed as still in the store's cart, since the app can't remove.
- **What it learns** (`memory.ts`, `shop_memory`): usuals per store, what the shopper says
  they already have (once a week at most), and hand-added extras with their buying rhythm,
  offered back as "You often get these too". Keyed by what a thing is, not its unit.

No schema changes: all of it is JSON in `app_settings`. Kroger's terms rule out comparing
its prices against another store's, so the two tabs never show prices side by side.

## Cost

Costs are ingredient-driven and reused. A per-household `ingredient_prices` catalog stores
a unit price per `item|unit` key, keyed by `(household_id, item_key)`. The `item` is the
**canonical** ingredient name (`canonicalItem()` in `src/lib/ingredient-canon.ts`), which
strips prep/size noise and normalizes spelling/plurals/synonyms so "all-purpose flour
(spooned & leveled)" and "all purpose flour" share one key and one price. The same
canonical key drives the grocery merge, so variants combine on the list. The stored
recipe `ingredients.item` keeps its original text for display; canonicalization happens at
key time. Price an ingredient once and every recipe in that household containing it
inherits the price. Each household prices its own groceries.

```
line cost     = ingredient.qty * unit_price[item|unit]
recipe cost   = sum of its line costs (base batch); lines with no price are flagged, not guessed
cook cost     = recipe cost * multiplier
cost/serving  = cook cost / produced
```

A recipe may carry a **`flat_cost`** (batch cost) that wins over the ingredient math.
This powers **custom plans**: on any slot, enter a name + cost + servings (e.g. Domino's,
$25, 6 servings) — it's saved as a reheatable "Custom" recipe with that flat cost and
cooked, so leftovers feed lunches and the cost lands in the weekly total like any cook.
Typing a name into the slot's search box and tapping "Add as written" does the same with
no cost and no leftovers ("in n out"). Custom recipes are never proposed by the AI planner,
never asked about in the last-week review, not voted on, and hidden from the recipe
library. A typed night with nothing left over shows no batch size on the week.

The weekly readout splits spend the way coverage does. A cook's cost is fixed once you
buy for it; assigning its servings to more lunch slots does not add cost, it spreads the
same cost across more meals and lowers cost per meal. That is the interaction: raise a
multiplier and the lunch bar fills while lunch dollars stay modest.

```
dinner spend  = sum over cooks of cost/serving * servings consumed by dinner slots
lunch spend   = sum over cooks of cost/serving * servings consumed by lunch slots
unallocated   = cooked-but-unclaimed servings * cost/serving
```

Weekly budgets (`weekly_dinner_budget`, `weekly_lunch_budget`) live in `app_settings` and
are editable under "Servings, goals and budget" on the week view; the coverage card shows
the week's cost against their sum. Out slots (Costco pizza, eating out) carry no recipe cost. Prices
are entered inline on the grocery list and read server-side with the secret key.

## AI suggestions

Two optional AI features, gated on `ANTHROPIC_API_KEY` (server-only). When unset, the
controls are hidden and the app behaves exactly as before. Model: Claude Sonnet 5.5 (`claude-sonnet-5-5`), effort medium for planning and low for chat.

**The model proposes; the backend verifies.** The model never computes portions or decides
coverage. It returns recipe ids, multipliers, and day placements via structured outputs
(strict JSON schema; Sonnet 5.5 rejects forced tool calls); server code validates every id against the library and rejects anything
malformed, then the existing portion ledger (`computeCoverage`/`computeLedger`) decides
coverage. Nothing an AI produced becomes a real cook event without a tap.

- **Generate Week** (`generateWeek`/`acceptProposals` in `ai-actions.ts`): a "Generate
  plan" button on the week view proposes dinners + multipliers to fill empty dinners and
  close the lunch gap (dinners only: a prep batch has no slot to show in, so the planner
  no longer proposes them and accepting skips any found in an old draft), respecting locked cooks and Friday pizza. Renders as a draft; accept
  all / accept one / regenerate; accepting commits cooks and syncs the lunches.
- **Sunday draft** (`/api/cron/daily`, scheduled in `vercel.json`): Sunday around 8pm
  Pacific, the same planner drafts Monday through Saturday for the Leber household and
  leaves it waiting on the week view, with a banner on Today (and Vote). It is off for
  Mom's household (`SUNDAY_HOUSEHOLDS`), which isn't planning here these days.
  Pizza Friday is a Leber rule only. Monday retries if it
  failed. It's still only a suggestion until accepted. The job runs daily because it also
  keeps Supabase's free tier from pausing. Optional `CRON_SECRET` locks the route to Vercel.
- **Charity's Swap** (`swapSlot`/`applySwap`): a swap control on filled dinner slots (week
  page and vote page) returns 3 alternatives; picking one replaces the slot and re-syncs
  lunches to keep coverage intact.
- **Meal-ideas chat** (`planChat`): a collapsible brainstorm chat on the week view. Given
  the week's open slots + library + preferences, it riffs on freeform prompts ("sirloin's
  on sale, ideas?") with concrete dinner/lunch ideas mapped to open days. Advisory only —
  it doesn't change the plan. Multi-turn, client-side conversation state, plain-text replies.

Engine lives in `src/lib/ai/` (client, context, prompt, validate). Context = plannable
library + last 3 weeks of cook history + current week state, assembled server-side from
Supabase and sent as prompt context. The current suggested plan is saved per household as
JSON in `app_settings` under `week_draft` (`src/lib/week-draft.ts`); chat and swaps are
client-side only. `assignLunches` in `src/lib/week.ts` is the one set of lunch rules, used
by the real lunch sync and by the lunches shown on a suggestion.

## Family food preferences

Use these to filter suggestions and to inform any recipe Claude proposes.

Include: red meat (ground beef, steak, pot roast), chicken, turkey, fish, shrimp, eggs.
Real cheese and butter. Vegetables as sides, in stir-fries, in soups, or mixed in.
Generous healthy fats (olive oil, avocado, nuts, seeds, grass-fed butter).
Mostly whole and minimally processed ingredients. White flour and some white sugar are fine.
Frozen pre-chopped vegetables are welcome as a time saver.
Onions are loved, especially grilled, but grilling them is slow so it can't be weekly.

Exclude, as hard filters not soft preferences:
- Large salads as a main meal
- Greek yogurt
- Cottage cheese
- Ghee
- Heavily processed convenience food
- Leeks, and anything mushroom-heavy (Leber household)

Out of scope for **planning**: breakfast, snacks, desserts, drinks. No slots, no coverage
targets, no grocery generation for them. They exist in the library as labeled recipes only
(see Meal type labels).

Sourdough shows up in the recipe library like any other recipe. Do not build day-before
dependency tracking. Pizza night is usually Costco right now.

## Build order

Ship each phase to Vercel and confirm it works before starting the next. Do not build
ahead.

1. Supabase project, schema migration, seed 3 recipes by hand. Recipe list and detail
   pages. No auth yet.
2. JSON-LD on the recipe detail page. Open it on Tyler's phone, Share to Paprika, confirm
   the import is clean. **If this doesn't work, stop and rethink before building further.**
3. Paprika `.paprikarecipes` importer. Load the real library.
4. Auth: household cookie, admin upgrade.
5. Week view: slots, cook events, multipliers, coverage meters, auto-fill lunches.
6. Grocery list generation.
7. Suggestions, Charity's voting view, the vote token link, Ping Charity message.
8. Photo upload to Supabase Storage. Resize to max 1200px on upload; a 1 GB free tier
   disappears fast if 3 MB phone originals go straight through.
9. Recipe import from URL.

## Constraints and gotchas

- Mobile first. Charity votes on her phone. Tyler reads the week in the kitchen on his
  phone. The desktop layout is secondary.
- Supabase free tier pauses a project after 7 days of no requests. Weekly use sits close
  to that line. If it becomes annoying, add a scheduled ping, not a paid plan.
- Do not add: nutrition tracking, notifications, a native app, or an
  ingredient-substitution engine. (Multi-household support was added deliberately;
  see Households.)
- Tyler prefers no em dashes in any user-facing copy.
