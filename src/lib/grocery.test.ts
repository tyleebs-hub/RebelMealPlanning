import { describe, expect, it } from "vitest";
import { buildGroceryList, friendlyQty, isHeadingLine, lineText, shopName, type GroceryIngredient } from "@/lib/grocery";

describe("shopName", () => {
  const cases: [string, string][] = [
    ["garlic cloves -minced", "Garlic cloves"],
    ["broccoli (cut into medium florets)", "Broccoli"],
    ["basil pesto, homemade or store-bought", "Basil pesto"],
    ["butter beans drained and rinsed", "Butter beans"],
    ["chopped yellow onion", "Yellow onion"],
    ["sliced or diced carrots (1–2 large carrots or a handful of baby carrots)", "Carrots"],
    ["kielbasa (or sausage cut into 3/4\" thick rings (we used Polish kielbasa))", "Kielbasa"],
    ["boneless (skinless chicken thighs, trimmed and cut into 1\" pieces)", "Boneless skinless chicken thighs"],
    ["(14 ounce) cans petite diced tomatoes, do not drain", "Petite diced tomatoes, 14 oz can"],
    ["optional: 1/2 (15 ounce) can black beans, drained and rinsed*", "1/2 can black beans"],
    ["-fresh coriander", "Fresh coriander"],
    ["Sourdough bread for serving", "Sourdough bread"],
    ["unsalted butter -1 stick", "Unsalted butter"],
    ["shredded cheddar cheese", "Shredded cheddar cheese"],
    ["dry white wine (such as Chardonnay)", "Dry white wine"],
    ["olive oil", "Olive oil"],
  ];
  for (const [raw, want] of cases) it(raw, () => expect(shopName(raw)).toBe(want));
  it("never returns nothing", () => {
    expect(shopName("(1)")).toBe("(1)");
    expect(shopName("(optional)")).toBeTruthy();
  });
});

describe("grocery list", () => {
  const ing = (o: Partial<GroceryIngredient>): GroceryIngredient => ({ recipe_id: "r1", qty: 1, unit: null, item: "x", aisle: null, is_pantry_staple: false, ...o });
  const events = [
    { id: "a", recipe_id: "r1", multiplier: 1, title: "Tacos" },
    { id: "b", recipe_id: "r2", multiplier: 2, title: "Soup" },
  ];
  const built = buildGroceryList(
    events,
    {
      r1: [
        ing({ item: "MEAT FILLING:", qty: null }),
        ing({ item: "_Alfredo Sauce_", qty: null }),
        ing({ item: "black pepper", qty: 0.5, unit: "tsp", aisle: "Produce" }),
        ing({ item: "chicken broth (I recommend reduced sodium)", qty: 2, unit: "cups", aisle: "Meat" }),
        ing({ item: "yellow onion, diced", qty: 1 }),
      ],
      r2: [
        ing({ recipe_id: "r2", item: "chopped yellow onion", qty: 1 }),
        ing({ recipe_id: "r2", item: "frozen corn kernels", qty: 8, unit: "tbsp" }),
        ing({ recipe_id: "r2", item: "garlic cloves -minced", qty: 2 }),
        ing({ recipe_id: "r2", item: "garlic (minced)", qty: 3, unit: "cloves" }),
        ing({ recipe_id: "r2", item: "fresh thyme leaves", qty: 1, unit: "tbsp" }),
        ing({ recipe_id: "r2", item: "optional for garnish: fresh thyme leaves", qty: null }),
      ],
    },
    new Set(["a", "b"]),
  );
  const all = built.groups.flatMap((g) => g.lines);

  it("leaves recipe sub-headings off the list", () => {
    expect(isHeadingLine({ item: "Toppings", qty: null })).toBe(true);
    expect(isHeadingLine({ item: "Sesame seeds", qty: null })).toBe(false);
    expect(all.some((l) => /filling|alfredo/i.test(l.name))).toBe(false);
  });
  it("puts things in the aisle they're actually in", () => {
    expect(all.find((l) => l.name === "Chicken broth")?.aisle).toBe("Pantry");
    expect(built.staples.map((l) => l.name)).toEqual(["Black pepper"]);
  });
  it("walks the store in order", () => {
    expect(built.groups.map((g) => g.aisle)).toEqual(["Produce", "Pantry", "Frozen"]);
  });
  it("merges across meals and says which meals", () => {
    const onion = all.find((l) => l.name === "Yellow onion")!;
    expect(onion.qty).toBe(3);
    expect(onion.from).toEqual(["Tacos", "Soup"]);
    expect(lineText(onion)).toBe("Yellow onion (3)");
  });
  it("combines the same thing written different ways", () => {
    expect(lineText(all.find((l) => l.name === "Garlic")!)).toBe("Garlic (10 cloves)");
    expect(all.filter((l) => /thyme/i.test(l.name)).map(lineText)).toEqual(["Fresh thyme leaves (2 tbsp + more)"]);
  });
  it("writes amounts the way a person would", () => {
    expect(friendlyQty(5.33)).toBe("5⅓");
    expect(friendlyQty(0.5)).toBe("½");
    expect(friendlyQty(1.1)).toBe("1.1");
    expect(lineText(all.find((l) => l.name === "Frozen corn kernels")!)).toBe("Frozen corn kernels (1 cup)");
  });
});
