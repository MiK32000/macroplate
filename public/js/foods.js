import { microsFromList, scaleMicros } from './nutrients.js';
import { PRESET_MICROS } from './preset-micros.js';

// Food catalogue shared by the log form and the 3D plate.
//
// `category` decides which 3D model is drawn. `ref` is a typical portion in grams:
// a smaller portion draws a smaller model, a larger one fills its slot on the plate.
// `color` is the default tint for that category. `fill` is how much of its slot on the
// plate a typical portion occupies (a lone apple should not be as wide as a steak).

export const CATEGORY_META = {
  meat:   { label: 'Meat & poultry',   color: '#d9a066', ref: 150, fill: 1.0 },
  fish:   { label: 'Fish & seafood',   color: '#f08a6c', ref: 150, fill: 1.0 },
  egg:    { label: 'Eggs',             color: '#ffb703', ref: 100, fill: 0.9 },
  rice:   { label: 'Rice & grains',    color: '#f4eddc', ref: 180, fill: 1.0 },
  pasta:  { label: 'Pasta & noodles',  color: '#f0cf6a', ref: 200, fill: 1.0 },
  bread:  { label: 'Bread',            color: '#c98a4b', ref: 60,  fill: 0.95 },
  veggie: { label: 'Vegetables',       color: '#2f7d32', ref: 100, fill: 0.95 },
  salad:  { label: 'Salad & greens',   color: '#4caf50', ref: 80,  fill: 1.0 },
  root:   { label: 'Roots & potatoes', color: '#ed8b2d', ref: 120, fill: 0.95 },
  fruit:  { label: 'Fruit',            color: '#d32f2f', ref: 150, fill: 0.8 },
  dairy:  { label: 'Cheese & dairy',   color: '#f2b134', ref: 40,  fill: 0.75 },
  legume: { label: 'Beans & legumes',  color: '#5a3a2e', ref: 120, fill: 0.9 },
  sweet:  { label: 'Sweets & baked',   color: '#f48fb1', ref: 60,  fill: 0.8 },
  // Restaurant-style dishes. `color` is the bun / roll / tortilla / cheese / broth / drink.
  burger:   { label: 'Burgers',            color: '#d9993f', ref: 220, fill: 1.0 },
  sandwich: { label: 'Sandwiches & subs',  color: '#d9a35f', ref: 220, fill: 1.0 },
  wrap:     { label: 'Wraps & tacos',      color: '#e2c48a', ref: 200, fill: 1.0 },
  pizza:    { label: 'Pizza',              color: '#f2b134', ref: 110, fill: 1.0 },
  soup:     { label: 'Soup & stew',        color: '#d99a3a', ref: 250, fill: 1.0 },
  drink:    { label: 'Drinks',             color: '#8d5a3b', ref: 350, fill: 0.85 },
  other:  { label: 'Other',            color: '#c9b79c', ref: 200, fill: 0.9 },
};

export const CATEGORIES = Object.keys(CATEGORY_META);

