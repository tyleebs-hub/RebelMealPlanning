"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import {
  DndContext,
  PointerSensor,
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
import { pickCook, assignLeftover, setOut, clearSlot, deleteCookEvent, moveSlot, addCustomMeal } from "@/app/week/[start]/actions";
import type { Hue } from "@/lib/hues";
import { RecipeFilterBar } from "@/components/RecipeFilterBar";
import { SwapSheet } from "@/components/week/SwapSheet";
import { EMPTY_FILTERS, matchesFilters, type RecipeFilters } from "@/lib/recipe-filter";
import type { MealType } from "@/lib/types";
import { dayIndex, earliestLunchIndex, type Day } from "@/lib/week";

export type SlotView = {
  fill: "cook" | "leftover" | "out" | "empty";
  title?: string;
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
};
export type DayView = { day: string; label: string; dateLabel: string; dinner: SlotView; lunch: SlotView };
export type PickerCook = { id: string; title: string; day: string; kind: "dinner" | "prep"; available: number; reheats: boolean; hue: Hue };
export type PickerRecipe = {
  id: string;
  title: string;
  meal_types: MealType[];
  isComponent: boolean;
  active_min: number | null;
  total_min: number | null;
  kids_like: boolean;
  reheats_well: boolean;
};

const EYEBROW = "font-mono text-[10px] uppercase tracking-[0.14em] text-[var(--ink2)]";
const DINNER_OUT = ["Costco pizza", "Domino's", "Champ's", "Out to dinner", "Leftovers"];
const LUNCH_OUT = ["Out to lunch", "Sandwiches", "Grab bag"];

export function WeekGrid({
  start,
  days,
  cooks,
  recipes,
  sauces,
  aiEnabled = false,
}: {
  start: string;
  days: DayView[];
  cooks: PickerCook[];
  recipes: PickerRecipe[];
  sauces: string[];
  aiEnabled?: boolean;
}) {
  const [active, setActive] = useState<{ day: string; meal: "dinner" | "lunch" } | null>(null);
  const [activeMeal, setActiveMeal] = useState<"dinner" | "lunch" | null>(null);
  const [, startMove] = useTransition();
  const router = useRouter();
  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 8 } }),
    useSensor(TouchSensor, { activationConstraint: { delay: 220, tolerance: 8 } }),
  );

  const activeView = active
    ? active.meal === "dinner"
      ? days.find((d) => d.day === active.day)?.dinner
      : days.find((d) => d.day === active.day)?.lunch
    : undefined;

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

  return (
    <>
      <DndContext id="week-grid" sensors={sensors} collisionDetection={closestCenter} onDragStart={onDragStart} onDragEnd={onDragEnd} onDragCancel={() => setActiveMeal(null)}>
      <div className="mt-3 grid grid-cols-1 gap-3 sm:grid-cols-2 lg:grid-cols-7">
        {days.map((d) => (
          <div key={d.day} className="rounded-xl border border-[var(--rule)] bg-[var(--card)] p-3">
            <div className="flex items-baseline justify-between">
              <span className="font-display text-[15px]">{d.label}</span>
              <span className={`font-mono ${EYEBROW}`}>{d.dateLabel}</span>
            </div>
            <div className="mt-2.5 flex flex-col gap-2.5">
              <SlotCell start={start} day={d.day} meal="lunch" view={d.lunch} aiEnabled={aiEnabled} activeMeal={activeMeal} onOpen={() => setActive({ day: d.day, meal: "lunch" })} />
              <SlotCell start={start} day={d.day} meal="dinner" view={d.dinner} aiEnabled={aiEnabled} activeMeal={activeMeal} onOpen={() => setActive({ day: d.day, meal: "dinner" })} />
            </div>
          </div>
        ))}
      </div>
      </DndContext>

      {active && (
        <PickerSheet
          start={start}
          day={active.day}
          meal={active.meal}
          filled={activeView ? activeView.fill !== "empty" : false}
          currentRecipeId={activeView?.recipeId}
          cooks={cooks}
          recipes={recipes}
          sauces={sauces}
          onClose={() => setActive(null)}
        />
      )}
    </>
  );
}

