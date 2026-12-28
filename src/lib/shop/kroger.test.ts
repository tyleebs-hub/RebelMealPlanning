import { describe, expect, it, vi } from "vitest";
vi.mock("server-only", () => ({}));
vi.mock("@/lib/supabase/admin", () => ({ getSupabaseAdmin: () => ({}) }));
import { fromKroger } from "./kroger";
import { parseWalmartLink, walmartCartUrl } from "./walmart";

describe("Fred Meyer products", () => {
  it("reads a product the way Kroger sends it", () => {
    const p = fromKroger({
      productId: "0001111041700", upc: "0001111041700", description: "Kroger 2% Reduced Fat Milk", brand: "Kroger",
      productPageURI: "/p/kroger-2-reduced-fat-milk/0001111041700",
      images: [{ perspective: "front", featured: true, sizes: [{ size: "large", url: "L" }, { size: "medium", url: "M" }] }],
      aisleLocations: [{ description: "Dairy", number: "35" }],
      items: [{ size: "1 gal", soldBy: "UNIT", price: { regular: 3.99, promo: 2.99 } }],
    });
    expect(p).toMatchObject({ id: "0001111041700", name: "Kroger 2% Reduced Fat Milk", size: "1 gal", price: 2.99, was: 3.99, byWeight: false, image: "M", aisle: "Dairy 35", url: "https://www.fredmeyer.com/p/kroger-2-reduced-fat-milk/0001111041700" });
  });
  it("handles no sale, sold by weight, and no price at all", () => {
    expect(fromKroger({ productId: "1", items: [{ size: "1 lb", soldBy: "WEIGHT", price: { regular: 1.29, promo: 0 } }] })).toMatchObject({ price: 1.29, was: null, byWeight: true });
    expect(fromKroger({ productId: "2", description: "Thing" })).toMatchObject({ id: "2", price: null, size: null });
  });
});

describe("Walmart links", () => {
  it("reads a pasted product link", () => {
    expect(parseWalmartLink("https://www.walmart.com/ip/Great-Value-Whole-Milk-1-Gallon/10450114?athbdg=L1200")).toEqual({ id: "10450114", name: "Great Value Whole Milk 1 Gallon", url: "https://www.walmart.com/ip/10450114" });
    expect(parseWalmartLink("walmart.com/ip/10450114")?.id).toBe("10450114");
    expect(parseWalmartLink("https://www.walmart.com/search?q=milk")).toBeNull();
  });
  it("builds one add-to-cart link", () => {
    expect(walmartCartUrl([{ id: "10450114", count: 2 }, { id: "44390948", count: 1 }])).toBe("https://www.walmart.com/sc/cart/addToCart?items=10450114_2,44390948");
    expect(walmartCartUrl([{ id: "nope", count: 1 }])).toBeNull();
  });
});
