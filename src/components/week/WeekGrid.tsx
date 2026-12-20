"use client";

import { useEffect, useMemo, useRef, useState, useSyncExternalStore, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DndContext,
  MouseSensor,
  TouchSensor,
  closestCenter,
  useSensor,
  useSensors,
  useDraggable,
  useDroppable,
  type DragEndEvent,
  type DragStartEvent,
} from "@dnd-kit/core";
import { MultiplierStepper } from "./MultiplierStepper";
import { pickCook, assignLeftover, setOut, setSauce as setSauceFor, setPacksForLunch, clearSlot, deleteCookEvent, moveSlot, addCustomMeal } from "@/app/week/[start]/actions";
import type { Hue } from "@/lib/hues";
import { DishGlyph, DishThumb } from "@/components/DishArt";
import { dishKind } from "@/lib/dish-kind";
import { hueForRecipe } from "@/lib/hues";
import { Icon } from "@/components/Icon";
import { RecipeFilterBar } from "@/components/RecipeFilterBar";
import { Sheet } from "@/components/Sheet";
import { SwapSheet } from "@/components/week/SwapSheet";
import { EMPTY_FILTERS, filtersActive, matchesFilters, type RecipeFilters } from "@/lib/recipe-filter";
import { minutes } from "@/components/recipe-meta";
import type { MealType } from "@/lib/types";
import { DAYS, dayIndex, dayLabel, earliestLunchIndex, type Day } from "@/lib/week";

export type SlotView = {
  fill: "cook" | "leftover" | "out" | "empty";
  title?: string;
  imageUrl?: string | null;
  hue?: Hue;
  multiplier?: number;
  produced?: number;
  cookEventId?: string;
  recipeId?: string;
  sauce?: string | null;
  fromDay?: string;
  short?: boolean;
  early?: boolean;
  outLabel?: string;
  reheats?: boolean; // the dish's leftovers get packed for lunch
  plain?: boolean; // a typed night, not a recipe: no batch size to change
};
export type DayView = { day: string; label: string; dateLabel: string; isToday?: boolean; isPast?: boolean; dinner: SlotView; lunch: SlotView };
export type PickerCook = { id: string; title: string; day: string; kind: "dinner" | "prep"; available: number; reheats: boolean; hue: Hue };
export type PickerRecipe = {
  id: string;
  title: string;
  meal_types: MealType[];
  isComponent: boolean;
  total_min: number | null;
  kids_like: boolean;
  reheats_well: boolean;
  timesCooked: number;
};
// A dish this household makes often, offered first when adding a dinner.
export type Regular = { id: string; title: string; imageUrl: string | null; note: string };
type Servings = { dinner: number; lunch: number };

// The full recipe list is big, so it's fetched once, the first time a slot's
// sheet opens, and kept for the rest of the visit.
let recipeList: Promise<PickerRecipe[]> | null = null;
let recipeListAt = 0;
const forgetRecipeList = () => { recipeList = null; };
function loadRecipeList(): Promise<PickerRecipe[]> {
  // Refetched after a few minutes so recipes added elsewhere show up.
  if (recipeList && Date.now() - recipeListAt < 5 * 60_000) return recipeList;
  recipeListAt = Date.now();
  recipeList = fetch("/api/recipes")
    .then((r) => {
      if (!r.ok) throw new Error(`recipes ${r.status}`);
      return r.json() as Promise<PickerRecipe[]>;
    })
    .catch((e) => {
      recipeList = null; // try again next time
      throw e;
    });
  return recipeList;
}

const DINNER_OUT = ["Costco pizza", "Domino's", "Champ's", "Out to dinner", "Leftovers"];
const LUNCH_OUT = ["Out to lunch", "Sandwiches", "Grab bag"];

const noSub = () => () => {};

// Start a save and show it on a slot until it lands.
type Run = (at: { day: string; meal: "dinner" | "lunch" }, text: string, fn: () => Promise<unknown>) => void;
type Removed = { day: string; meal: "dinner" | "lunch"; recipeId: string; multiplier: number; title: string };

