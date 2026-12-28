import { describe, expect, it } from "vitest";
import { choose, rank, searchTerm } from "./match";
import { SAMPLE } from "./sample-catalog";

const top = (term: string) => rank(term, SAMPLE)[0]?.name;

describe("matching a list line to a product", () => {
  it("finds the plain thing, not something made from it", () => {
    expect(top("yellow onion")).toMatch(/^Yellow Onion/);
    expect(top("onion")).toMatch(/Onion/);
    expect(top("onion")).not.toMatch(/Powder|Frozen/);
    expect(top("garlic")).toBe("Garlic");
    expect(top("garlic powder")).toBe("Garlic Powder");
    expect(top("tomato paste")).toBe("Tomato Paste");
    expect(top("chicken broth")).toBe("Chicken Broth");
    expect(top("ground beef")).toMatch(/^Ground Beef/);
    expect(top("black beans")).toBe("Black Beans");
    expect(top("unsalted butter")).toBe("Unsalted Butter");
    expect(top("eggs")).toBe("Large Eggs");
    expect(top("olive oil")).toMatch(/Olive Oil/);
    expect(top("milk")).toMatch(/Milk$/);
    expect(top("milk")).not.toMatch(/Evaporated|Condensed|Coconut|Butter/);
  });
  it("gives nothing for something the store doesn't carry", () => {
    expect(rank("dragonfruit", SAMPLE)).toEqual([]);
  });
  it("cleans a list name into a search", () => {
    expect(searchTerm("Black beans, 15 oz can")).toBe("black beans");
    expect(searchTerm("Salmon filet (skin on)")).toBe("salmon fillet");
  });
  it("prefers what was bought last time", () => {
    const beef93 = SAMPLE.find((p) => p.name === "Ground Beef 93/7")!;
    const c = choose("ground beef", SAMPLE, beef93.id);
    expect(c.pick?.name).toBe("Ground Beef 93/7");
    expect(c.usual).toBe(true);
    expect(c.others[0].name).toBe("Ground Beef 80/20");
    expect(choose("ground beef", SAMPLE, "gone").usual).toBe(false);
  });
});

describe("search words for messy list lines", () => {
  it("drops vague amounts, prep words and second choices", () => {
    expect(searchTerm("Few tbsp nutritional yeast")).toBe("nutritional yeast");
    expect(searchTerm("Handful soaked cashews")).toBe("cashews");
    expect(searchTerm("Oregano/basil each")).toBe("oregano");
    expect(searchTerm("Chives or green onion")).toBe("chives");
    expect(searchTerm("Fresh coriander")).toBe("cilantro");
    expect(searchTerm("Stock")).toBe("chicken broth");
    expect(searchTerm("Salmon filet")).toBe("salmon fillet");
  });
  it("falls back to the store's first answer when no name matches", () => {
    const c = choose("zzz", [{ id: "1", name: "Alpha" }, { id: "2", name: "Beta" }]);
    expect(c.pick?.id).toBe("1");
  });
});

describe("more messy lines", () => {
  it("keeps the kind of thing when a line offers two", () => {
    expect(searchTerm("Chicken or vegetable broth")).toBe("chicken broth");
    expect(searchTerm("2 lb. russet potatoes")).toBe("russet potatoes");
    expect(searchTerm("3 oz portions of Ramen")).toBe("ramen noodles");
    expect(searchTerm("A handful of baby spinach")).toBe("baby spinach");
    expect(searchTerm("Fresh thyme leaves")).toBe("fresh thyme");
    expect(searchTerm("Slices of beef")).toBe("beef");
    expect(searchTerm("90% lean ground beef")).toBe("90% lean ground beef");
  });
});

describe("short names don't win by accident", () => {
  const pick = (term: string, names: string[]) => choose(term, names.map((n, i) => ({ id: String(i), name: n }))).pick?.name;
  it("picks the thing, not something made with it", () => {
    expect(pick("rice", ["Rice Vinegar", "Long Grain White Rice"])).toBe("Long Grain White Rice");
    expect(pick("flour", ["Flour Tortillas", "All-Purpose Flour"])).toBe("All-Purpose Flour");
    expect(pick("butter", ["Butter Lettuce", "Salted Butter"])).toBe("Salted Butter");
    expect(pick("eggs", ["Egg Noodles", "Large Eggs"])).toBe("Large Eggs");
    expect(pick("baby spinach", ["Frozen Spinach", "Baby Spinach"])).toBe("Baby Spinach");
  });
  it("keeps the kind across a plus", () => {
    expect(searchTerm("garlic + onion powder")).toBe("garlic powder");
    expect(searchTerm("Salt + pepper")).toBe("salt");
    expect(searchTerm("Shredded cheddar cheese")).toBe("shredded cheddar cheese");
  });
});
