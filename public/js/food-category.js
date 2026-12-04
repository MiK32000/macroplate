// Guesses which 3D model (category, and sometimes a color and a variant) suits a food from its
// name, so foods that come from a lookup or from speech still land on the plate as something
// sensible: a Big Mac as a burger, a bowl of Zuppa Toscana as a bowl of soup, a latte as a cup.
// Plain ES module with no browser APIs: the server and the tests import it too.

// A rule's `color` and `variant` are a fixed value or a function of the lower-case name.
// Colors mean: bun / broth / cheese / drink, whatever the model's main part is.
const firstMatch = (table) => (text) => {
  for (const [re, value] of table) if (re.test(text)) return value;
  return null;
};

const SOUP_COLORS = firstMatch([
  [/tomato|bisque|minestrone|marinara/, '#c9552f'],
  [/cream|chowder|potato|toscana|zuppa|cheese|cheddar|clam|mushroom/, '#ead9a8'],
  [/broccoli|spinach|pea\b|peas\b|green|kale|pistou/, '#8aa84a'],
  [/bean|lentil|fagioli|chili|beef|gumbo|stew/, '#a9602f'],
  [/chicken|noodle|broth|miso|consomm|vegetable|veggie/, '#e0b050'],
]);

const DRINK_COLORS = firstMatch([
  [/chocolate|mocha|cocoa/, '#6b3f2a'],
  [/strawberry|berry|raspberry|cherry/, '#f08aa8'],
  [/matcha|green tea|kiwi|spinach/, '#8fb45c'],
  [/lemonade|lemon/, '#f2e46a'],
  [/orange|mango|peach|carrot/, '#f5a623'],
  [/apple juice|apple cider|cider/, '#d9a23a'],
  [/sprite|7 ?up|lemon-lime|ginger ale/, '#d6ecb0'],
  [/cola|coke|pepsi|root beer|dr\.? pepper|soda/, '#4a2c1c'],
  [/latte|cappuccino|macchiato|frappuccino|frappe|flat white/, '#b98a62'],
  [/coffee|espresso|americano|cold brew/, '#6b4328'],
  [/tea|chai/, '#c97c2f'],
  [/vanilla|milkshake|shake|milk|frosty/, '#f3e5c3'],
  [/smoothie|slush|refresher/, '#e9708c'],
  [/beer|ale|lager/, '#e0a030'],
  [/wine|sangria/, '#8c1c3a'],
  [/water/, '#a8d5f2'],
]);

const HOT_DRINK = /\b(coffee|latte|cappuccino|espresso|mocha|americano|macchiato|flat white|tea|chai|cocoa|hot chocolate|cider)\b/;
const COLD_DRINK = /\b(iced|ice|cold|frozen|frappe\w*|blended|shake|milkshake|smoothie|slush\w*|refresher|lemonade|sweet tea|arnold palmer)\b/;