export function WeekGrid({
  start,
  days,
  cooks,
  regulars,
  servings,
  sauces,
  aiEnabled = false,
  initialPick = null,
}: {
  start: string;
  days: DayView[];
  initialPick?: { day: string; meal: "dinner" | "lunch" } | null;
  cooks: PickerCook[];
  regulars: Regular[];
  servings: Servings;
  sauces: string[];
  aiEnabled?: boolean;
}) {
  const [active, setActive] = useState<{ day: string; meal: "dinner" | "lunch" } | null>(initialPick);
  const [activeMeal, setActiveMeal] = useState<"dinner" | "lunch" | null>(null);
  const [, startMove] = useTransition();
  const router = useRouter();

  // A sheet opened by a link ("?pick=") waits for the browser: it draws into the page body.
  const hydrated = useSyncExternalStore(noSub, () => true, () => false);

  // A tap shows on its slot straight away, while the save is still on its way.
  const [saving, startSave] = useTransition();
  const [busy, setBusy] = useState<{ day: string; meal: "dinner" | "lunch"; text: string } | null>(null);
  const run: Run = (at, text, fn) => {
    setBusy({ ...at, text });
    startSave(async () => { await fn(); });
  };
  const busyAt = (day: string, meal: "dinner" | "lunch") => (saving && busy?.day === day && busy.meal === meal ? busy.text : null);

  // A removed meal can be put back for a few seconds.
  const [undo, setUndo] = useState<Removed | null>(null);
  const undoTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const offerUndo = (r: Removed) => {
    if (undoTimer.current) clearTimeout(undoTimer.current);
    setUndo(r);
    undoTimer.current = setTimeout(() => setUndo(null), 8000);
  };
  const doUndo = () => {
    if (!undo) return;
    const r = undo;
    setUndo(null);
    run(r, `Putting back ${r.title}`, () => pickCook(start, r.day as Day, r.meal, r.recipeId, r.multiplier));
  };
  const closeSheet = () => {
    setActive(null);
    // arrived by a "pick this slot" link: don't reopen the sheet on reload
    if (initialPick) window.history.replaceState(null, "", window.location.pathname);
  };
  // Mouse and touch separately: on a phone, dragging takes a short hold so a
  // swipe always scrolls.
  const sensors = useSensors(
    useSensor(MouseSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  );

  const activeDay = active ? days.find((d) => d.day === active.day) : undefined;
  const activeView = active && activeDay ? activeDay[active.meal] : undefined;

  const onDragStart = (e: DragStartEvent) =>
    setActiveMeal((e.active.data.current as { meal?: "dinner" | "lunch" })?.meal ?? null);
  const onDragEnd = (e: DragEndEvent) => {
    setActiveMeal(null);
    const from = e.active.data.current as { day: Day; meal: "dinner" | "lunch" } | undefined;
    const to = e.over?.data.current as { day: Day; meal: "dinner" | "lunch" } | undefined;
    if (!from || !to || from.meal !== to.meal || from.day === to.day) return;
    startMove(async () => {
      await moveSlot(start, from, to);
      router.refresh();
    });
  };
  const moveTo = (from: { day: string; meal: "dinner" | "lunch" }, toDay: Day, title: string) =>
    run({ day: toDay, meal: from.meal }, `Moving ${title}`, async () => {
      await moveSlot(start, { day: from.day as Day, meal: from.meal }, { day: toDay, meal: from.meal });
      router.refresh();
    });

  return (
    <>
      <DndContext id="week-grid" sensors={sensors} collisionDetection={closestCenter} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveMeal(null)}>
        <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-7 lg:gap-2.5">
          {days.map((d) => (
            <section key={d.day} className={`card p-2.5 ${d.isToday ? "!border-go" : ""} ${d.isPast ? "opacity-70" : ""}`}>
              <div className="flex items-baseline justify-between gap-1.5 px-1.5 pb-2 pt-0.5">
                <h3 className="font-display text-base font-bold tracking-tight lg:text-[0.9375rem]">
                  {/* seven narrow columns: the short name, so the date always fits */}
                  <span className="lg:max-xl:hidden">{d.label}</span>
                  <span className="hidden lg:max-xl:inline" aria-hidden>{d.label.slice(0, 3)}</span>
                </h3>
                <span className={`whitespace-nowrap text-xs lg:max-xl:text-[0.6875rem] ${d.isToday ? "font-semibold text-go" : "text-ink2"}`}>{d.isToday ? "Today" : d.dateLabel}</span>
              </div>
              <div className="flex flex-col gap-1.5">
                {(["lunch", "dinner"] as const).map((meal) => (
                  <SlotCell key={meal} start={start} day={d.day} dayName={d.label} meal={meal} view={d[meal]} busy={busyAt(d.day, meal)} activeMeal={activeMeal} onOpen={() => setActive({ day: d.day, meal })} />
                ))}
              </div>
            </section>
          ))}
        </div>
      </DndContext>

      {hydrated && active && activeView && (
        <PickerSheet
          start={start}
          day={active.day}
          meal={active.meal}
          view={activeView}
          cooks={cooks}
          regulars={regulars}
          servings={servings}
          sauces={sauces}
          aiEnabled={aiEnabled}
          run={run}
          onRemoved={offerUndo}
          onMove={(toDay, title) => moveTo(active, toDay, title)}
          onClose={closeSheet}
        />
      )}

      {undo && (
        <div role="status" className="fixed inset-x-0 bottom-[calc(4.75rem+env(safe-area-inset-bottom))] z-40 flex justify-center px-4 lg:bottom-6">
          <div className="flex max-w-md items-center gap-3 rounded-2xl bg-ink py-2 pl-4 pr-2 text-sm text-paper shadow-[var(--shadow)]">
            <span className="min-w-0 truncate">Removed {undo.title}</span>
            <button type="button" onClick={doUndo} className="shrink-0 rounded-xl px-3 py-2 font-semibold underline underline-offset-2">Undo</button>
          </div>
        </div>
      )}
    </>
  );
}

