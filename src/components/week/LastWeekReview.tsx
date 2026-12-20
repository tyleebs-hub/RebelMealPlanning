"use client";

import { useState, useSyncExternalStore, useTransition } from "react";
import { rateRecipe } from "@/app/ratings/actions";
import { DishThumb } from "@/components/DishArt";
import { hueForRecipe } from "@/lib/hues";

type Dish = { id: string; title: string; imageUrl: string | null };

const ANSWERS = [
  { label: "Loved it", stars: 5 },
  { label: "It was fine", stars: 3 },
  { label: "Not again", stars: 1 },
];

const noop = () => () => {};

// One quick question per dinner from last week, asked where the planning
// happens. Answers are saved as star ratings, which steer future plans: loved
// dishes come back, "not again" dishes are never suggested.
export function LastWeekReview({ weekKey, dishes }: { weekKey: string; dishes: Dish[] }) {
  const key = `reviewed:${weekKey}`;
  const dismissed = useSyncExternalStore(
    noop,
    () => { try { return localStorage.getItem(key) === new Date().toDateString(); } catch { return false; } },
    () => true, // hidden until the browser can say otherwise
  );
  const [at, setAt] = useState(0);
  const [closed, setClosed] = useState(false);
  const [, startT] = useTransition();

  if (dismissed || closed) return null;
  const dish = dishes[at];

  const answer = (stars: number | null) => {
    if (stars != null) startT(async () => { await rateRecipe(dish.id, stars); });
    setAt(at + 1);
  };
  const notNow = () => {
    // Put off until tomorrow, not for good.
    try { localStorage.setItem(key, new Date().toDateString()); } catch { /* fine: it just shows again next visit */ }
    setClosed(true);
  };

  if (!dish) {
    return <p className="card mt-4 px-5 py-4 text-sm text-ink2" role="status">Thanks. Future plans will lean on what you liked.</p>;
  }

  return (
    <section className="card mt-4 p-5" aria-label="How was last week?">
      <div className="flex items-baseline justify-between gap-3">
        <h2 className="label">How was last week?</h2>
        <button type="button" onClick={notNow} className="link text-sm">Not now</button>
      </div>
      <div className="mt-2.5 flex items-center gap-3">
        <DishThumb imageUrl={dish.imageUrl} title={dish.title} hue={hueForRecipe(dish.id)} className="h-12 w-12" />
        <p className="min-w-0 font-semibold leading-snug">{dish.title}</p>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        {ANSWERS.map((a) => (
          <button key={a.label} type="button" onClick={() => answer(a.stars)} className="btn btn-sm">{a.label}</button>
        ))}
      </div>
      <div className="mt-2.5 flex items-baseline justify-between gap-3 text-sm text-ink2">
        <span>{dishes.length > 1 ? `${at + 1} of ${dishes.length}` : ""}</span>
        <button type="button" onClick={() => answer(null)} className="link">Skip this one</button>
      </div>
    </section>
  );
}