// Wraps a Slot to make it draggable (when filled) and a drop target. Same-meal
// drops only — the other row's slots are disabled while dragging.
function SlotCell({
  activeMeal,
  ...props
}: {
  start: string;
  day: string;
  meal: "dinner" | "lunch";
  view: SlotView;
  onOpen: () => void;
  aiEnabled: boolean;
  activeMeal: "dinner" | "lunch" | null;
}) {
  const { day, meal, view } = props;
  const draggable = view.fill !== "empty";
  const drag = useDraggable({ id: `drag:${day}:${meal}`, data: { day, meal }, disabled: !draggable });
  const drop = useDroppable({ id: `drop:${day}:${meal}`, data: { day, meal }, disabled: activeMeal !== null && activeMeal !== meal });
  const style = drag.transform
    ? { transform: `translate(${drag.transform.x}px, ${drag.transform.y}px)` }
    : undefined;
  const setRefs = (el: HTMLElement | null) => {
    drag.setNodeRef(el);
    drop.setNodeRef(el);
  };
  return (
    <div
      ref={setRefs}
      style={style}
      className={`relative rounded-lg transition-shadow ${drag.isDragging ? "z-50 opacity-60" : ""} ${drop.isOver && !drag.isDragging ? "outline outline-2 outline-offset-1 outline-[var(--go)]" : ""} ${draggable ? "cursor-grab active:cursor-grabbing" : ""}`}
      {...(draggable ? { ...drag.attributes, ...drag.listeners } : {})}
    >
      <Slot {...props} />
    </div>
  );
}

function Slot({
  start,
  day,
  meal,
  view,
  onOpen,
  aiEnabled,
}: {
  start: string;
  day: string;
  meal: "dinner" | "lunch";
  view: SlotView;
  onOpen: () => void;
  aiEnabled: boolean;
}) {
  const label = meal === "dinner" ? "Dinner" : "Lunch";
  // Fixed heights per meal so dinner rows and lunch rows align across all days.
  const H = meal === "dinner" ? "h-[168px]" : "h-[128px]";
  const [, startT] = useTransition();
  // AI swap on filled dinner slots (icon button, left of the clear button).
  const swapBtn =
    aiEnabled && meal === "dinner" ? (
      <SwapSheet
        start={start}
        day={day as Day}
        meal="dinner"
        label="⇄"
        className="absolute right-8 top-1.5 flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink2)] hover:bg-[var(--rule2)] hover:text-[var(--ink)]"
      />
    ) : null;
  const clear = (e: React.MouseEvent) => {
    e.stopPropagation();
    // Clearing a cook removes the cook event (and its dependent leftovers);
    // clearing a leftover/out just empties the slot.
    if (view.fill === "cook" && view.cookEventId) {
      startT(() => deleteCookEvent(start, view.cookEventId!));
    } else {
      startT(() => clearSlot(start, day as never, meal));
    }
  };

  if (view.fill === "empty") {
    return (
      <button
        onClick={onOpen}
        className={`flex ${H} w-full flex-col items-center justify-center rounded-lg border border-dashed border-[var(--rule)] text-sm font-medium text-[var(--ink2)] hover:border-[var(--ink2)] hover:text-[var(--ink)]`}
      >
        + {label}
      </button>
    );
  }

  if (view.fill === "out") {
    return (
      <div onClick={onOpen} className={`relative ${H} cursor-pointer overflow-hidden rounded-lg border border-dashed border-[var(--rule)] px-3 py-2`}>
        <div className={EYEBROW}>{label}</div>
        <div className="mt-1 line-clamp-3 text-sm text-[var(--ink2)]">{view.outLabel || "Out"}</div>
        <ClearBtn onClick={clear} />
      </div>
    );
  }

  if (view.fill === "leftover") {
    return (
      <div
        onClick={onOpen}
        className={`relative ${H} flex cursor-pointer flex-col overflow-hidden rounded-lg border border-[var(--rule)] px-3 py-2`}
        style={{ borderLeftColor: view.hue?.bg, borderLeftWidth: 4, background: view.hue?.soft }}
      >
        <div className={EYEBROW}>{label} · leftover</div>
        <div className="mt-0.5 line-clamp-2 text-sm font-semibold leading-tight">{view.title}</div>
        <div className="mt-auto line-clamp-2 font-mono text-[11px]" style={{ color: view.short || view.early ? "var(--clay-bg)" : view.hue?.text }}>
          {view.early
            ? `⚠ cooked ${view.fromDay} — not made yet`
            : view.short
              ? "not enough cooked"
              : `from ${view.fromDay} · 2 portions${view.sauce ? ` · ${view.sauce}` : ""}`}
        </div>
        {swapBtn}
        <ClearBtn onClick={clear} />
      </div>
    );
  }

  // cook
  return (
    <div
      onClick={onOpen}
      className={`relative ${H} flex cursor-pointer flex-col overflow-hidden rounded-lg border border-[var(--rule)] bg-[var(--card)] px-3 py-2`}
      style={{ borderLeftColor: view.hue?.bg, borderLeftWidth: 4 }}
    >
      <div className={EYEBROW}>{label} · cook</div>
      <div className="mt-0.5 line-clamp-2 text-sm font-semibold leading-tight">{view.title}</div>
      <div className="font-mono text-[11px]" style={{ color: view.hue?.text }}>{view.produced} servings</div>
      <div className="mt-auto pt-1" onClick={(e) => e.stopPropagation()} onPointerDown={(e) => e.stopPropagation()}>
        {view.cookEventId && <MultiplierStepper start={start} cookEventId={view.cookEventId} value={view.multiplier ?? 1} />}
      </div>
      {swapBtn}
      <ClearBtn onClick={clear} />
    </div>
  );
}

