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
  other:  { label: 'Other',            color: '#c9b79c', ref: 200, fill: 0.9 },
};

export const CATEGORIES = Object.keys(CATEGORY_META);

// Nutrition per 100 g (approximate, cooked/ready-to-eat values).
export const PRESETS = [
  { id: 'chicken',  name: 'Chicken breast', category: 'meat',   color: '#e0b27a', serving: 150, per100: { calories: 165, protein: 31,  carbs: 0,   fat: 3.6 } },
  { id: 'steak',    name: 'Beef steak',     category: 'meat',   color: '#8a4b32', serving: 170, per100: { calories: 250, protein: 26,  carbs: 0,   fat: 15 } },
  { id: 'salmon',   name: 'Salmon',         category: 'fish',   color: '#f08a6c', serving: 150, per100: { calories: 206, protein: 22,  carbs: 0,   fat: 12 } },
  { id: 'eggs',     name: 'Fried eggs',     category: 'egg',                       serving: 100, per100: { calories: 143, protein: 12.6, carbs: 0.7, fat: 9.5 } },
  { id: 'rice',     name: 'White rice',     category: 'rice',   color: '#f4eddc', serving: 180, per100: { calories: 130, protein: 2.7, carbs: 28,  fat: 0.3 } },
  { id: 'pasta',    name: 'Pasta',          category: 'pasta',                     serving: 200, per100: { calories: 158, protein: 5.8, carbs: 31,  fat: 0.9 } },
  { id: 'bread',    name: 'Bread',          category: 'bread',  color: '#b8793d', serving: 60,  per100: { calories: 265, protein: 9,   carbs: 49,  fat: 3.2 } },
  { id: 'broccoli', name: 'Broccoli',       category: 'veggie',                    serving: 100, per100: { calories: 35,  protein: 2.4, carbs: 7.2, fat: 0.4 } },
  { id: 'salad',    name: 'Garden salad',   category: 'salad',                     serving: 100, per100: { calories: 17,  protein: 1.5, carbs: 3.3, fat: 0.2 } },
  { id: 'carrots',  name: 'Carrots',        category: 'root',                      serving: 100, per100: { calories: 35,  protein: 0.8, carbs: 8.2, fat: 0.2 } },
  { id: 'sweetpot', name: 'Sweet potato',   category: 'root',   color: '#c46a2b', variant: 'lump', serving: 150, per100: { calories: 90, protein: 2, carbs: 21, fat: 0.2 } },
  { id: 'potato',   name: 'Baked potato',   category: 'root',   color: '#c9a46a', variant: 'lump', serving: 170, per100: { calories: 93, protein: 2.5, carbs: 21, fat: 0.1 } },
  { id: 'apple',    name: 'Apple',          category: 'fruit',  color: '#d32f2f', serving: 180, per100: { calories: 52,  protein: 0.3, carbs: 14,  fat: 0.2 } },
  { id: 'banana',   name: 'Banana',         category: 'fruit',  color: '#ffe135', variant: 'banana', serving: 120, per100: { calories: 89, protein: 1.1, carbs: 23, fat: 0.3 } },
  { id: 'orange',   name: 'Orange',         category: 'fruit',  color: '#fb8c00', variant: 'citrus', serving: 130, per100: { calories: 47, protein: 0.9, carbs: 12, fat: 0.1 } },
  { id: 'berries',  name: 'Blueberries',    category: 'fruit',  color: '#3b4a8c', variant: 'berries', serving: 100, per100: { calories: 57, protein: 0.7, carbs: 14, fat: 0.3 } },
  { id: 'cheddar',  name: 'Cheddar cheese', category: 'dairy',  color: '#f2b134', serving: 40,  per100: { calories: 403, protein: 25,  carbs: 1.3, fat: 33 } },
  { id: 'yogurt',   name: 'Greek yogurt',   category: 'other',  color: '#f6f3ea', serving: 170, per100: { calories: 59,  protein: 10,  carbs: 3.6, fat: 0.4 } },
  { id: 'oats',     name: 'Oatmeal',        category: 'other',  color: '#c8a97e', serving: 240, per100: { calories: 71,  protein: 2.5, carbs: 12,  fat: 1.5 } },
  { id: 'beans',    name: 'Black beans',    category: 'legume', color: '#3a2523', serving: 120, per100: { calories: 132, protein: 8.9, carbs: 24,  fat: 0.5 } },
  { id: 'donut',    name: 'Glazed donut',   category: 'sweet',  color: '#f48fb1', serving: 60,  per100: { calories: 421, protein: 4.9, carbs: 51,  fat: 25 } },
];

/** Default amount (g) for a preset: the user's own setting if they changed it, else the built-in serving. */
export function servingFor(preset, settings) {
  const own = settings?.servings?.[preset.id];
  return Number.isFinite(own) && own > 0 ? own : preset.serving;
}

const round1 = (n) => Math.round(n * 10) / 10;

/** Macros for `grams` of a food that has per-100 g values. */
export function macrosFor(per100, grams) {
  const k = (Number(grams) || 0) / 100;
  return {
    calories: Math.round(per100.calories * k),
    protein: round1(per100.protein * k),
    carbs: round1(per100.carbs * k),
    fat: round1(per100.fat * k),
  };
}