// Nutrition per 100 g (approximate, cooked/ready-to-eat values). Vitamins and minerals are added
// below from preset-micros.js.
const BASE_PRESETS = [
  { id: 'chicken',  name: 'Chicken breast', category: 'meat',   color: '#e0b27a', serving: 142, per100: { calories: 165, protein: 31,  carbs: 0,   fat: 3.6 } },
  { id: 'steak',    name: 'Beef steak',     category: 'meat',   color: '#8a4b32', serving: 170, per100: { calories: 250, protein: 26,  carbs: 0,   fat: 15 } },
  { id: 'salmon',   name: 'Salmon',         category: 'fish',   color: '#f08a6c', serving: 142, per100: { calories: 206, protein: 22,  carbs: 0,   fat: 12 } },
  { id: 'eggs',     name: 'Fried eggs',     category: 'egg',                       serving: 100, per100: { calories: 143, protein: 12.6, carbs: 0.7, fat: 9.5 } },
  { id: 'rice',     name: 'White rice',     category: 'rice',   color: '#f4eddc', serving: 158, per100: { calories: 130, protein: 2.7, carbs: 28,  fat: 0.3 } },
  { id: 'pasta',    name: 'Pasta',          category: 'pasta',                     serving: 210, per100: { calories: 158, protein: 5.8, carbs: 31,  fat: 0.9 } },
  { id: 'bread',    name: 'Bread',          category: 'bread',  color: '#b8793d', serving: 60,  per100: { calories: 265, protein: 9,   carbs: 49,  fat: 3.2 } },
  { id: 'broccoli', name: 'Broccoli',       category: 'veggie',                    serving: 91, per100: { calories: 35,  protein: 2.4, carbs: 7.2, fat: 0.4 } },
  { id: 'salad',    name: 'Garden salad',   category: 'salad',                     serving: 85, per100: { calories: 17,  protein: 1.5, carbs: 3.3, fat: 0.2 } },
  { id: 'carrots',  name: 'Carrots',        category: 'root',                      serving: 99, per100: { calories: 35,  protein: 0.8, carbs: 8.2, fat: 0.2 } },
  { id: 'sweetpot', name: 'Sweet potato',   category: 'root',   color: '#c46a2b', variant: 'lump', serving: 130, per100: { calories: 90, protein: 2, carbs: 21, fat: 0.2 } },
  { id: 'potato',   name: 'Baked potato',   category: 'root',   color: '#c9a46a', variant: 'lump', serving: 173, per100: { calories: 93, protein: 2.5, carbs: 21, fat: 0.1 } },
  { id: 'apple',    name: 'Apple',          category: 'fruit',  color: '#d32f2f', serving: 182, per100: { calories: 52,  protein: 0.3, carbs: 14,  fat: 0.2 } },
  { id: 'banana',   name: 'Banana',         category: 'fruit',  color: '#ffe135', variant: 'banana', serving: 118, per100: { calories: 89, protein: 1.1, carbs: 23, fat: 0.3 } },
  { id: 'orange',   name: 'Orange',         category: 'fruit',  color: '#fb8c00', variant: 'citrus', serving: 131, per100: { calories: 47, protein: 0.9, carbs: 12, fat: 0.1 } },
  { id: 'berries',  name: 'Blueberries',    category: 'fruit',  color: '#3b4a8c', variant: 'berries', serving: 148, per100: { calories: 57, protein: 0.7, carbs: 14, fat: 0.3 } },
  { id: 'cheddar',  name: 'Cheddar cheese', category: 'dairy',  color: '#f2b134', serving: 28,  per100: { calories: 403, protein: 25,  carbs: 1.3, fat: 33 } },
  { id: 'yogurt',   name: 'Greek yogurt',   category: 'other',  color: '#f6f3ea', serving: 170, per100: { calories: 59,  protein: 10,  carbs: 3.6, fat: 0.4 } },
  { id: 'oats',     name: 'Oatmeal',        category: 'other',  color: '#c8a97e', serving: 234, per100: { calories: 71,  protein: 2.5, carbs: 12,  fat: 1.5 } },
  { id: 'beans',    name: 'Black beans',    category: 'legume', color: '#3a2523', serving: 129, per100: { calories: 132, protein: 8.9, carbs: 24,  fat: 0.5 } },
  { id: 'donut',    name: 'Glazed donut',   category: 'sweet',  color: '#f48fb1', serving: 60,  per100: { calories: 421, protein: 4.9, carbs: 51,  fat: 25 } },
  { id: 'milk',     name: 'Whole milk',     category: 'drink',  color: '#efe9da', serving: 244, per100: { calories: 61,  protein: 3.2, carbs: 4.8, fat: 3.3 } },
  { id: 'avocado',  name: 'Avocado',        category: 'fruit',  color: '#5b8c3a', variant: 'citrus', serving: 136, per100: { calories: 160, protein: 2, carbs: 8.5, fat: 14.7 } },
  { id: 'pbutter',  name: 'Peanut butter',  category: 'other',  color: '#c58d4a', serving: 32,  per100: { calories: 588, protein: 25,  carbs: 20,  fat: 50 } },
  { id: 'tuna',     name: 'Canned tuna',    category: 'fish',   color: '#d7a38a', serving: 85,  per100: { calories: 116, protein: 25.5, carbs: 0,  fat: 0.8 } },
  { id: 'bacon',    name: 'Bacon',          category: 'meat',   color: '#a5442e', serving: 24,  per100: { calories: 541, protein: 37,  carbs: 1.4, fat: 42 } },
  { id: 'pizza',    name: 'Pizza slice',    category: 'pizza',  color: '#f2b134', serving: 107, per100: { calories: 266, protein: 11,  carbs: 33,  fat: 10 } },
  { id: 'fries',    name: 'French fries',   category: 'root',   color: '#e8c35b', serving: 113, per100: { calories: 312, protein: 3.4, carbs: 41,  fat: 15 } },
  { id: 'cereal',   name: 'Corn flakes',    category: 'rice',   color: '#e0b45a', serving: 28,  per100: { calories: 357, protein: 7.5, carbs: 84,  fat: 0.4 } },
  { id: 'almonds',  name: 'Almonds',        category: 'legume', color: '#c9a06b', serving: 28,  per100: { calories: 579, protein: 21,  carbs: 22,  fat: 50 } },
  { id: 'chocolate', name: 'Dark chocolate', category: 'other', color: '#4b2e1e', serving: 28,  per100: { calories: 598, protein: 7.8, carbs: 46,  fat: 43 } },
  { id: 'icecream', name: 'Vanilla ice cream', category: 'other', color: '#f6e9c9', serving: 66, per100: { calories: 207, protein: 3.5, carbs: 24,  fat: 11 } },
  { id: 'cola',     name: 'Cola',           category: 'drink',  color: '#4a2c1c', serving: 355, per100: { calories: 42,  protein: 0,   carbs: 10.6, fat: 0 } },
  { id: 'oj',       name: 'Orange juice',   category: 'drink',  color: '#f5a623', serving: 248, per100: { calories: 45,  protein: 0.7, carbs: 10.4, fat: 0.2 } },
  { id: 'coffee',   name: 'Black coffee',   category: 'drink',  color: '#6b4328', variant: 'hot', serving: 237, per100: { calories: 1,   protein: 0.1, carbs: 0,   fat: 0 } },
  { id: 'hummus',   name: 'Hummus',         category: 'other',  color: '#d9b98a', serving: 30,  per100: { calories: 166, protein: 7.9, carbs: 14.3, fat: 9.6 } },
  { id: 'tofu',     name: 'Firm tofu',      category: 'other',  color: '#f1e7c9', serving: 113, per100: { calories: 144, protein: 17.3, carbs: 2.8, fat: 8.7 } },
  { id: 'shrimp',   name: 'Shrimp',         category: 'fish',   color: '#f4a07a', serving: 85,  per100: { calories: 99,  protein: 24,  carbs: 0.2, fat: 0.3 } },
  { id: 'cottage',  name: 'Cottage cheese', category: 'other',  color: '#f4efe0', serving: 113, per100: { calories: 98,  protein: 11.1, carbs: 3.4, fat: 4.3 } },
  { id: 'bagel',    name: 'Bagel',          category: 'sweet',  color: '#d8a35f', serving: 105, per100: { calories: 257, protein: 10,  carbs: 50,  fat: 1.6 } },
  { id: 'tortilla', name: 'Flour tortilla', category: 'bread',  color: '#e8d3a2', serving: 49,  per100: { calories: 304, protein: 8.3, carbs: 50,  fat: 7.9 } },
  { id: 'butter',   name: 'Butter',         category: 'dairy',  color: '#f6e27f', serving: 14,  per100: { calories: 717, protein: 0.9, carbs: 0.1, fat: 81 } },
  { id: 'strawberries', name: 'Strawberries', category: 'fruit', color: '#d63a3a', variant: 'berries', serving: 152, per100: { calories: 32, protein: 0.7, carbs: 7.7, fat: 0.3 } },
  { id: 'grapes',   name: 'Grapes',         category: 'fruit',  color: '#6b3fa0', variant: 'berries', serving: 151, per100: { calories: 69, protein: 0.7, carbs: 18.1, fat: 0.2 } },
];