// Wraps a Slot to make it draggable (when filled) and a drop target. Same-meal
// drops only: the other meal's slots are disabled while dragging.
function SlotCell({
  activeMeal,
  ...props
}: {
  start: string;
  day: string;
  dayName: string;
  meal: "dinner" | "lunch";
  view: SlotView;
  busy: string | null;
  onOpen: () => void;
  activeMeal: "dinner" | "lunch" | null;
}) {
  const { day, meal, view } = props;
  const draggable = view.fill !== "empty";
  const drag = useDraggable({ id: `drag:${day}:${meal}`, data: { day, meal }, disabled: !draggable });
  const drop = useDroppable({ id: `drop:${day}:${meal}`, data: { day, meal }, disabled: activeMeal !== null && activeMeal !== meal });
  const setRefs = (el: HTMLElement | null) => {
    drag.setNodeRef(el);
    drop.setNodeRef(el);
  };
  return (
    <div
      ref={setRefs}
      style={drag.transform ? { transform: `translate(${drag.transform.x}px, ${drag.transform.y}px)` } : undefined}
      className={`relative rounded-xl ${drag.isDragging ? "z-20 scale-[1.02] opacity-90 shadow-lg" : ""} ${drop.isOver && !drag.isDragging ? "outline outline-2 outline-go" : ""}`}
      {...(draggable ? drag.listeners : {})}
    >
      <Slot {...props} />
    </div>
  );
}

