// Shopping for real groceries (see CLAUDE.md > Shopping). A store is anything
// that can turn "yellow onion" into products with a price and take a cart.

// "sample" is the made-up store used until Fred Meyer is connected.
export type StoreId = "fredmeyer" | "walmart" | "sample";

export type Product = {
  id: string; // the store's own id; what its cart takes
  name: string;
  brand?: string | null;
  size?: string | null; // as the store prints it: "16 oz", "3 lb bag", "each"
  price?: number | null; // what it costs today, sale price if on sale
  was?: number | null; // regular price when it's on sale
  byWeight?: boolean; // priced per lb: the count is pounds, not packages
  image?: string | null;
  aisle?: string | null; // "Aisle 12" where the store says
  url?: string | null; // its page on the store's site
};

// One line of the grocery list, as the shop screen needs it.
export type Need = {
  key: string; // the grocery line's key (canonical item|unit)
  name: string; // "Yellow onion"
  qty: number | null;
  unit: string | null;
  amount: string; // "2 lb", "" when the recipe gave none
  from: string[]; // meals it's for
  staple: boolean;
};
