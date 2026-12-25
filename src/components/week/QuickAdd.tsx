"use client";

import { useEffect, useState, useTransition } from "react";
import { addDaysIso, DAYS, dayLabel, formatWeekRange, weekStartOfToday, type Day, type Meal } from "@/lib/week";
import { Icon } from "@/components/Icon";
import { Sheet } from "@/components/Sheet";
import { pickCook, weekSlotBrief, type SlotBrief } from "@/app/week/[start]/actions";

export function QuickAddButton({
  recipeId,
  recipeTitle,
  tz,
  variant = "tile",
}: {
  recipeId: string;
  recipeTitle: string;
  tz: string; // household timezone, so "this week" matches the rest of the app
  variant?: "tile" | "full" | "plain"; // plain: a full button that isn't the page's main one
}) {
  const [open, setOpen] = useState(false);
  const thisWeek = weekStartOfToday(tz);

  const openSheet = (e: React.MouseEvent) => {
    e.preventDefault();
    e.stopPropagation();
    setOpen(true);
  };

  return (
    <>
      {variant !== "tile" ? (
        <button type="button" onClick={openSheet} className={variant === "full" ? "btn btn-primary" : "btn"}>
          <Icon name="plus" size={18} /> Add to a week
        </button>
      ) : (
        <button
          type="button"
          onClick={openSheet}
          aria-label={`Add ${recipeTitle} to a week`}
          className="flex h-9 w-9 items-center justify-center rounded-full bg-card/95 text-ink shadow-[var(--shadow)] transition-transform hover:text-go active:scale-95"
        >
          <Icon name="plus" size={19} />
        </button>
      )}
      {open && (
        <QuickAddSheet
          minWeek={thisWeek}
          recipeId={recipeId}
          recipeTitle={recipeTitle}
          onClose={() => setOpen(false)}
        />
      )}
    </>
  );
}

// How many weeks ahead you can plan from the current week.
const MAX_WEEKS_AHEAD = 8;

function QuickAddSheet({
  minWeek,
  recipeId,
  recipeTitle,
  onClose,
}: {
  minWeek: string;
  recipeId: string;
  recipeTitle: string;
  onClose: () => void;
}) {
  const [start, setStart] = useState(minWeek);
  const [brief, setBrief] = useState<SlotBrief[] | null>(null);
  const [pending, startT] = useTransition();
  const [placing, setPlacing] = useState<string | null>(null);
  const [done, setDone] = useState<string | null>(null);

  const maxWeek = addDaysIso(minWeek, MAX_WEEKS_AHEAD * 7);
  const canPrev = start > minWeek;
  const canNext = start < maxWeek;
  const stepWeek = (n: number) => {
    const next = addDaysIso(start, n * 7);
    if (next < minWeek || next > maxWeek) return;
    setDone(null);
    setBrief(null);
    setStart(next);
  };
  const weekOffset = Math.round((Date.parse(start) - Date.parse(minWeek)) / (7 * 86400000));
  const weekLabel = weekOffset === 0 ? "This week" : weekOffset === 1 ? "Next week" : `In ${weekOffset} weeks`;

  useEffect(() => {
    let alive = true;
    weekSlotBrief(start).then((b) => alive && setBrief(b));
    return () => { alive = false; };
  }, [start]);

  const at = (day: Day, meal: Meal) =>
    brief?.find((b) => b.day === day && b.meal === meal);

  const place = (day: Day, meal: Meal) => {
    setPlacing(`${day}|${meal}`);
    setDone(null);
    startT(async () => {
      await pickCook(start, day, meal, recipeId);
      setBrief((prev) =>
        (prev ?? []).map((b) =>
          b.day === day && b.meal === meal ? { ...b, filled: true, label: recipeTitle } : b,
        ),
      );
      setDone(`${dayLabel(day)} ${meal}, ${weekLabel.toLowerCase()}`);
      setPlacing(null);
    });
  };

  return (
    <Sheet title="Add to a week" subtitle={recipeTitle} onClose={onClose}>
      <div className="flex items-center justify-between gap-2 px-3 pt-3">
        <button type="button" onClick={() => stepWeek(-1)} disabled={!canPrev} aria-label="Previous week" className="icon-btn disabled:opacity-30">
          <Icon name="left" />
        </button>
        <div className="text-center">
          <div className="font-semibold">{weekLabel}</div>
          <div className="text-sm text-ink2">{formatWeekRange(start)}</div>
        </div>
        <button type="button" onClick={() => stepWeek(1)} disabled={!canNext} aria-label="Next week" className="icon-btn disabled:opacity-30">
          <Icon name="right" />
        </button>
      </div>

      <div className="p-5 pt-4">
        <div className="grid grid-cols-[2.75rem_1fr_1fr] gap-x-2 pb-1.5">
          <span />
          <span className="label">Lunch</span>
          <span className="label">Dinner</span>
        </div>
        <ul className="flex flex-col gap-2">
          {DAYS.map((day) => (
            <li key={day} className="grid grid-cols-[2.75rem_1fr_1fr] gap-x-2">
              <span className="flex items-center text-sm font-medium">{dayLabel(day).slice(0, 3)}</span>
              {(["lunch", "dinner"] as Meal[]).map((meal) => {
                if (!brief) return <div key={meal} className="skeleton h-11" />;
                const s = at(day, meal);
                if (s?.filled) {
                  return (
                    <div key={meal} className="flex h-11 min-w-0 items-center rounded-xl bg-rule2 px-3">
                      <span className="truncate text-[0.8125rem] text-ink2">{s.label}</span>
                    </div>
                  );
                }
                return (
                  <button
                    type="button"
                    key={meal}
                    onClick={() => place(day, meal)}
                    disabled={pending}
                    aria-label={`Add to ${dayLabel(day)} ${meal}`}
                    className="flex h-11 items-center justify-center gap-1.5 rounded-xl border border-dashed border-rule text-sm font-medium text-ink2 transition-colors hover:border-go hover:text-go disabled:opacity-50"
                  >
                    {placing === `${day}|${meal}` ? "Adding…" : <><Icon name="plus" size={16} /> Add</>}
                  </button>
                );
              })}
            </li>
          ))}
        </ul>

        <p role="status" className="mt-4 min-h-5 text-center text-sm font-medium text-go">
          {done && `Added to ${done}`}
        </p>
      </div>
    </Sheet>
  );
}
