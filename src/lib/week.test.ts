import { afterEach, describe, expect, it, vi } from "vitest";
import {
  DAYS,
  addDaysIso,
  assignLunches,
  biggerBatchIdea,
  rebalanceLunches,
  daysGoneBy,
  computeCoverage,
  computeLedger,
  dateForDay,
  dayNameOf,
  earliestLunchIndex,
  isWeekStart,
  todayIso,
  tzFor,
  weekStartOf,
  weekStartOfToday,
  type CookEvent,
  type Slot,
} from "@/lib/week";
import type { HouseholdConfig } from "@/lib/types";

// Week of Sun 2026-10-04 .. Sat 2026-10-10.
const SUN = "2026-10-04";

describe("weeks run Sunday to Saturday", () => {
  it("lists Sunday first", () => {
    expect(DAYS).toEqual(["sun", "mon", "tue", "wed", "thu", "fri", "sat"]);
  });

  it("dates each day from the Sunday start", () => {
    expect(dateForDay(SUN, "sun")).toBe("2026-10-04");
    expect(dateForDay(SUN, "mon")).toBe("2026-10-05");
    expect(dateForDay(SUN, "fri")).toBe("2026-10-09");
    expect(dateForDay(SUN, "sat")).toBe("2026-10-10");
  });

  it("maps every day of the week back to its Sunday", () => {
    for (const d of DAYS) expect(weekStartOf(dateForDay(SUN, d))).toBe(SUN);
  });

  it("names each date's weekday consistently with DAYS", () => {
    for (const d of DAYS) expect(dayNameOf(dateForDay(SUN, d))).toBe(d);
  });

  it("crosses month and year boundaries", () => {
    expect(weekStartOf("2027-01-01")).toBe("2026-12-27"); // a Friday
    expect(addDaysIso("2026-12-31", 1)).toBe("2027-01-01");
  });

  it("is unaffected by DST changes", () => {
    expect(addDaysIso("2026-11-01", 1)).toBe("2026-11-02"); // fall back
    expect(addDaysIso("2027-03-14", 1)).toBe("2027-03-15"); // spring forward
    expect(weekStartOf("2026-11-03")).toBe("2026-11-01");
  });

  it("only accepts Sundays as a week start", () => {
    expect(isWeekStart("2026-10-04")).toBe(true);
    expect(isWeekStart("2026-10-05")).toBe(false); // the old Monday anchor
  });
});

describe("today is the household's local day, not the server's UTC day", () => {
  afterEach(() => vi.useRealTimers());

  it("maps households to their timezones", () => {
    expect(tzFor("leber")).toBe("America/Los_Angeles");
    expect(tzFor("mom")).toBe("America/Denver");
    expect(tzFor("unknown")).toBe("America/Los_Angeles");
  });

  it("keeps an evening in the West on the same day (UTC is already tomorrow)", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-06T04:00:00Z")); // Mon 9pm PDT, 10pm MDT
    expect(todayIso(tzFor("leber"))).toBe("2026-10-05");
    expect(todayIso(tzFor("mom"))).toBe("2026-10-05");
  });

  it("rolls Mountain over to the next day an hour before Pacific", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-06T06:30:00Z")); // 11:30pm PDT, 12:30am MDT
    expect(todayIso(tzFor("leber"))).toBe("2026-10-05");
    expect(todayIso(tzFor("mom"))).toBe("2026-10-06");
  });

  it("does not jump to next week on Saturday night", () => {
    vi.useFakeTimers();
    vi.setSystemTime(new Date("2026-10-11T05:30:00Z")); // Sat 10:30pm PDT; Sunday in UTC
    expect(weekStartOfToday(tzFor("leber"))).toBe("2026-10-04");
  });
});

describe("leftovers can't be eaten before they're cooked", () => {
  it("dinner feeds lunches from the next day, prep from the same day", () => {
    expect(earliestLunchIndex({ day: "sun", kind: "dinner" })).toBe(1);
    expect(earliestLunchIndex({ day: "sun", kind: "prep" })).toBe(0);
    expect(earliestLunchIndex({ day: null, kind: "dinner" })).toBe(0);
    expect(earliestLunchIndex({ day: "sat", kind: "dinner" })).toBe(DAYS.length); // nothing left this week
  });
});

// ---- ledger + coverage (CLAUDE.md > Ledger math) ----------------------------

const CFG: HouseholdConfig = { dinnerServings: 4, lunchServings: 2, targetDinners: 5, targetLunches: 5 };

