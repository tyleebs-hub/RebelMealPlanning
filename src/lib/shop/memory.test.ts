import { describe, expect, it } from "vitest";
import { emptyMemory, parseMemory, remember, suggestExtras, usual, usuallyHave, type ShopMemory } from "./memory";
import type { Product } from "./types";

const p = (id: string, name = id): Product => ({ id, name, size: "16 oz", price: 3 });
const trip = (m: ShopMemory, today: string, o: Partial<Parameters<typeof remember>[1]> = {}) =>
  remember(m, { store: "fredmeyer", today, week: "2027-01-03", bought: [], left: [], extras: [], total: null, ...o });

describe("what the household buys", () => {
  it("calls a product your usual once it's picked by hand or bought twice", () => {
    // a guess the app made, sent once: not a habit yet
    let m = trip(emptyMemory(), "2027-01-03", { week: "2027-01-03", bought: [{ key: "ground beef|lb", product: p("a", "Ground beef 80/20"), count: 2 }] });
    expect(usual(m, "fredmeyer", "ground beef|lb")).toBeNull();
    // sending again the same week doesn't count twice
    m = trip(m, "2027-01-04", { week: "2027-01-03", bought: [{ key: "ground beef|lb", product: p("a"), count: 2 }] });
    expect(usual(m, "fredmeyer", "ground beef|lb")).toBeNull();
    // the next week it does; and the amount's unit doesn't matter
    m = trip(m, "2027-01-10", { week: "2027-01-10", bought: [{ key: "ground beef|oz", product: p("a"), count: 1 }] });
    expect(usual(m, "fredmeyer", "ground beef|lb")?.n).toBe(2);
    expect(usual(m, "walmart", "ground beef|lb")).toBeNull();
    // a guess doesn't replace it; a pick by hand does, at once
    m = trip(m, "2027-01-17", { week: "2027-01-17", bought: [{ key: "ground beef|lb", product: p("b"), count: 1 }] });
    expect(usual(m, "fredmeyer", "ground beef|lb")?.id).toBe("a");
    m = trip(m, "2027-01-24", { week: "2027-01-24", bought: [{ key: "ground beef|lb", product: p("b"), count: 1, chosen: true }] });
    expect(usual(m, "fredmeyer", "ground beef|lb")?.id).toBe("b");
  });
  it("learns what's usually already in the kitchen, once a week at most", () => {
    let m = trip(emptyMemory(), "2027-01-03", { week: "2027-01-03", left: ["cumin|tsp"] });
    m = trip(m, "2027-01-03", { week: "2027-01-03", left: ["cumin|tsp"] });
    expect(usuallyHave(m, "cumin|tsp")).toBe(false);
    m = trip(m, "2027-01-10", { week: "2027-01-10", left: ["cumin|tsp"] });
    expect(usuallyHave(m, "cumin|tbsp")).toBe(true);
    m = trip(m, "2027-01-17", { week: "2027-01-17", bought: [{ key: "cumin|tsp", product: p("c"), count: 1 }] });
    expect(usuallyHave(m, "cumin|tsp")).toBe(false);
  });
  it("offers the things added by hand, when they're due", () => {
    let m = emptyMemory();
    const x = (name: string) => ({ name, product: p(name) });
    for (const d of ["2026-12-06", "2026-12-13", "2026-12-20"]) m = trip(m, d, { week: d, extras: [x("Milk"), x("Bananas"), { name: "Never found" }] });
    m = trip(m, "2026-12-20", { week: "2026-12-20", extras: [x("Dish soap")] });
    const s = suggestExtras(m, "2026-12-27", new Set());
    expect(s.map((x) => x.name)).toEqual(["Milk", "Bananas", "Dish soap"]);
    expect(s[0]).toMatchObject({ due: true, why: "You get this most weeks", times: 3 });
    expect(s[2].due).toBe(false);
    // nothing bought yesterday, nothing already on the list
    expect(suggestExtras(m, "2026-12-21", new Set()).length).toBe(0);
    expect(suggestExtras(m, "2026-12-27", new Set(["milk"])).map((x) => x.name)).toEqual(["Bananas", "Dish soap"]);
    // a one-off from months ago stops coming up
    expect(suggestExtras(m, "2027-04-01", new Set()).length).toBe(0);
  });
  it("survives bad saved data", () => {
    expect(parseMemory("{nope").trips).toEqual([]);
    expect(parseMemory(null).v).toBe(1);
  });
});