function ClearBtn({ onClick }: { onClick: (e: React.MouseEvent) => void }) {
  return (
    <button
      onClick={onClick}
      onPointerDown={(e) => e.stopPropagation()}
      aria-label="Clear slot"
      className="absolute right-1.5 top-1.5 flex h-6 w-6 items-center justify-center rounded-md text-[var(--ink2)] hover:bg-[var(--rule2)] hover:text-[var(--clay-bg)]"
    >
      ✕
    </button>
  );
}

function PickerSheet({
  start,
  day,
  meal,
  filled,
  currentRecipeId,
  cooks,
  recipes,
  sauces,
  onClose,
}: {
  start: string;
  day: string;
  meal: "dinner" | "lunch";
  filled: boolean;
  currentRecipeId?: string;
  cooks: PickerCook[];
  recipes: PickerRecipe[];
  sauces: string[];
  onClose: () => void;
}) {
  // Opening +dinner / +lunch pre-selects that meal filter; the cook can widen it.
  const [filters, setFilters] = useState<RecipeFilters>({ ...EMPTY_FILTERS, meals: [meal] });
  const [sauce, setSauce] = useState("");
  const [cName, setCName] = useState("");
  const [cCost, setCCost] = useState("");
  const [cServ, setCServ] = useState(meal === "dinner" ? "4" : "2");
  const [, startT] = useTransition();

  const doCustom = () => {
    if (!cName.trim()) return;
    startT(() => addCustomMeal(start, day as never, meal, cName.trim(), parseFloat(cCost) || 0, parseInt(cServ) || 1));
    onClose();
  };

  const list = useMemo(
    () =>
      recipes.filter((r) => matchesFilters(r, filters, { untaggedAlways: true })).slice(0, 60),
    [recipes, filters],
  );

  // Only offer leftovers from cooks already made by this lunch day.
  const dayIdx = dayIndex(day as Day);
  const leftoverPool = cooks.filter(
    (c) =>
      c.available >= 2 &&
      c.reheats &&
      earliestLunchIndex({ day: (c.day || null) as Day | null, kind: c.kind }) <= dayIdx,
  );

  const doCook = (recipeId: string) => {
    startT(() => pickCook(start, day as never, meal, recipeId));
    onClose();
  };
  const doLeftover = (cookEventId: string) => {
    const fd = new FormData();
    fd.set("start", start);
    fd.set("day", day);
    fd.set("meal", meal);
    fd.set("cookEventId", cookEventId);
    if (meal === "lunch" && sauce) fd.set("sauce", sauce);
    startT(() => assignLeftover(fd));
    onClose();
  };
  const doOut = (labelText: string) => {
    const fd = new FormData();
    fd.set("start", start);
    fd.set("day", day);
    fd.set("meal", meal);
    fd.set("label", labelText);
    startT(() => setOut(fd));
    onClose();
  };
  const doClear = () => {
    startT(() => clearSlot(start, day as never, meal));
    onClose();
  };

  const btn = "rounded-lg border border-[var(--rule)] bg-[var(--card)] px-3 py-2 text-sm hover:border-[var(--ink2)]";

  return (
    <div
      className="fixed inset-0 z-40 flex items-end justify-center bg-[rgba(18,26,22,0.42)] p-0 backdrop-blur-[1px] sm:items-center sm:p-6"
      onClick={onClose}
    >
      <div
        className="max-h-[85vh] w-full max-w-lg overflow-y-auto rounded-t-2xl border border-[var(--rule)] bg-[var(--card)] sm:rounded-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="sticky top-0 flex items-center justify-between gap-2 border-b border-[var(--rule)] bg-[var(--card)] px-4 py-3">
          <span className="font-display text-base capitalize">Fill {day} {meal}</span>
          <div className="flex shrink-0 items-center gap-2">
            {currentRecipeId && (
              <Link href={`/recipes/${currentRecipeId}`} className={`${btn} px-2 py-1`}>
                View recipe →
              </Link>
            )}
            <button onClick={onClose} className={`${btn} px-2 py-1`}>Close</button>
          </div>
        </div>

        <div className="flex flex-col gap-4 p-4">
          {meal === "lunch" && (
            <div>
              <div className={`${EYEBROW} mb-2`}>From what&apos;s already cooking</div>
              {leftoverPool.length === 0 ? (
                <p className="text-sm text-[var(--ink2)]">Nothing spare yet. Raise a dinner multiplier or cook a prep batch.</p>
              ) : (
                <>
                  <div className="mb-2 flex items-center gap-2">
                    <span className="text-xs text-[var(--ink2)]">Sauce</span>
                    <select value={sauce} onChange={(e) => setSauce(e.target.value)} className="rounded-md border border-[var(--rule)] bg-[var(--paper)] px-2 py-1 text-sm">
                      <option value="">none</option>
                      {sauces.map((s) => <option key={s} value={s}>{s}</option>)}
                    </select>
                  </div>
                  <div className="flex flex-col gap-2">
                    {leftoverPool.map((c) => (
                      <button key={c.id} onClick={() => doLeftover(c.id)} className="rounded-lg border border-[var(--rule)] px-3 py-2 text-left" style={{ borderLeftColor: c.hue.bg, borderLeftWidth: 4, background: c.hue.soft }}>
                        <div className="text-sm font-semibold">{c.title}</div>
                        <div className="font-mono text-[11px]" style={{ color: c.hue.text }}>{c.available} portions free</div>
                      </button>
                    ))}
                  </div>
                </>
              )}
            </div>
          )}

          <div>
            <div className={`${EYEBROW} mb-2`}>No cook</div>
            <div className="flex flex-wrap gap-2">
              {(meal === "dinner" ? DINNER_OUT : LUNCH_OUT).map((x) => (
                <button key={x} onClick={() => doOut(x)} className={btn}>{x}</button>
              ))}
              {filled && <button onClick={doClear} className={`${btn} text-[var(--clay-bg)]`}>Clear slot</button>}
            </div>
          </div>

          <div>
            <div className={`${EYEBROW} mb-2`}>Custom plan</div>
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center">
              <input
                value={cName}
                onChange={(e) => setCName(e.target.value)}
                onKeyDown={(e) => e.key === "Enter" && doCustom()}
                placeholder="e.g. Domino's"
                className="min-w-0 flex-1 rounded-lg border border-[var(--rule)] bg-[var(--paper)] px-3 py-2 text-sm"
              />
              <div className="flex items-center gap-1 text-sm">
                <span className="text-[var(--ink2)]">$</span>
                <input value={cCost} onChange={(e) => setCCost(e.target.value.replace(/[^0-9.]/g, ""))} inputMode="decimal" placeholder="25" className="w-14 rounded-lg border border-[var(--rule)] bg-[var(--paper)] px-2 py-2 text-sm" />
              </div>
              <div className="flex items-center gap-1 text-sm">
                <input value={cServ} onChange={(e) => setCServ(e.target.value.replace(/[^0-9]/g, ""))} inputMode="numeric" className="w-12 rounded-lg border border-[var(--rule)] bg-[var(--paper)] px-2 py-2 text-sm" />
                <span className="text-[var(--ink2)]">servings</span>
              </div>
              <button onClick={doCustom} disabled={!cName.trim()} className="shrink-0 rounded-lg bg-[var(--ink)] px-3 py-2 text-sm font-medium text-[var(--paper)] hover:opacity-90 disabled:opacity-50">Add</button>
            </div>
            <p className="mt-1 font-mono text-[10px] text-[var(--ink2)]">Extra servings beyond {meal === "dinner" ? "dinner (4)" : "this lunch (2)"} become leftovers you can put on a lunch.</p>
          </div>

          <div>
            <div className={`${EYEBROW} mb-2`}>Cook a recipe</div>
            <div className="mb-3">
              <RecipeFilterBar filters={filters} onChange={setFilters} resultCount={list.length} />
            </div>
            <div className="flex flex-col gap-1.5">
              {list.map((r) => (
                <button key={r.id} onClick={() => doCook(r.id)} className="rounded-lg border border-[var(--rule)] px-3 py-2 text-left text-sm hover:border-[var(--ink2)]">
                  {r.title}
                  {r.meal_types.length === 0 && <span className="ml-1 text-xs text-[var(--ink2)]">(needs a label)</span>}
                  {r.isComponent && <span className="ml-1 text-xs text-[var(--ink2)]">· component</span>}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