function cook(id: string, baseServings: number, multiplier: number, kind: "dinner" | "prep" = "dinner"): CookEvent {
  return {
    id,
    week_id: "w",
    recipe_id: `r-${id}`,
    multiplier,
    day: "mon",
    kind,
    recipe: {
      id: `r-${id}`, title: id, image_path: null, base_servings: baseServings, reheats_well: true,
      is_component: false, scales_cheaply: true, meal_types: ["dinner"], active_min: 15, total_min: 55, flat_cost: null,
    },
  };
}

let n = 0;
function slot(day: Slot["day"], meal: Slot["meal"], fill: Slot["fill_type"], cookId: string | null = null): Slot {
  return { id: `s${n++}`, week_id: "w", day, meal, fill_type: fill, cook_event_id: cookId, out_label: null, sauce: null };
}

describe("ledger", () => {
  it("chili at 3x feeds dinner plus four packed lunches exactly", () => {
    const chili = cook("chili", 4, 3);
    const slots = [
      slot("mon", "dinner", "cook", "chili"),
      ...(["tue", "wed", "thu", "fri"] as const).map((d) => slot(d, "lunch", "leftover", "chili")),
    ];
    expect(computeLedger(chili, slots, CFG)).toEqual({ produced: 12, reserved: 4, claimed: 8, available: 0 });
  });

  it("goes negative when overcommitted", () => {
    const chili = cook("chili", 4, 2);
    const slots = (["tue", "wed", "thu"] as const).map((d) => slot(d, "lunch", "leftover", "chili"));
    expect(computeLedger(chili, slots, CFG).available).toBe(8 - 4 - 6);
  });

  it("a prep batch reserves nothing for dinner", () => {
    expect(computeLedger(cook("chicken", 6, 1, "prep"), [], CFG).reserved).toBe(0);
  });

  it("ignores other cooks' slots", () => {
    const a = cook("a", 4, 2);
    expect(computeLedger(a, [slot("tue", "lunch", "leftover", "b")], CFG).claimed).toBe(0);
  });
});

describe("coverage", () => {
  it("counts cooked and leftover slots, not out slots", () => {
    const slots = [
      slot("mon", "dinner", "cook", "x"),
      slot("tue", "dinner", "leftover", "x"),
      slot("fri", "dinner", "out"),
      slot("tue", "lunch", "leftover", "x"),
      slot("wed", "lunch", "leftover", "x"),
      slot("thu", "lunch", null),
    ];
    expect(computeCoverage(slots, CFG)).toEqual({ dinnersFilled: 2, dinnerTarget: 5, lunchPortions: 4, lunchTarget: 10 });
  });

  it("uses each household's own servings and targets", () => {
    const mom: HouseholdConfig = { dinnerServings: 3, lunchServings: 3, targetDinners: 5, targetLunches: 5 };
    const c = computeCoverage([slot("tue", "lunch", "leftover", "x")], mom);
    expect(c.lunchPortions).toBe(3);
    expect(c.lunchTarget).toBe(15);
  });
});

describe("lunch auto-fill", () => {
  it("spreads a big batch over the days after it's cooked", () => {
    const chili = cook("chili", 4, 3); // Monday: 12 servings, 8 spare
    expect(assignLunches([chili], [], CFG)).toEqual(
      (["tue", "wed", "thu", "fri"] as const).map((day) => ({ day, cookId: "chili" })),
    );
  });

  it("skips filled lunches and recipes that don't reheat", () => {
    const chili = cook("chili", 4, 2);
    const fish = { ...cook("fish", 4, 8), recipe: { ...cook("fish", 4, 8).recipe, reheats_well: false } };
    const got = assignLunches([chili, fish], [slot("tue", "lunch", "out")], CFG);
    expect(got).toEqual([{ day: "wed", cookId: "chili" }, { day: "thu", cookId: "chili" }]);
  });

  it("counts lunches already claimed", () => {
    const chili = cook("chili", 4, 2); // 4 spare, 2 taken
    expect(assignLunches([chili], [slot("tue", "lunch", "leftover", "chili")], CFG)).toHaveLength(1);
  });
});

describe("days gone by", () => {
  it("on Sunday evening, only Sunday is over", () => {
    expect(daysGoneBy(SUN, SUN, true)).toEqual(["sun"]);
    expect(daysGoneBy(SUN, SUN)).toEqual([]);
  });
  it("mid-week, earlier days are over; other weeks are untouched", () => {
    expect(daysGoneBy(SUN, "2026-10-07")).toEqual(["sun", "mon", "tue"]);
    expect(daysGoneBy("2026-10-11", "2026-10-07")).toEqual([]);
    expect(daysGoneBy("2026-09-27", "2026-10-07")).toEqual([]);
  });
  it("the 04:00 UTC run lands on Sunday evening out west, winter and summer", () => {
    vi.useFakeTimers();
    for (const t of ["2026-12-21T04:00:00Z", "2026-12-21T04:59:00Z", "2026-07-06T04:00:00Z"]) {
      vi.setSystemTime(new Date(t));
      expect(dayNameOf(todayIso(tzFor("leber")))).toBe("sun");
    }
    vi.useRealTimers();
  });
});

