import { describe, expect, it } from "vitest";
import { dishKind } from "@/lib/dish-kind";

describe("dishKind", () => {
  const cases: [string, string][] = [
    ["Black Bean Tacos", "taco"],
    ["in n out", "burger"],
    ["Mac n cheese night", "pasta"],
    ["Apricot Dijon Salmon and Broccoli", "fish"],
    ["Roasted Potatoes and Kielbasa (One-Pan Recipe)", "sausage"],
    ["Crockpot White Chicken Chili", "soup"],
    ["6 Ingredient Creamy Roasted Tomato Soup and Grilled Cheese", "soup"],
    ["Marry Me Butter Beans (with Creamy Tuscan Sauce)", "pot"],
    ["Easy Homemade Ramen Bowls", "noodles"],
    ["Best Classic Shepherd’s Pie", "casserole"],
    ["Baked Ziti (Easy Pasta Casserole)", "pasta"],
    ["Cajun Chicken Alfredo", "pasta"],
    ["Sourdough Waffles", "pancakes"],
    ["Sourdough Pizza", "pizza"],
    ["Brown Sugar Glazed Salmon", "fish"],
    ["Chicken Fried Rice", "ricebowl"],
    ["Sweet Chili Chicken", "chicken"],
    ["Pot Roast", "meat"],
    ["Chocolate Chip Cookies", "cookie"],
    ["Apple Pie", "cake"],
    ["Steak Bites", "meat"],
    ["Leftover night", "plate"],
  ];
  for (const [title, want] of cases) it(title, () => expect(dishKind(title)).toBe(want));
  it("falls back on the meal type", () => {
    expect(dishKind("Grandma's Special", ["dessert"])).toBe("cake");
    expect(dishKind("Grandma's Special", ["dinner"])).toBe("plate");
  });
});