// Every everyday food has its own 3D model (food-presets.js), named by its id and kept in the food's
// `variant`, so a saved food keeps its model even though records do not store the preset id.
export const PRESETS = BASE_PRESETS.map((p) => {
  const micros = microsFromList(PRESET_MICROS[p.id]);
  return { ...p, variant: p.id, ...(micros ? { per100: { ...p.per100, micros } } : {}) };
});

// Numbers a person copied from a food's nutrition label (data/labels.js) replace the built-in ones, on this device.
// `useLabels` puts them on the everyday foods in place (and restores the built-in numbers of the rest), so every
// screen that reads `preset.per100` sees them; a USDA search result gets them through `withLabelNumbers`.
const BUILT_IN = new Map(PRESETS.map((p) => [p.id, p.per100]));
let labels = {};

/** The food's own vitamins and minerals stay unless the label listed that nutrient too. */
function overlay(base, label) {
  const micros = { ...(base.micros ?? {}), ...(label.per100.micros ?? {}) };
  const { calories, protein, carbs, fat } = label.per100;
  return { calories, protein, carbs, fat, ...(Object.keys(micros).length ? { micros } : {}) };
}

export function useLabels(next) {
  labels = next && typeof next === 'object' ? next : {};
  for (const p of PRESETS) {
    const own = Object.hasOwn(labels, p.id) ? labels[p.id] : null;
    p.per100 = own ? overlay(BUILT_IN.get(p.id), own) : BUILT_IN.get(p.id);
    p.labeled = Boolean(own);
  }
}

/** What the built-in numbers for an everyday food are, ignoring any label (to show what a label would change). */
export const builtInNumbers = (preset) => BUILT_IN.get(preset.id);