describe("lunches stay in step with the cooking", () => {
  const onMon = cook("chili", 4, 3); // 8 spare = 4 lunches

  it("stops at the week's lunch goal and saves weekends for last", () => {
    const big = { ...cook("stew", 4, 8), day: "sun" as const }; // 28 spare
    expect(assignLunches([big], [], CFG).map((l) => l.day)).toEqual(["mon", "tue", "wed", "thu", "fri"]);
    const late = { ...cook("roast", 4, 8), day: "thu" as const };
    expect(assignLunches([late], [], CFG).map((l) => l.day)).toEqual(["fri", "sat"]);
  });

  it("fills lunches as soon as there's spare", () => {
    expect(rebalanceLunches([onMon], [slot("mon", "dinner", "cook", "chili")], CFG)).toEqual({
      remove: [],
      add: (["tue", "wed", "thu", "fri"] as const).map((day) => ({ day, cookId: "chili" })),
    });
  });

  it("drops the last lunches when the batch gets smaller", () => {
    const lunches = (["tue", "wed", "thu", "fri"] as const).map((d) => slot(d, "lunch", "leftover", "chili"));
    const got = rebalanceLunches([cook("chili", 4, 2)], lunches, CFG); // now 4 spare = 2 lunches
    expect(got.remove.sort()).toEqual(["fri", "thu"]);
    expect(got.add).toEqual([]);
  });

  it("drops lunches that now come before their cook", () => {
    const moved = { ...cook("chili", 4, 3), day: "wed" as const };
    const got = rebalanceLunches([moved], [slot("tue", "lunch", "leftover", "chili")], CFG);
    expect(got.remove).toEqual(["tue"]);
    expect(got.add.map((l) => l.day)).toEqual(["thu", "fri", "sat"]);
  });

  it("leaves a lunch you marked as out alone", () => {
    const got = rebalanceLunches([onMon], [slot("wed", "lunch", "out")], CFG);
    expect(got.add.map((l) => l.day)).toEqual(["tue", "thu", "fri", "sat"]);
  });

  it("suggests the bigger batch that covers the most lunches", () => {
    const tacos = { ...cook("tacos", 4, 1), day: "tue" as const, title: "Tacos" };
    const chili = { ...cook("chili", 6, 1), day: "mon" as const, title: "Chili" };
    expect(biggerBatchIdea([tacos, chili], [], CFG)).toEqual({ cookId: "chili", title: "Chili", multiplier: 2, lunches: 3 });
    expect(biggerBatchIdea([tacos, chili], [], CFG, ["mon"])?.cookId).toBe("tacos");
    const covered = { ...cook("stew", 4, 8), day: "sun" as const, title: "Stew" };
    expect(biggerBatchIdea([covered], [], CFG)).toBeNull();
  });
});

describe("lunches and the calendar", () => {
  const cfg = { dinnerServings: 4, lunchServings: 2, targetDinners: 5, targetLunches: 5 };
  const cooks = [{ id: "a", multiplier: 1, kind: "dinner" as const, day: "mon" as const, recipe: { base_servings: 8, reheats_well: true } }];
  it("never fills a lunch on a day that's already gone", () => {
    const { add } = rebalanceLunches(cooks, [{ day: "mon", meal: "dinner", fill_type: "cook", cook_event_id: "a" }], cfg, ["sun", "mon", "tue"]);
    expect(add.map((x) => x.day)).toEqual(["wed", "thu"]);
  });
  it("leaves a lunch marked as skipped alone", () => {
    const { add } = rebalanceLunches(
      cooks,
      [
        { day: "mon", meal: "dinner", fill_type: "cook", cook_event_id: "a" },
        { day: "tue", meal: "lunch", fill_type: "out", cook_event_id: null },
      ],
      cfg,
    );
    expect(add.map((x) => x.day)).toEqual(["wed", "thu"]);
  });
  it("counts a lunch cooked fresh against its own batch", () => {
    const fresh = [{ id: "p", multiplier: 1, kind: "prep" as const, day: "tue" as const, recipe: { base_servings: 4, reheats_well: true } }];
    const { add } = rebalanceLunches(fresh, [{ day: "tue", meal: "lunch", fill_type: "cook", cook_event_id: "p" }], cfg);
    expect(add.map((x) => x.day)).toEqual(["wed"]); // 4 made, 2 eaten Tuesday, 2 left
  });
});