// One meal. A row on phones; on wide screens the photo sits on top. The whole
// thing opens the slot's sheet; the batch stepper stays directly tappable.
// Meals that share a cook share its color: the bar marks the cook, and the
// lunches riding on it are tinted.
function Slot({
  start,
  dayName,
  meal,
  view,
  busy,
  onOpen,
}: {
  start: string;
  dayName: string;
  meal: "dinner" | "lunch";
  view: SlotView;
  busy: string | null;
  onOpen: () => void;
}) {
  const label = meal === "dinner" ? "Dinner" : "Lunch";

  // A change is on its way to this slot: say so here, where the eye already is.
  if (busy) {
    return (
      <div role="status" className="flex min-h-11 w-full animate-pulse items-center gap-2 rounded-xl bg-rule2 px-3 py-2.5 text-sm text-ink2 lg:min-h-16">
        <span className="line-clamp-2 min-w-0">{busy}…</span>
      </div>
    );
  }

  if (view.fill === "empty") {
    return (
      <button
        type="button"
        onClick={onOpen}
        aria-label={`Add ${dayName} ${meal}`}
        className="flex min-h-11 w-full items-center gap-2 rounded-xl border border-dashed border-rule px-3 text-sm font-medium text-ink2 transition-colors hover:border-ink2 hover:text-ink lg:min-h-16 lg:justify-center lg:px-1"
      >
        <Icon name="plus" size={16} />
        {label}
      </button>
    );
  }

  if (view.fill === "out") {
    return (
      <button
        type="button"
        onClick={onOpen}
        className="flex min-h-11 w-full items-center gap-2 rounded-xl bg-rule2 px-3 py-2.5 text-left transition-colors hover:bg-rule lg:flex-col lg:items-start lg:gap-0.5"
      >
        {/* In the week's columns, a night out gets a picture like its neighbors. */}
        <span aria-hidden className="mb-1.5 hidden aspect-[4/3] w-full items-center justify-center rounded-lg bg-paper/60 text-ink2 lg:flex">
          <DishGlyph kind={dishKind(view.outLabel || "")} fill="var(--ink2)" />
        </span>
        <span className="label w-12 shrink-0">{label}</span>
        <span className="text-sm font-medium">{view.outLabel || "Out"}</span>
      </button>
    );
  }

  const cook = view.fill === "cook";
  const warn = !cook && (view.early || view.short);
  return (
    <div className="group relative overflow-hidden rounded-xl" style={{ background: cook ? undefined : view.hue?.soft }}>
      <button type="button" onClick={onOpen} aria-label={`${dayName} ${meal}: ${view.title}`} className="absolute inset-0 z-0 rounded-xl transition-colors hover:bg-ink/[0.04]" />
      <div className={`pointer-events-none relative flex gap-3 pl-3.5 lg:flex-col lg:gap-2 lg:pl-2.5 ${cook ? "py-1" : "py-2 pr-2"}`}>
        <span aria-hidden className="absolute inset-y-1 left-0.5 w-1 rounded-full" style={{ background: view.hue?.bg }} />
        {view.hue && (
          <DishThumb
            imageUrl={view.imageUrl}
            title={view.title ?? "?"}
            hue={view.hue}
            className={cook ? "h-[4.5rem] w-[4.5rem] lg:h-auto lg:w-full lg:aspect-[4/3]" : "h-11 w-11 lg:hidden"}
          />
        )}
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-xs text-ink2">{cook ? label : `${label}, leftovers`}</span>
          <span className="line-clamp-2 text-[0.9375rem] font-semibold leading-snug lg:line-clamp-3 lg:text-sm">{view.title}</span>
          {cook ? (
            <div className="mt-auto flex items-center justify-between gap-2 pt-1 lg:flex-col lg:items-start">
              <span className="text-xs text-ink2">{view.produced ? `Makes ${view.produced}` : ""}</span>
              <span className="pointer-events-auto" onMouseDown={(e) => e.stopPropagation()} onTouchStart={(e) => e.stopPropagation()}>
                {view.cookEventId && !view.plain && <MultiplierStepper start={start} cookEventId={view.cookEventId} value={view.multiplier ?? 1} />}
              </span>
            </div>
          ) : (
            <span className="mt-0.5 text-xs" style={{ color: warn ? "var(--clay-bg)" : view.hue?.text }}>
              {view.early
                ? `Cooked ${view.fromDay}, so it's not made yet`
                : view.short
                  ? "Not enough cooked"
                  : [view.fromDay === "prep" ? "From a prep batch" : `From ${view.fromDay}`, view.sauce].filter(Boolean).join(", ")}
            </span>
          )}
        </div>
      </div>
    </div>
  );
}