// Order matters: the first rule that matches wins.
const RULES = [
  // Soup first, so "chicken noodle soup" is a soup and not noodles, and "pasta e fagioli" is not pasta.
  {
    category: 'soup',
    re: /\b(soups?|stews?|chowders?|bisques?|broth|minestrone|gumbo|pozole|zuppa|toscana|pasta e fagioli|ribollita|consomm[eé])\b/,
    color: SOUP_COLORS,
    variant: (t) => (/noodle|pasta|tortellini|ravioli|fagioli|ditalini|orzo|rice/.test(t) ? 'noodle' : null),
  },
  { category: 'egg', re: /\b(eggs?|omelet+e?s?|frittata)\b/ },
  { category: 'fish', re: /\b(salmon|tuna|cod|tilapia|fish|shrimps?|prawns?|crab|lobster|sushi|sardines?|haddock|trout|scallops?|calamari)\b/ },
  { category: 'pasta', re: /\b(pasta|spaghetti|noodles?|macaroni|lasagna|ravioli|penne|fettuccine|ramen|mac and cheese|mac & cheese)\b/ },
  { category: 'meat', color: '#cf9244', re: /\b(nuggets?|mcnuggets?|tenders?|fried chicken|chicken strips?|wings?|popcorn chicken)\b/ },
  { category: 'burger', re: /\b(burgers?|hamburgers?|cheeseburgers?|big mac|whopper|quarter pounder|mcdouble|double[ -]double|baconator|sliders?|patty melt)\b/ },
  { category: 'wrap', re: /\b(wraps?|burritos?|crunchwraps?|gordita|tacos?|quesadillas?|gyros?|chalupas?|enchiladas?|fajitas?|taquitos?)\b/ },
  {
    category: 'sandwich',
    re: /\b(sandwich(?:es)?|subs?|hoagies?|hot dogs?|mcchicken|mcrib|panini|cheesesteaks?|po'?boys?)\b/,
    variant: (t) => (/\bhot dogs?\b/.test(t) ? 'hotdog' : null),
  },
  { category: 'bread', re: /\b(croissants?|bread|toast|buns?|biscuits?|rolls?|tortillas?|pitas?|pancakes?|waffles?|muffins?)\b/ },
  { category: 'root', color: '#e8c35b', re: /\b(fries|french fries|hash browns?|tater tots?|onion rings?)\b/ },
  { category: 'root', re: /\b(potato(?:es)?|carrots?|yams?|beets?)\b/ },
  { category: 'pizza', re: /\b(pizzas?)\b/, variant: (t) => (/\b(cheese|margherita|plain|veggie|vegetable|white)\b/.test(t) ? 'plain' : null) },
  { category: 'dairy', re: /\b(cheese|butter)\b/ },
  { category: 'meat', re: /\b(chicken|beef|steak|pork|bacon|sausages?|ham|turkey|ribs?|brisket|meatballs?|patty|lamb|meat)\b/ },
  { category: 'sweet', re: /\b(donuts?|doughnuts?|cookies?|cakes?|brownies?|pies?|candy|cupcakes?|pastr(?:y|ies)|danish|churros?|bagels?)\b/ },
  // After the sweets so "coffee cake" stays a cake, and before fruit so "orange juice" is a drink.
  {
    category: 'drink',
    re: /\b(coffee|latte|cappuccino|espresso|mocha|americano|macchiato|frappuccino|frappe|flat white|tea|chai|cocoa|hot chocolate|cider|soda|cola|coke|pepsi|sprite|root beer|dr\.? pepper|lemonade|juice|milkshakes?|shakes?|smoothies?|slush(?:ie|y|ies)?|refreshers?|cold brew|beer|wine|margaritas?|cocktails?|beverage|drink)\b/,
    color: DRINK_COLORS,
    variant: (t) => (HOT_DRINK.test(t) && !COLD_DRINK.test(t) ? 'hot' : null),
  },
  { category: 'salad', re: /\b(salads?|lettuce|greens|coleslaw|kale|spinach)\b/ },
  { category: 'veggie', re: /\b(broccoli|vegetables?|veggies?|green beans?|cauliflower|corn|peas|asparagus|zucchini|mushrooms?|cabbage|brussels sprouts?)\b/ },
  { category: 'fruit', re: /\b(apples?|bananas?|oranges?|berry|berries|blueberr(?:y|ies)|strawberr(?:y|ies)|grapes?|melon|watermelon|mango|pineapple|peach(?:es)?|pears?|fruit|avocados?|lemon|cherr(?:y|ies))\b/ },
  { category: 'legume', re: /\b(beans?|lentils?|chickpeas?|almonds?|nuts?|peanuts?|cashews?|walnuts?|pistachios?)\b/ },
  { category: 'rice', re: /\b(rice|risotto|oatmeal|oats|cereal|granola|quinoa|couscous|grits|porridge)\b/ },
];

const valueOf = (spec, text) => (typeof spec === 'function' ? spec(text) : spec) ?? null;

/** @returns {{ category: string, color: string|null, variant: string|null }} */
export function guessModel(name) {
  const text = String(name ?? '').toLowerCase();
  for (const rule of RULES) {
    if (rule.re.test(text)) {
      return { category: rule.category, color: valueOf(rule.color, text), variant: valueOf(rule.variant, text) };
    }
  }
  return { category: 'other', color: null, variant: null };
}
