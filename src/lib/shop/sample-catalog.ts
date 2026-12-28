// A small made-up store, used for trying the shop screen when no real store is
// connected (and in tests). Prices are rough SW Washington shelf prices.
// name | brand | size | price | was | byWeight | aisle | search words

import type { Product } from "./types";

const ROWS = `
Yellow Onions|Fresh|3 lb bag|3.49|||Produce|onion onions yellow
Yellow Onion|Fresh|1 lb|1.29||w|Produce|onion onions yellow white sweet
Red Onion|Fresh|1 lb|1.69||w|Produce|onion onions red
Green Onions|Fresh|1 bunch|0.99|||Produce|green onions scallions scallion chives
Garlic|Fresh|each|0.79|||Produce|garlic cloves clove head bulb
Minced Garlic|Spice World|8 oz|3.29|||Produce|garlic minced jar
Russet Potatoes|Fresh|5 lb bag|3.99|4.99||Produce|potato potatoes russet baking
Baby Red Potatoes|Fresh|1.5 lb bag|3.99|||Produce|potato potatoes red baby mini small
Sweet Potatoes|Fresh|1 lb|1.49||w|Produce|sweet potato potatoes yam
Carrots|Fresh|2 lb bag|2.29|||Produce|carrot carrots
Baby Carrots|Fresh|16 oz|1.79|||Produce|carrot carrots baby
Celery|Fresh|1 bunch|1.99|||Produce|celery stalks ribs
Broccoli Crowns|Fresh|1 lb|2.49||w|Produce|broccoli florets crowns
Roma Tomatoes|Fresh|1 lb|1.49||w|Produce|tomato tomatoes roma plum
Tomatoes on the Vine|Fresh|1 lb|2.49||w|Produce|tomato tomatoes vine
Green Bell Pepper|Fresh|each|0.99|||Produce|bell pepper peppers green
Red Bell Pepper|Fresh|each|1.49|||Produce|bell pepper peppers red
Jalapeno Peppers|Fresh|1 lb|1.99||w|Produce|jalapeno jalapeño pepper peppers
Lemons|Fresh|each|0.69|||Produce|lemon lemons juice zest
Limes|Fresh|each|0.39|||Produce|lime limes juice zest
Cilantro|Fresh|1 bunch|0.89|||Produce|cilantro coriander
Italian Parsley|Fresh|1 bunch|1.29|||Produce|parsley italian flat
Fresh Basil|Fresh|0.75 oz|2.49|||Produce|basil leaves
Fresh Thyme|Fresh|0.5 oz|2.49|||Produce|thyme sprigs
Fresh Rosemary|Fresh|0.5 oz|2.49|||Produce|rosemary sprigs
Shiitake Mushrooms|Fresh|5 oz|4.49|||Produce|mushrooms shiitake
Fresh Thyme|Fresh|0.5 oz|2.49|||Produce|thyme sprigs
Fresh Ginger|Fresh|1 lb|4.99||w|Produce|ginger root
Baby Spinach|Fresh|10 oz|3.99|||Produce|spinach baby
Zucchini|Fresh|1 lb|1.79||w|Produce|zucchini squash
English Cucumber|Fresh|each|1.49|||Produce|cucumber cucumbers english
Avocados|Fresh|each|1.25|||Produce|avocado avocados
Bananas|Fresh|1 lb|0.69||w|Produce|banana bananas
Gala Apples|Fresh|3 lb bag|4.99|||Produce|apple apples gala
Strawberries|Fresh|16 oz|3.99|4.99||Produce|strawberry strawberries berries
Ground Beef 80/20|Butcher's Cut|1 lb|5.49|||Meat|ground beef hamburger 80 lean
Ground Beef 93/7|Butcher's Cut|1 lb|7.49|||Meat|ground beef hamburger 93 lean
Beef Sirloin, Thin Sliced|Butcher's Cut|1 lb|9.99||w|Meat|beef sirloin steak sliced stir fry
Ground Turkey|Jennie-O|1 lb|4.99|||Meat|ground turkey
Chicken Breasts, Boneless Skinless|Fresh|1 lb|3.99||w|Meat|chicken breast breasts boneless skinless
Chicken Thighs, Boneless Skinless|Fresh|1 lb|3.49||w|Meat|chicken thigh thighs boneless skinless
Rotisserie Chicken|Deli|each|6.99|||Meat|rotisserie chicken whole cooked
Top Sirloin Steak|Butcher's Cut|1 lb|9.99||w|Meat|sirloin steak beef
Chuck Roast|Butcher's Cut|1 lb|7.99||w|Meat|chuck roast pot beef
Atlantic Salmon Fillet|Seafood Counter|1 lb|10.99||w|Meat|salmon fillet filet fish
Raw Shrimp, Peeled|Seafood|16 oz|8.99|10.99||Frozen|shrimp prawns raw peeled
Bacon|Hormel|16 oz|6.49|||Meat|bacon slices
Italian Sausage|Johnsonville|19 oz|5.99|||Meat|sausage italian pork
Polska Kielbasa|Hillshire Farm|14 oz|4.49|4.99||Meat|kielbasa sausage smoked polish
Whole Milk|Darigold|1 gal|4.29|||Dairy|milk whole
2% Milk|Darigold|1 gal|4.29|||Dairy|milk 2% reduced
Half & Half|Darigold|1 qt|3.49|||Dairy|half and & cream
Heavy Whipping Cream|Darigold|1 pt|3.99|||Dairy|heavy cream whipping
Buttermilk|Darigold|1 qt|2.99|||Dairy|buttermilk
Unsalted Butter|Tillamook|16 oz|5.49|6.49||Dairy|butter unsalted sticks
Salted Butter|Tillamook|16 oz|5.49|||Dairy|butter salted sticks
Large Eggs|Wilcox|12 ct|3.99|||Dairy|egg eggs large dozen yolks whites
Large Eggs|Wilcox|18 ct|5.49|||Dairy|egg eggs large
Shredded Sharp Cheddar|Tillamook|8 oz|3.99|||Dairy|cheddar cheese shredded sharp
Medium Cheddar Block|Tillamook|16 oz|6.99|||Dairy|cheddar cheese block medium
Shredded Mozzarella|Tillamook|8 oz|3.99|||Dairy|mozzarella cheese shredded
Grated Parmesan|BelGioioso|5 oz|4.49|||Dairy|parmesan cheese grated shredded
Ricotta|Galbani|15 oz|3.99|||Dairy|ricotta cheese
Cream Cheese|Philadelphia|8 oz|3.29|||Dairy|cream cheese neufchatel block
Sour Cream|Darigold|16 oz|2.49|||Dairy|sour cream
Feta Crumbles|Athenos|6 oz|4.49|||Dairy|feta cheese crumbles
Monterey Jack|Tillamook|8 oz|3.99|||Dairy|monterey monterrey jack cheese
Corn Tortillas|Mission|30 ct|3.29|||Bakery|tortilla tortillas corn
Flour Tortillas|Mission|10 ct|3.49|||Bakery|tortilla tortillas flour
Crusty French Bread|Bakery|1 loaf|2.49|||Bakery|bread french crusty baguette loaf
Sandwich Bread|Dave's Killer Bread|27 oz|5.99|||Bakery|bread sandwich sliced wheat
Sourdough Loaf|Bakery Fresh|24 oz|4.99|||Bakery|sourdough bread loaf
Hamburger Buns|Franz|8 ct|3.49|||Bakery|buns hamburger burger
Olive Oil, Extra Virgin|California Olive Ranch|16.9 fl oz|9.99|||Pantry|olive oil extra virgin
Vegetable Oil|Wesson|48 fl oz|5.49|||Pantry|vegetable oil canola neutral
All-Purpose Flour|Gold Medal|5 lb|3.99|||Pantry|flour all purpose all-purpose plain
Granulated Sugar|C&H|4 lb|4.49|||Pantry|sugar granulated white caster
Brown Sugar|C&H|2 lb|3.49|||Pantry|sugar brown light dark
Kosher Salt|Morton|3 lb|3.99|||Pantry|salt kosher sea
Black Pepper|McCormick|3 oz|4.99|||Pantry|pepper black ground
Ground Cumin|McCormick|1.5 oz|3.99|||Pantry|cumin ground
Chili Powder|McCormick|2.5 oz|3.49|||Pantry|chili powder
Paprika|McCormick|2.1 oz|3.49|||Pantry|paprika smoked
Dried Oregano|McCormick|0.75 oz|3.29|||Pantry|oregano dried
Nutritional Yeast|Bragg|4.5 oz|6.99|||Pantry|nutritional yeast nooch
Raw Cashews|Simple Truth|10 oz|6.49|||Pantry|cashews cashew nuts raw
Fresh Parsley Curly|Fresh|1 bunch|1.19|||Produce|parsley curly
Italian Seasoning|McCormick|1.3 oz|3.99|||Pantry|italian seasoning
Cajun Seasoning|McCormick|2.5 oz|3.79|||Pantry|cajun creole seasoning
Sesame Seeds|McCormick|2 oz|3.49|||Pantry|sesame seeds toasted
Garlic Powder|McCormick|3.1 oz|3.99|||Pantry|garlic powder
Onion Powder|McCormick|2.6 oz|3.99|||Pantry|onion powder
Ground Cinnamon|McCormick|2.4 oz|3.49|||Pantry|cinnamon ground
Baking Powder|Clabber Girl|8.1 oz|2.49|||Pantry|baking powder
Baking Soda|Arm & Hammer|16 oz|1.29|||Pantry|baking soda
Vanilla Extract|McCormick|2 fl oz|7.99|||Pantry|vanilla extract
Chicken Broth|Swanson|32 fl oz|2.79|3.29||Pantry|chicken broth stock
Beef Broth|Swanson|32 fl oz|2.79|||Pantry|beef broth stock
Vegetable Broth|Swanson|32 fl oz|2.79|||Pantry|vegetable broth stock veg
Black Beans|S&W|15 oz|1.19|||Pantry|black beans can canned
Pinto Beans|S&W|15 oz|1.19|||Pantry|pinto beans can canned
Kidney Beans|S&W|15 oz|1.19|||Pantry|kidney beans can canned
White Beans, Cannellini|S&W|15 oz|1.29|||Pantry|white beans cannellini navy northern
Butter Beans|S&W|15 oz|1.49|||Pantry|butter beans lima
Diced Tomatoes|Hunt's|14.5 oz|1.29|||Pantry|diced tomatoes can canned petite
Crushed Tomatoes|Hunt's|28 oz|2.29|||Pantry|crushed tomatoes can canned
Tomato Paste|Hunt's|6 oz|0.99|||Pantry|tomato paste
Tomato Sauce|Hunt's|15 oz|1.19|||Pantry|tomato sauce
Marinara Sauce|Rao's|24 oz|7.99|8.99||Pantry|marinara sauce pasta spaghetti
Diced Green Chiles|Old El Paso|4 oz|1.29|||Pantry|green chiles chilies diced
Pumpkin Puree|Libby's|15 oz|2.49|||Pantry|pumpkin puree canned
Evaporated Milk|Carnation|12 fl oz|1.79|||Pantry|evaporated milk
Sweetened Condensed Milk|Eagle Brand|14 oz|3.29|||Pantry|condensed milk sweetened
Coconut Milk|Thai Kitchen|13.66 fl oz|2.49|||Pantry|coconut milk full fat
Penne Pasta|Barilla|16 oz|1.99|||Pantry|pasta penne ziti
Spaghetti|Barilla|16 oz|1.99|||Pantry|pasta spaghetti noodles
Long Grain White Rice|Mahatma|2 lb|2.99|||Pantry|rice white long grain
Ramen Noodles|Maruchan|3 oz|0.45|||Pantry|ramen noodles
Soy Sauce|Kikkoman|10 fl oz|3.29|||Pantry|soy sauce
Rice Vinegar|Marukan|12 fl oz|3.49|||Pantry|rice vinegar
Sriracha|Huy Fong|17 oz|4.99|||Pantry|sriracha hot sauce
Worcestershire Sauce|Lea & Perrins|10 fl oz|4.29|||Pantry|worcestershire sauce
Dijon Mustard|Grey Poupon|8 oz|4.49|||Pantry|dijon mustard
Mayonnaise|Best Foods|30 fl oz|5.99|||Pantry|mayo mayonnaise
Honey|Local Hive|16 oz|7.49|||Pantry|honey
Apricot Preserves|Smucker's|12 oz|3.49|||Pantry|apricot preserves jam
Basil Pesto|Kirkland Style|6.7 oz|4.99|||Pantry|pesto basil
Sun-Dried Tomatoes|California Sun Dry|8.5 oz|4.99|||Pantry|sun-dried sun dried tomatoes
Chimichurri|Gardel's|8 oz|6.99|||Pantry|chimichurri sauce
Teriyaki Sauce|Kikkoman|10 fl oz|3.49|||Pantry|teriyaki sauce
Frozen Corn|Flav-R-Pac|16 oz|1.99|||Frozen|corn frozen kernels
Frozen Peas|Flav-R-Pac|16 oz|1.99|||Frozen|peas frozen
Frozen Peas & Carrots|Flav-R-Pac|16 oz|1.99|||Frozen|peas carrots frozen mixed
Frozen Broccoli Florets|Flav-R-Pac|16 oz|2.29|||Frozen|broccoli frozen florets
Frozen Chopped Onions|Flav-R-Pac|12 oz|2.19|||Frozen|onion onions chopped frozen diced
Orange Juice|Simply|52 fl oz|4.49|||Dairy|orange juice oj
Coffee, Medium Roast|Stumptown|12 oz|12.99|||Pantry|coffee beans ground
Paper Towels|Bounty|6 ct|11.99|||Other|paper towels
Dish Soap|Dawn|19.4 fl oz|3.99|||Other|dish soap
Plain Bagels|Franz|6 ct|3.99|||Bakery|bagels bagel
Peanut Butter|Adams|16 oz|4.49|||Pantry|peanut butter
`;

export type SampleProduct = Product & { words: string[] };

export const SAMPLE: SampleProduct[] = ROWS.trim().split("\n").map((row) => {
  const [name, brand, size, price, was, w, aisle, words] = row.split("|");
  return {
    // from the name and size, so adding a row never changes another product's id
    id: `s-${`${name} ${size}`.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
    name, brand: brand === "Fresh" ? null : brand, size, price: Number(price), was: was ? Number(was) : null,
    byWeight: w === "w", aisle, image: null, url: null,
    words: `${name} ${words}`.toLowerCase().split(/[^a-z0-9%]+/).filter(Boolean),
  };
});
