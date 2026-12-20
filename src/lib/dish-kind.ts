// What a dish is, read from its name, so a recipe with no photo can still get a
// picture of roughly the right thing. Order matters: the form of the dish (soup,
// taco, pasta) wins over what's in it (chicken, beef).

export type DishKind =
  | "drink" | "soup" | "pancakes" | "noodles" | "taco" | "burger" | "pizza" | "sandwich"
  | "pasta" | "casserole" | "cookie" | "cake" | "salad" | "ricebowl" | "shrimp" | "fish"
  | "chicken" | "sausage" | "meat" | "egg" | "bread" | "veg" | "pot" | "plate";

const words = (list: string) => new RegExp(`\\b(${list})(s|es)?\\b`, "i");

const RULES: [DishKind, RegExp][] = [
  ["drink", words("smoothie|latte|lemonade|coffee|cocktail|margarita|mojito|juice|punch|cocoa|hot chocolate|milkshake|tea|cider|soda|drink|frappe|mocktail|eggnog")],
  ["soup", words("soup|stew|chowder|bisque|curry|pozole|gumbo|dal|minestrone|goulash|chili(?! (sauce|oil|powder|crisp|lime|garlic|chicken|shrimp|salmon))")],
  ["pancakes", words("pancake|waffle|french toast|crepe|hotcake")],
  ["noodles", words("ramen|lo mein|pad thai|udon|pho|chow mein|soba|noodle")],
  ["taco", words("taco|tostada|fajita|quesadilla|burrito|enchilada|nacho|carnitas|taquito|chimichanga|tamale")],
  ["burger", words("burger|hamburger|cheeseburger|in[ -]n[ -]out|slider|sloppy joe|mcdonald'?|five guys")],
  ["pizza", words("pizza|flatbread|calzone|stromboli|domino'?|papa murphy'?")],
  ["sandwich", words("sandwich|sandwiche|grilled cheese|panini|wrap|sub|blt|melt|hoagie|po'? ?boy|reuben|gyro|toast|club")],
  ["pasta", words("pasta|spaghetti|alfredo|lasagna|ziti|penne|fettuccine|linguine|mac (n|and|&|'n'?) cheese|macaroni|orzo|gnocchi|ravioli|tortellini|stroganoff|carbonara|bolognese|rigatoni|marinara|tetrazzini")],
  ["casserole", words("casserole|pot pie|shepherd'?s?|cottage pie|gratin|bake|hotdish")],
  ["cookie", /\b(cookies?|brownies?|blondies?|bars|snickerdoodles?|macarons?|biscotti|fudge|granola)\b/i],
  ["cake", words("cake|cupcake|cheesecake|pie|tart|cobbler|crisp|crumble|pudding|frosting|ice cream|donut|doughnut|cinnamon roll|muffin|truffle|trifle|tiramisu|mousse|custard|sundae|parfait")],
  ["salad", words("salad|slaw")],
  ["ricebowl", words("fried rice|rice bowl|bowl|stir[- ]?fry|risotto|paella|jambalaya|bibimbap|pilaf|teriyaki")],
  ["shrimp", words("shrimp|prawn|scampi|crab|lobster|scallop")],
  ["fish", words("salmon|fish|cod|tilapia|tuna|halibut|trout|mahi|sushi|poke")],
  ["chicken", words("chicken|turkey|wing|drumstick|thanksgiving|chick[- ]fil[- ]a|nugget|tender")],
  ["sausage", words("kielbasa|sausage|bratwurst|brat|hot dog|corn dog|chorizo")],
  ["meat", words("steak|beef|roast|brisket|pork|rib|meatloaf|meatball|lamb|sirloin|chop|ham|bacon|carne|bulgogi|tri[- ]tip|barbacoa")],
  ["egg", words("egg|omelet|omelette|frittata|quiche|scramble|shakshuka|benedict")],
  ["bread", words("bread|sourdough|roll|biscuit|bagel|focaccia|loaf|bun|baguette|scone|naan|tortilla|pretzel|cornbread")],
  ["ricebowl", words("rice|quinoa|couscous")],
  ["veg", words("broccoli|brussels sprout|asparagus|green bean|zucchini|cauliflower|eggplant|kale|spinach|carrot|squash|potato|potatoe|fries|veggie|vegetable|corn|cabbage|pepper")],
  ["pot", words("bean|lentil|chickpea|crock ?pot|slow cooker|instant pot|dutch oven")],
];

const BY_MEAL: [string, DishKind][] = [["dessert", "cake"], ["drink", "drink"], ["breakfast", "egg"], ["side", "veg"]];

export function dishKind(title: string, mealTypes: readonly string[] = []): DishKind {
  const t = title.replace(/[’‘]/g, "'");
  for (const [kind, re] of RULES) if (re.test(t)) return kind;
  for (const [meal, kind] of BY_MEAL) if (mealTypes.includes(meal)) return kind;
  return "plate";
}
