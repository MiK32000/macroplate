import { CATEGORY_META, PRESETS } from './foods.js';

// The 3D looks a food you add yourself can wear: every model the app already has. Each everyday food keeps its
// own model (drawn with the amount you ate, see food-presets.js), the restaurant-style dishes have theirs, and
// "Plain mound" is the shape a food gets when nothing fits. The look picker (model-carousel.js) turns through
// them as a ring, in the order below.
//
// A look is stored on the food as the same three fields every food carries: `category`, `variant` and `color`.
// That is all the plate needs to draw it (food-models.js), so a saved food keeps its look, and nothing else
// has to know the look picker exists.

const PLAIN = { id: 'mound', name: 'Plain mound', category: 'other', variant: null, color: null };

// The models that restaurant search results use and no everyday food has.
const DISHES = [
  { id: 'burger', name: 'Burger', category: 'burger', variant: null, color: null },
  { id: 'sub', name: 'Sub sandwich', category: 'sandwich', variant: null, color: null },
  { id: 'hotdog', name: 'Hot dog', category: 'sandwich', variant: 'hotdog', color: null },
  { id: 'wrap', name: 'Wrap or taco', category: 'wrap', variant: null, color: null },
  { id: 'soup', name: 'Soup', category: 'soup', variant: null, color: null },
  { id: 'noodlesoup', name: 'Noodle soup', category: 'soup', variant: 'noodle', color: null },
];

// Which everyday foods go in which group. Every everyday food must be listed once (a test checks), so a food
// added to the catalogue later cannot be left out of the picker.
const GROUPS = [
  { id: 'plain', label: 'Plain', ids: ['mound'] },
  { id: 'protein', label: 'Meat & fish', ids: ['chicken', 'steak', 'bacon', 'salmon', 'tuna', 'shrimp', 'eggs', 'tofu'] },
  { id: 'grains', label: 'Grains & bread', ids: ['rice', 'pasta', 'oats', 'cereal', 'bread', 'bagel', 'tortilla'] },
  {
    id: 'produce',
    label: 'Fruit & veg',
    ids: ['apple', 'banana', 'orange', 'berries', 'strawberries', 'grapes', 'avocado', 'broccoli', 'salad', 'carrots', 'potato', 'sweetpot'],
  },
  { id: 'pantry', label: 'Dairy & pantry', ids: ['cheddar', 'cottage', 'yogurt', 'butter', 'pbutter', 'hummus', 'beans', 'almonds'] },
  { id: 'sweets', label: 'Sweets', ids: ['donut', 'chocolate', 'icecream'] },
  { id: 'drinks', label: 'Drinks', ids: ['milk', 'oj', 'cola', 'coffee'] },
  { id: 'dishes', label: 'Meals', ids: ['pizza', 'fries', 'burger', 'sub', 'hotdog', 'wrap', 'soup', 'noodlesoup'] },
];

const byId = new Map([
  [PLAIN.id, PLAIN],
  ...PRESETS.map((p) => [p.id, { id: p.id, name: p.name, category: p.category, variant: p.variant ?? null, color: p.color ?? null }]),
  ...DISHES.map((d) => [d.id, d]),
]);

/** Every look, in ring order. Each has the food fields (`category`, `variant`, `color`) plus its `group`. */
export const MODEL_CHOICES = GROUPS.flatMap((group) => group.ids.map((id) => ({ ...byId.get(id), group: group.id })));

/** The groups with where each starts in the ring (`start`) and how many looks it holds, for jumping around. */
export const MODEL_GROUPS = (() => {
  let start = 0;
  return GROUPS.map((g) => {
    const group = { id: g.id, label: g.label, start, count: g.ids.length };
    start += g.ids.length;
    return group;
  });
})();

/** What a food gets when nothing was picked. */
export const DEFAULT_LOOK = MODEL_CHOICES[0];

export const choiceById = (id) => MODEL_CHOICES.find((c) => c.id === id) ?? null;

/** The dot color of a look: its own tint, or its category's. */
export const colorOfChoice = (choice) => choice.color ?? CATEGORY_META[choice.category]?.color ?? CATEGORY_META.other.color;

/** The fields a food carries to wear this look. */
export const lookFields = (choice) => ({ category: choice.category, color: choice.color, variant: choice.variant });

/** The look a saved food wears (from its `category` and `variant`), or the plain mound when it matches none of them. */
export const choiceForFood = (food) => MODEL_CHOICES.find((c) => c.category === food?.category && c.variant === (food?.variant ?? null)) ?? DEFAULT_LOOK;

/** A usual amount in grams, to draw the look on a plate (an everyday food's own serving, else its category's). */
export const sampleGrams = (choice) => PRESETS.find((p) => p.id === choice.id)?.serving ?? CATEGORY_META[choice.category].ref;
