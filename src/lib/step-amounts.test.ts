import { describe, expect, it } from "vitest";
import { planStepsDetailed, type AmountIngredient, type StepSeg } from "./step-amounts";
import { fmtQty, parseQty, unitFor } from "./qty";

const ing = (qty: number | null, unit: string, item: string, raw_text?: string): AmountIngredient => ({ qty, unit, item, raw_text });

// What the cook reads: amounts in [brackets], at a batch size.
function read(steps: string[], ingredients: AmountIngredient[], mult = 1): string[] {
  const { plans } = planStepsDetailed(steps, ingredients);
  const amt = (s: Extract<StepSeg, { k: "q" }>) => {
    const lo = s.lo * mult;
    const n = s.hi != null ? `${fmtQty(lo)}${s.sep}${fmtQty(s.hi * mult)}` : fmtQty(lo);
    const u = s.unit ? ` ${unitFor(s.unit, s.hi != null ? s.hi * mult : lo)}` : "";
    return s.paren ? ` [(${n}${u}${s.total ? " total" : ""})]` : `[${n}${u}]`;
  };
  return plans.map((p) => p.segs.map((s) => (s.k === "t" ? s.s : amt(s))).join("") + (p.extras.length ? ` +${p.extras.join(",")}` : ""));
}

describe("amounts in steps", () => {
  const soup = [
    ing(1, "tbsp", "extra virgin olive oil"),
    ing(2, "", "garlic cloves (minced)"),
    ing(0.5, "", "yellow onion (diced)"),
    ing(3, "cups", "vegetable broth"),
    ing(0.75, "cup", "pickle juice"),
    ing(1, "bunch", "fresh dill (finely chopped)"),
  ];

  it("puts each amount where the step names the ingredient", () => {
    const [a, b] = read(["Add the olive oil, garlic and onion to a pot.", "Add the vegetable broth and pickle juice."], soup);
    expect(a).toBe("Add [1 tbsp] olive oil, [2] garlic cloves and [½] onion to a pot.");
    expect(b).toBe("Add [3 cups] vegetable broth and [¾ cup] pickle juice.");
  });

  it("follows the batch size, and fixes the unit's plural", () => {
    const [a, b] = read(["Add the olive oil, garlic and onion to a pot.", "Add the vegetable broth and pickle juice."], soup, 2);
    expect(a).toBe("Add [2 tbsp] olive oil, [4] garlic cloves and [1] onion to a pot.");
    expect(b).toBe("Add [6 cups] vegetable broth and [1½ cups] pickle juice.");
  });

  it("shows an amount the first time only", () => {
    const out = read(["Grate the potatoes.", "Add potatoes to the pan."], [ing(1.25, "lb", "russet potatoes (2 medium-large)")]);
    expect(out).toEqual(["Grate [1¼ lb] potatoes.", "Add potatoes to the pan."]);
  });

  it("says the whole amount after 'half of'", () => {
    expect(read(["Stir in half of the fresh dill."], soup)[0]).toBe("Stir in half of the fresh dill [(1 bunch)].");
  });

  it("scales a number the step already gives", () => {
    const butter = [ing(0.5, "cup", "unsalted butter ( softened)"), ing(0.667, "cup", "granulated sugar"), ing(2, "", "large eggs (lightly beaten)")];
    const step = ["Cream together 1/2 cup butter and 2/3 cup sugar. Add 2 lightly beaten eggs."];
    expect(read(step, butter)[0]).toBe("Cream together [½ cup] butter and [⅔ cup] sugar. Add [2] lightly beaten eggs.");
    expect(read(step, butter, 3)[0]).toBe("Cream together [1½ cups] butter and [2 cups] sugar. Add [6] lightly beaten eggs.");
  });

  it("scales both ends of a range", () => {
    expect(read(["Add 1-2 tablespoons water."], [ing(2, "tbsp", "water")], 2)[0]).toBe("Add [2-4 tablespoons] water.");
  });

  it("leaves times, temperatures and sizes alone", () => {
    const out = read(["Bake at 350°F for 25 minutes in a 9x13 pan, then slice 1/2 inch thick."], [ing(2, "cups", "flour")], 2);
    expect(out[0]).toBe("Bake at 350°F for 25 minutes in a 9x13 pan, then slice 1/2 inch thick.");
  });

  it("doesn't mistake a different thing for the ingredient", () => {
    const list = [ing(2, "lb", "tomatoes"), ing(1, "cup", "all-purpose flour"), ing(4, "tbsp", "butter"), ing(1, "cup", "heavy cream")];
    expect(read(["Pour the tomato sauce over."], list)[0]).toBe("Pour the tomato sauce over.");
    expect(read(["Add the flour mixture."], list)[0]).toBe("Add the flour mixture.");
    expect(read(["Butter a 9-inch pan."], list)[0]).toBe("Butter a 9-inch pan.");
    expect(read(["Grease the pan and dust with flour."], list)[0]).toBe("Grease the pan and dust with flour.");
    expect(read(["Add more flour if the dough is sticky."], list)[0]).toBe("Add more flour if the dough is sticky.");
  });

  it("keeps a fraction of something a fraction", () => {
    expect(read(["Place 1/4 of the rice in each bowl."], [ing(2, "cups", "rice")], 2)[0]).toBe("Place 1/4 of the rice [(4 cups)] in each bowl.");
  });

  it("tells two sugars apart, and handles 'both sugars'", () => {
    const sugars = [ing(1, "cup", "granulated sugar"), ing(0.5, "cup", "packed light or dark brown sugar")];
    expect(read(["Beat in the brown sugar, then the granulated sugar."], sugars)[0]).toBe("Beat in [½ cup] brown sugar, then [1 cup] granulated sugar.");
    expect(read(["Cream the butter and both sugars."], sugars)[0]).toBe("Cream the butter and both sugars ([1 cup] granulated, [½ cup] dark brown).");
  });

  it("names the short form of an ingredient", () => {
    const list = [ing(1, "tsp", "pure vanilla extract"), ing(0.5, "cup", "grated parmesan cheese"), ing(4, "", "boneless skinless chicken breasts")];
    expect(read(["Stir in the vanilla and parmesan."], list)[0]).toBe("Stir in [1 tsp] vanilla and [½ cup] parmesan.");
    expect(read(["Season the chicken."], list)[0]).toBe("Season [4] chicken breasts.");
  });

  it("gives a divided ingredient's total, and again at 'remaining'", () => {
    const out = read(["Melt the butter in a pan.", "Top with the remaining butter."], [ing(4, "tbsp", "butter, divided")]);
    expect(out).toEqual(["Melt the butter [(4 tbsp total)] in a pan.", "Top with the remaining butter [(4 tbsp total)]."]);
  });

  it("lists what 'all ingredients' means under that step", () => {
    const list = [ing(1, "cup", "frozen blueberries"), ing(1, "", "pear"), ing(0.5, "cup", "cold water")];
    const { plans, placed } = planStepsDetailed(["Combine all of your ingredients in a blender.", "Blend until smooth."], list);
    expect(plans[0].extras).toEqual([0, 1, 2]);
    expect(plans[1].extras).toEqual([]);
    expect(placed.size).toBe(3);
  });

  it("doesn't treat 'dry ingredients' as a list to spell out", () => {
    const { plans } = planStepsDetailed(["Add the dry ingredients to the wet ingredients."], [ing(1, "cup", "flour")]);
    expect(plans[0].extras).toEqual([]);
  });

  it("puts the amount ahead of the describing words", () => {
    const list = [ing(1, "", "large onion diced"), ing(1, "lb", "90% lean ground beef -or ground lamb"), ing(4, "", "garlic cloves minced")];
    expect(read(["Add the diced onion and minced garlic."], list)[0]).toBe("Add [1] diced onion and [4] minced garlic cloves.");
    expect(read(["Brown the ground beef (or ground lamb)."], list)[0]).toBe("Brown [1 lb] ground beef (or ground lamb).");
  });

  it("knows cream of tartar from cream, and leaves per-cookie amounts alone", () => {
    const list = [ing(2, "cups", "heavy cream"), ing(0.25, "teaspoon", "cream of tartar"), ing(1, "cup", "caramel")];
    expect(read(["Whisk in the cream of tartar."], list)[0]).toBe("Whisk in [¼ teaspoon] cream of tartar.");
    expect(read(["Spoon 1/2 teaspoon of caramel into each cookie."], list, 2)[0]).toBe("Spoon 1/2 teaspoon of caramel into each cookie.");
  });

  it("leaves heading steps and amount-less ingredients as they are", () => {
    expect(read(["FOR THE SAUCE:", "Season with salt."], [ing(null, "", "salt, to taste")])).toEqual(["FOR THE SAUCE:", "Season with salt."]);
  });
});

describe("amount helpers", () => {
  it("reads the ways a number is written", () => {
    expect(parseQty("1 1/2")).toBe(1.5);
    expect(parseQty("3/4")).toBe(0.75);
    expect(parseQty("1½")).toBe(1.5);
    expect(parseQty("¼")).toBe(0.25);
    expect(parseQty("0.75")).toBe(0.75);
    expect(parseQty("two")).toBeNull();
  });
  it("writes them the way a cook reads them", () => {
    expect(fmtQty(1.5)).toBe("1½");
    expect(fmtQty(0.6667)).toBe("⅔");
    expect(fmtQty(1.999)).toBe("2");
    expect(unitFor("cup", 2)).toBe("cups");
    expect(unitFor("cups", 1)).toBe("cup");
    expect(unitFor("tbsp", 3)).toBe("tbsp");
  });
});
