// Walmart has no way for an app to search its shelves or fill a cart for a
// shopper, so this side works with links: a search link per item, and one
// add-to-cart link for the items whose product page has been saved before.
// (walmart.io/docs/atc/v1/add-to-cart)

import type { Product } from "./types";

export const walmartSearchUrl = (term: string) => `https://www.walmart.com/search?q=${encodeURIComponent(term)}`;

// A pasted product link -> the product. "walmart.com/ip/Great-Value-Whole-Milk-1-Gallon/10450114"
export function parseWalmartLink(text: string): Product | null {
  const m = text.trim().match(/walmart\.com\/ip\/(?:([^/?#]+)\/)?(\d{5,14})(?:[/?#]|$)/i);
  if (!m) return null;
  let name = "Walmart item";
  if (m[1]) {
    try {
      name = decodeURIComponent(m[1]).replace(/-/g, " ").replace(/\s+/g, " ").trim() || name;
    } catch {}
  }
  return { id: m[2], name, url: `https://www.walmart.com/ip/${m[2]}` };
}

// One link that puts everything in the cart. If Walmart can't add one of them
// it drops the lot, so only saved products go in. Whole numbers only.
export function walmartCartUrl(items: { id: string; count: number }[]): string | null {
  const ok = items.filter((i) => /^\d{5,14}$/.test(i.id) && i.count >= 1);
  if (ok.length === 0) return null;
  const list = ok.map((i) => (Math.round(i.count) > 1 ? `${i.id}_${Math.round(i.count)}` : i.id)).join(",");
  return `https://www.walmart.com/sc/cart/addToCart?items=${list}`;
}