function PickerSheet({
  start,
  day,
  meal,
  view,
  cooks,
  regulars,
  servings,
  sauces,
  aiEnabled,
  run,
  onRemoved,
  onMove,
  onClose,
}: {
  start: string;
  day: string;
  meal: "dinner" | "lunch";
  view: SlotView;
  cooks: PickerCook[];
  regulars: Regular[];
  servings: Servings;
  sauces: string[];
  aiEnabled: boolean;
  run: Run;
  onRemoved: (r: Removed) => void;
  onMove: (toDay: Day, title: string) => void;
  onClose: () => void;
}) {
  const here = { day, meal };
  const filled = view.fill !== "empty";
  // Opening +dinner / +lunch pre-selects that meal filter; the cook can widen it.
  const home = useMemo<RecipeFilters>(() => ({ ...EMPTY_FILTERS, meals: [meal] }), [meal]);
  const [filters, setFilters] = useState<RecipeFilters>(home);
  const [recipes, setRecipes] = useState<PickerRecipe[] | null>(null);
  const [failed, setFailed] = useState(false);
  const [sauce, setSauce] = useState("");
  const [cName, setCName] = useState("");
  const [cCost, setCCost] = useState("");
  const [cServ, setCServ] = useState(String(servings[meal]));

  useEffect(() => {
    let alive = true;
    loadRecipeList().then((list) => alive && setRecipes(list), () => alive && setFailed(true));
    return () => { alive = false; };
  }, []);

  // Untouched filters: show the shortcuts. Once you search or filter, show results.
  const searching = filtersActive({ ...filters, meals: [] }) || filters.meals.length !== 1 || filters.meals[0] !== meal;
  const typed = filters.q.trim();

  // What you've made before comes first; the rest stay A to Z.
  // Typing a name looks across every meal type (waffles for dinner is allowed),
  // with this meal's dishes ahead of the rest.
  const matches = useMemo(() => {
    const scope = filters.q.trim() ? { ...filters, meals: [] } : filters;
    const fits = (r: PickerRecipe) => (r.meal_types.length === 0 || r.meal_types.includes(meal) ? 1 : 0);
    return (recipes ?? [])
      .filter((r) => matchesFilters(r, scope, { untaggedAlways: true }))
      .sort((a, b) => b.timesCooked - a.timesCooked || fits(b) - fits(a));
  }, [recipes, filters, meal]);
  const list = matches.slice(0, 60);
  const exact = typed && matches.some((r) => r.title.trim().toLowerCase() === typed.toLowerCase());

  // Anything typed can go on the week as written ("in n out", "leftover night").
  const addTyped = (name: string, cost: number | null, serves: number) => {
    forgetRecipeList(); // it's saved to the library, so the cached list is stale
    run(here, `Adding ${name}`, () => addCustomMeal(start, day as never, meal, name, cost, serves));
    onClose();
  };
  const doCustom = () => {
    if (cName.trim()) addTyped(cName.trim(), parseFloat(cCost) || 0, parseInt(cServ) || 1);
  };

  // Only offer leftovers from cooks already made by this lunch day.
  const dayIdx = dayIndex(day as Day);
  const leftoverPool = cooks.filter(
    (c) =>
      c.available >= servings.lunch &&
      c.reheats &&
      earliestLunchIndex({ day: (c.day || null) as Day | null, kind: c.kind }) <= dayIdx,
  );

  const doCook = (recipeId: string, title: string) => {
    run(here, `Adding ${title}`, () => pickCook(start, day as never, meal, recipeId));
    onClose();
  };
  const doLeftover = (cookEventId: string, title: string) => {
    const fd = new FormData();
    fd.set("start", start);
    fd.set("day", day);
    fd.set("meal", meal);
    fd.set("cookEventId", cookEventId);
    if (meal === "lunch" && sauce) fd.set("sauce", sauce);
    run(here, `Adding ${title}`, () => assignLeftover(fd));
    onClose();
  };
  const doOut = (labelText: string) => {
    const fd = new FormData();
    fd.set("start", start);
    fd.set("day", day);
    fd.set("meal", meal);
    fd.set("label", labelText);
    run(here, `Adding ${labelText}`, () => setOut(fd));
    onClose();
  };
  // Clearing a cook removes the cook itself (and the lunches riding on it);
  // clearing a leftover or a night out just empties the slot.
  const doClear = () => {
    if (view.fill === "cook" && view.cookEventId) {
      run(here, "Removing", () => deleteCookEvent(start, view.cookEventId!));
      if (view.recipeId) onRemoved({ day, meal, recipeId: view.recipeId, multiplier: view.multiplier ?? 1, title: view.title ?? "it" });
    } else run(here, "Removing", () => clearSlot(start, day as never, meal));
    onClose();
  };

  const dayName = dayLabel(day as Day);
  const extras = `Servings beyond ${meal === "dinner" ? "that dinner" : "this lunch"} become leftovers for lunches.`;

  const results = (
    <>
      <ul className="divide-y divide-rule2">
        {list.map((r) => {
          const meta = [
            r.total_min != null ? minutes(r.total_min) : null,
            r.timesCooked ? `made ${r.timesCooked === 1 ? "once" : `${r.timesCooked} times`}` : null,
            // nearly everything reheats, so only the exception is worth a word
            meal === "dinner" && !r.reheats_well ? "no leftovers for lunch" : null,
            r.isComponent ? "prep batch" : null,
            r.meal_types.length === 0 ? "needs a label" : null,
          ].filter(Boolean).join(", ");
          return (
            <li key={r.id}>
              <button type="button" onClick={() => doCook(r.id, r.title)} className="flex w-full items-center justify-between gap-3 py-3 text-left hover:text-go">
                <span className="min-w-0">
                  <span className="block font-medium leading-snug">{r.title}</span>
                  {meta && <span className="text-sm text-ink2">{meta}</span>}
                </span>
                <Icon name="plus" className="text-ink2" />
              </button>
            </li>
          );
        })}
        {typed && !exact && recipes && (
          <li>
            <button type="button" onClick={() => addTyped(typed, null, servings[meal])} className="flex w-full items-center justify-between gap-3 py-3 text-left hover:text-go">
              <span className="min-w-0">
                <span className="block font-medium leading-snug">Add &ldquo;{typed}&rdquo; as written</span>
                <span className="text-sm text-ink2">For a night that isn&apos;t a recipe</span>
              </span>
              <Icon name="plus" className="text-ink2" />
            </button>
          </li>
        )}
      </ul>
      {!recipes && !failed && <div className="flex flex-col gap-3 pt-2" aria-busy="true" aria-label="Loading recipes">{[0, 1, 2, 3].map((i) => <div key={i} className="skeleton h-12" />)}</div>}
      {failed && <p role="alert" className="pt-2 text-sm text-clay">The recipe list didn&apos;t load. Close this and try again.</p>}
      {recipes && list.length === 0 && !typed && <p className="pt-2 text-sm text-ink2">No recipes match. Try clearing a filter.</p>}
      {matches.length > 60 && <p className="pt-3 text-sm text-ink2">Showing 60 of {matches.length.toLocaleString("en-US")}. Search to narrow it down.</p>}
    </>
  );

  return (
    <Sheet title={`${dayName} ${meal}`} subtitle={filled ? (view.title ?? view.outLabel) : undefined} onClose={onClose} tall>
      <div className="flex flex-col gap-7 p-5">
        {filled && (
          <div className="flex flex-wrap gap-2">
            {view.recipeId && (
              <Link href={`/recipes/${view.recipeId}`} className="btn">
                <Icon name="recipes" size={18} /> View recipe
              </Link>
            )}
            {aiEnabled && meal === "dinner" && view.fill !== "out" && (
              <SwapSheet start={start} day={day as Day} meal="dinner" onDone={onClose} className="btn">
                <Icon name="swap" size={18} /> Swap it
              </SwapSheet>
            )}
            <button type="button" onClick={doClear} className="btn text-clay">
              <Icon name="close" size={18} /> Remove
            </button>
          </div>
        )}

        {view.fill === "leftover" && meal === "lunch" && (
          <section>
            <h3 className="section-title">Sauce</h3>
            <p className="mt-1 text-sm text-ink2">A different sauce keeps the same batch from feeling like the same lunch.</p>
            <div className="mt-3 flex flex-wrap gap-2">
              {sauces.map((s) => {
                const on = (view.sauce ?? "").toLowerCase() === s.toLowerCase();
                return (
                  <button
                    key={s}
                    type="button"
                    aria-pressed={on}
                    onClick={() => { run(here, "Saving the sauce", () => setSauceFor(start, day as Day, on ? "" : s)); onClose(); }}
                    className="chip"
                  >
                    {s[0].toUpperCase() + s.slice(1)}
                  </button>
                );
              })}
            </div>
          </section>
        )}

        {meal === "lunch" && (
          <section>
            <h3 className="section-title">{filled ? "Use other leftovers" : "Use leftovers"}</h3>
            {leftoverPool.length === 0 ? (
              <p className="mt-1.5 text-sm text-ink2">Nothing spare by {dayName}. A bigger batch of an earlier dinner would cover it.</p>
            ) : (
              <>
                <label className="mt-2.5 flex items-center gap-3">
                  <span className="label">Sauce</span>
                  <select value={sauce} onChange={(e) => setSauce(e.target.value)} className="field !w-auto">
                    <option value="">None</option>
                    {sauces.map((s) => <option key={s} value={s}>{s[0].toUpperCase() + s.slice(1)}</option>)}
                  </select>
                </label>
                <div className="mt-2.5 flex flex-col gap-2">
                  {leftoverPool.map((c) => (
                    <button type="button" key={c.id} onClick={() => doLeftover(c.id, c.title)} className="relative rounded-xl py-2.5 pl-5 pr-3 text-left" style={{ background: c.hue.soft }}>
                      <span aria-hidden className="absolute inset-y-1.5 left-1.5 w-1 rounded-full" style={{ background: c.hue.bg }} />
                      <span className="block font-semibold leading-snug">{c.title}</span>
                      <span className="text-sm" style={{ color: c.hue.text }}>{c.available} servings free</span>
                    </button>
                  ))}
                </div>
              </>
            )}
          </section>
        )}

        {view.fill === "cook" && meal === "dinner" && !view.plain && view.recipeId && (
          <section>
            <button
              type="button"
              role="switch"
              aria-checked={!!view.reheats}
              onClick={() => { run(here, "Saving", () => setPacksForLunch(start, view.recipeId!, !view.reheats)); onClose(); }}
              className="flex w-full items-center justify-between gap-4 text-left"
            >
              <span className="min-w-0">
                <span className="block font-medium">Leftovers go to lunches</span>
                <span className="block text-sm text-ink2">{view.reheats ? "Spare servings fill lunch days." : "Off: this one doesn't reheat well, so lunches skip it."}</span>
              </span>
              <span aria-hidden className={`relative h-7 w-12 shrink-0 rounded-full transition-colors ${view.reheats ? "bg-go" : "bg-rule"}`}>
                <span className={`absolute top-1 h-5 w-5 rounded-full bg-paper transition-[left] ${view.reheats ? "left-6" : "left-1"}`} />
              </span>
            </button>
          </section>
        )}

        {filled && (
          <section>
            <h3 className="section-title">Move to</h3>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {DAYS.filter((d) => d !== day).map((d) => (
                <button type="button" key={d} onClick={() => { onMove(d, view.title ?? view.outLabel ?? "it"); onClose(); }} className="chip">
                  {dayLabel(d).slice(0, 3)}
                </button>
              ))}
            </div>
          </section>
        )}

        <section>
          {filled && <h3 className="section-title mb-2.5">Change it to</h3>}
          <RecipeFilterBar filters={filters} onChange={setFilters} home={home} hideMeals placeholder={`Search, or type what you're having`} />
          {searching && <div className="mt-2">{results}</div>}
        </section>

        {!searching && meal === "dinner" && regulars.length > 0 && (
          <section>
            <h3 className="section-title">Your regulars</h3>
            <ul className="mt-1.5">
              {regulars.map((r) => (
                <li key={r.id}>
                  <button type="button" onClick={() => doCook(r.id, r.title)} className="flex w-full items-center gap-3 rounded-xl py-1.5 text-left hover:text-go">
                    <DishThumb imageUrl={r.imageUrl} title={r.title} hue={hueForRecipe(r.id)} className="h-12 w-12" />
                    <span className="min-w-0 flex-1">
                      <span className="line-clamp-1 font-medium leading-snug">{r.title}</span>
                      <span className="text-sm text-ink2">{r.note}</span>
                    </span>
                    <Icon name="plus" className="text-ink2" />
                  </button>
                </li>
              ))}
            </ul>
          </section>
        )}

        {!searching && (
          <section>
            <h3 className="section-title">Not cooking</h3>
            <div className="mt-2.5 flex flex-wrap gap-2">
              {(meal === "dinner" ? DINNER_OUT : LUNCH_OUT).map((x) => (
                <button type="button" key={x} onClick={() => doOut(x)} className="chip">{x}</button>
              ))}
            </div>
            <details className="mt-3">
              <summary className="link inline-block cursor-pointer list-none text-sm">Something else, with a cost</summary>
              <div className="mt-3 grid grid-cols-2 gap-2">
                <input
                  value={cName}
                  onChange={(e) => setCName(e.target.value)}
                  onKeyDown={(e) => e.key === "Enter" && doCustom()}
                  placeholder="What is it?"
                  aria-label="Name"
                  className="field col-span-2"
                />
                <label className="flex items-center gap-2 text-sm text-ink2">
                  Cost $
                  <input value={cCost} onChange={(e) => setCCost(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="25" className="field" />
                </label>
                <label className="flex items-center gap-2 text-sm text-ink2">
                  Servings
                  <input value={cServ} onChange={(e) => setCServ(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" className="field" />
                </label>
                <button type="button" onClick={doCustom} disabled={!cName.trim()} className="btn btn-primary col-span-2">Add it</button>
              </div>
              <p className="mt-2 text-xs text-ink2">{extras}</p>
            </details>
          </section>
        )}

        {!searching && (
          <section>
            <h3 className="section-title">All {meal} recipes</h3>
            <div className="mt-1">{results}</div>
          </section>
        )}
      </div>
    </Sheet>
  );
}
