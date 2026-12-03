// Guesses which 3D model (category, and sometimes a color) suits a food from its name, so foods
// that come from a lookup or from speech still land on the plate as something sensible.
// Plain ES module with no browser APIs: the server and the tests import it too.

// Order matters: the first rule that matches wins.
const RULES = [
  { category: 'egg', re: /\b(eggs?|omelet+e?s?|frittata)\b/ },
  { category: 'fish', re: /\b(salmon|tuna|cod|tilapia|fish|shrimps?|prawns?|crab|lobster|sushi|sardines?|haddock|trout|scallops?|calamari)\b/ },
  { category: 'pasta', re: /\b(pasta|spaghetti|noodles?|macaroni|lasagna|ravioli|penne|fettuccine|ramen|mac and cheese|mac & cheese)\b/ },
  { category: 'meat', color: '#cf9244', re: /\b(nuggets?|mcnuggets?|tenders?|fried chicken|chicken strips?|wings?|popcorn chicken)\b/ },
  { category: 'bread', re: /\b(sandwich(?:es)?|burgers?|hamburgers?|cheeseburgers?|big mac|whopper|quarter pounder|mcchicken|mcdouble|wraps?|burritos?|crunchwrap|gordita|tacos?|quesadillas?|subs?|hoagies?|hot dogs?|croissants?|bread|toast|buns?|biscuits?|rolls?|tortillas?|pitas?|pancakes?|waffles?|muffins?)\b/ },
  { category: 'root', color: '#e8c35b', re: /\b(fries|french fries|hash browns?|tater tots?|onion rings?)\b/ },
  { category: 'root', re: /\b(potato(?:es)?|carrots?|yams?|beets?)\b/ },
  { category: 'dairy', color: '#e9a23b', re: /\b(pizzas?)\b/ },
  { category: 'dairy', re: /\b(cheese|butter)\b/ },
  { category: 'meat', re: /\b(chicken|beef|steak|pork|bacon|sausages?|ham|turkey|ribs?|brisket|meatballs?|patty|lamb|meat)\b/ },
  { category: 'sweet', re: /\b(donuts?|doughnuts?|cookies?|cakes?|brownies?|pies?|candy|cupcakes?|pastr(?:y|ies)|danish|churros?|bagels?)\b/ },
  { category: 'salad', re: /\b(salads?|lettuce|greens|coleslaw|kale|spinach)\b/ },
  { category: 'veggie', re: /\b(broccoli|vegetables?|veggies?|green beans?|cauliflower|corn|peas|asparagus|zucchini|mushrooms?|cabbage|brussels sprouts?)\b/ },
  { category: 'fruit', re: /\b(apples?|bananas?|oranges?|berry|berries|blueberr(?:y|ies)|strawberr(?:y|ies)|grapes?|melon|watermelon|mango|pineapple|peach(?:es)?|pears?|fruit|avocados?|lemon|cherr(?:y|ies))\b/ },
  { category: 'legume', re: /\b(beans?|lentils?|chickpeas?|almonds?|nuts?|peanuts?|cashews?|walnuts?|pistachios?)\b/ },
  { category: 'rice', re: /\b(rice|risotto|oatmeal|oats|cereal|granola|quinoa|couscous|grits|porridge)\b/ },
];

/** @returns {{ category: string, color: string|null, variant: string|null }} */
export function guessModel(name) {
  const text = String(name ?? '').toLowerCase();
  for (const rule of RULES) {
    if (rule.re.test(text)) return { category: rule.category, color: rule.color ?? null, variant: null };
  }
  return { category: 'other', color: null, variant: null };
}