/** A search result (menu or packaged food) with the person's label numbers on it, if they scanned one. */
export function withLabelNumbers(item) {
  const own = item?.id && Object.hasOwn(labels, item.id) ? labels[item.id] : null;
  return own ? { ...item, per100: overlay(item.per100, own), labeled: true } : item;
}
// Other ways people say each food, for matching speech ("two eggs", "some toast", "a coke").
export const ALIASES = {
  chicken: ['chicken', 'chicken breast', 'grilled chicken', 'roast chicken'],
  steak: ['steak', 'beef', 'sirloin', 'ground beef', 'beef steak'],
  salmon: ['salmon'],
  eggs: ['egg', 'eggs', 'fried egg', 'fried eggs', 'scrambled eggs', 'boiled egg', 'omelet', 'omelette'],
  rice: ['rice', 'white rice', 'brown rice'],
  pasta: ['pasta', 'spaghetti', 'noodles', 'macaroni', 'penne'],
  bread: ['bread', 'toast'],
  broccoli: ['broccoli'],
  salad: ['salad', 'garden salad', 'lettuce'],
  carrots: ['carrot', 'carrots'],
  sweetpot: ['sweet potato', 'sweet potatoes'],
  potato: ['potato', 'potatoes', 'baked potato'],
  apple: ['apple'],
  banana: ['banana'],
  orange: ['orange'],
  berries: ['blueberries', 'blueberry'],
  cheddar: ['cheese', 'cheddar', 'cheddar cheese'],
  yogurt: ['yogurt', 'yoghurt', 'greek yogurt'],
  oats: ['oatmeal', 'oats', 'porridge'],
  beans: ['beans', 'black beans'],
  donut: ['donut', 'doughnut'],
  milk: ['milk', 'whole milk'],
  avocado: ['avocado'],
  pbutter: ['peanut butter'],
  tuna: ['tuna'],
  bacon: ['bacon'],
  pizza: ['pizza', 'pizza slice', 'cheese pizza', 'pepperoni pizza'],
  fries: ['fries', 'french fries'],
  cereal: ['cereal', 'corn flakes', 'cornflakes'],
  almonds: ['almonds', 'almond'],
  chocolate: ['chocolate', 'dark chocolate'],
  icecream: ['ice cream'],
  cola: ['cola', 'coke', 'soda', 'pepsi', 'soft drink'],
  oj: ['orange juice', 'oj'],
  coffee: ['coffee', 'black coffee'],
  hummus: ['hummus'],
  tofu: ['tofu'],
  shrimp: ['shrimp', 'prawns'],
  cottage: ['cottage cheese'],
  bagel: ['bagel'],
  tortilla: ['tortilla'],
  butter: ['butter'],
  strawberries: ['strawberries', 'strawberry'],
  grapes: ['grapes', 'grape'],
};

// Grams in common household units, where they differ from the default serving.
// `piece` is one item or slice, `cup` a measuring cup, `tbsp` a tablespoon.
export const UNITS = {
  eggs: { piece: 50 }, banana: { piece: 118 }, apple: { piece: 182 }, orange: { piece: 131 },
  bread: { piece: 30 }, tortilla: { piece: 49 }, bagel: { piece: 105 }, donut: { piece: 60 },
  pizza: { piece: 107 }, bacon: { piece: 8 }, avocado: { piece: 136 }, carrots: { piece: 61 },
  cheddar: { piece: 28 }, potato: { piece: 173 }, sweetpot: { piece: 130 }, strawberries: { piece: 12, cup: 152 },
  grapes: { piece: 5, cup: 151 }, almonds: { piece: 1.2 },
  rice: { cup: 158 }, pasta: { cup: 140 }, oats: { cup: 234 }, milk: { cup: 244 }, yogurt: { cup: 245 },
  oj: { cup: 248 }, coffee: { cup: 237 }, cola: { cup: 240 }, berries: { cup: 148 }, broccoli: { cup: 91 },
  beans: { cup: 172 }, cereal: { cup: 28 }, cottage: { cup: 226 }, icecream: { cup: 132 },
  pbutter: { tbsp: 16 }, butter: { tbsp: 14 }, hummus: { tbsp: 15 },
};

/** Default amount (g) for a preset: the user's own setting if they changed it, else the built-in serving. */
export function servingFor(preset, settings) {
  const own = settings?.servings?.[preset.id];
  return Number.isFinite(own) && own > 0 ? own : preset.serving;
}

const round1 = (n) => Math.round(n * 10) / 10;

/**
 * Macros for `grams` of a food that has per-100 g values, plus its vitamins and minerals
 * (`micros`) when the food has them.
 */
export function macrosFor(per100, grams) {
  const k = (Number(grams) || 0) / 100;
  const out = {
    calories: Math.round(per100.calories * k),
    protein: round1(per100.protein * k),
    carbs: round1(per100.carbs * k),
    fat: round1(per100.fat * k),
  };
  const micros = scaleMicros(per100.micros, grams);
  if (micros) out.micros = micros;
  return out;
}
