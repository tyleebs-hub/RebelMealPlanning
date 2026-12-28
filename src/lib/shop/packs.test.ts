import { describe, expect, it } from "vitest";
import { howMany, parseSize } from "./packs";
import type { Need, Product } from "./types";

const need = (name: string, qty: number | null, unit: string | null): Need => ({ key: name, name, qty, unit, amount: "", from: [], staple: false });
const prod = (size: string, extra: Partial<Product> = {}): Product => ({ id: "x", name: "x", size, price: 1, ...extra });

describe("package sizes", () => {
  it("reads what stores print", () => {
    expect(parseSize("16 oz")).toEqual({ kind: "wt", amount: 16 });
    expect(parseSize("1.5 lb")).toEqual({ kind: "wt", amount: 24 });
    expect(parseSize("12 fl oz")).toEqual({ kind: "vol", amount: 12 });
    expect(parseSize("1/2 gal")).toEqual({ kind: "vol", amount: 64 });
    expect(parseSize("12 ct")).toEqual({ kind: "count", amount: 12 });
    expect(parseSize("6 x 12 fl oz")).toEqual({ kind: "vol", amount: 72 });
    expect(parseSize("1 dozen")).toEqual({ kind: "count", amount: 12 });
    expect(parseSize("each")).toEqual({ kind: "count", amount: 1 });
    expect(parseSize("big")).toBeNull();
  });
  it("buys enough packages", () => {
    expect(howMany(need("Ground beef", 2, "lb"), prod("1 lb"))).toEqual({ count: 2, sure: true });
    expect(howMany(need("Ground beef", 1, "lb"), prod("16 oz"))).toEqual({ count: 1, sure: true });
    expect(howMany(need("Chicken broth", 6, "cups"), prod("32 fl oz"))).toEqual({ count: 2, sure: true });
    expect(howMany(need("Black beans", 3, "cans"), prod("15 oz"))).toEqual({ count: 3, sure: true });
    expect(howMany(need("Eggs", 14, null), prod("12 ct"))).toEqual({ count: 2, sure: true });
  });
  it("doesn't buy a second package for a spoonful over", () => {
    expect(howMany(need("Butter", 17, "oz"), prod("16 oz"))).toEqual({ count: 1, sure: true });
    expect(howMany(need("Butter", 20, "oz"), prod("16 oz"))).toEqual({ count: 2, sure: true });
  });
  it("turns counted produce into bags and pounds", () => {
    expect(howMany(need("Yellow onion", 3, null), prod("3 lb bag"))).toEqual({ count: 1, sure: true });
    expect(howMany(need("Yellow onion", 3, null), prod("1 lb", { byWeight: true }))).toEqual({ count: 1.5, sure: true });
    expect(howMany(need("Salmon", 2, "lb"), prod("1 lb", { byWeight: true }))).toEqual({ count: 2, sure: true });
    expect(howMany(need("Lemon", 2, null), prod("each"))).toEqual({ count: 2, sure: true });
  });
  it("falls back to one when it can't tell", () => {
    expect(howMany(need("Flour", 2, "cups"), prod("5 lb"))).toEqual({ count: 1, sure: false });
    expect(howMany(need("Parsley", null, null), prod("1 bunch"))).toEqual({ count: 1, sure: false });
  });
});

describe("parts of a thing sold whole", () => {
  it("six cloves is one head of garlic", () => {
    const need = { key: "garlic|cloves", name: "Garlic", qty: 6, unit: "cloves", amount: "6 cloves", from: [], staple: false };
    expect(howMany(need, { id: "g", name: "Garlic", size: "each" }).count).toBe(1);
    expect(howMany({ ...need, qty: 14 }, { id: "g", name: "Garlic", size: "each" }).count).toBe(2);
  });
});

describe("counts that would cost money", () => {
  const need = (name: string, qty: number, unit = "") => ({ key: `${name}|${unit}`, name, qty, unit, amount: "", from: [], staple: false });
  it("one bunch of green onions, however many the recipe counts", () => {
    expect(howMany(need("Green onions", 6), { id: "g", name: "Green Onions", size: "1 bunch" }).count).toBe(1);
  });
  it("doesn't weigh cherry tomatoes like big ones", () => {
    expect(howMany(need("Cherry tomatoes", 20), { id: "c", name: "Cherry Tomatoes", size: "10 oz" }).count).toBe(1);
  });
  it("counts cups of broth against a carton sized in oz", () => {
    expect(howMany(need("Chicken broth", 12, "cups"), { id: "b", name: "Chicken Broth", size: "32 oz" }).count).toBe(3);
  });
  it("buys half a pound of ginger for two teaspoons", () => {
    expect(howMany(need("Grated ginger", 2, "tsp"), { id: "g", name: "Fresh Ginger", size: "1 lb", byWeight: true }).count).toBe(0.5);
  });
});
