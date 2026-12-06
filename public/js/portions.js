// Serving sizes people actually use: "2 slices", "1 cup", "5 oz", "1 can". Plain module (no
// browser APIs) so it is easy to test. Everything is stored in grams; a portion is just a
// named number of grams to count in.
//
//   option = { key, label, grams, step, plural }
//     label   the singular name ("slice", "cup", "fl oz")
//     grams   grams in one of them
//     step    how much the count moves by: whole numbers for things you count, quarters for cups
//     plural  true when "label" can be made plural by us ("slices"); false for names that came from USDA

import { UNITS } from './foods.js';

export const OZ = 28.35;          // grams in one ounce of food
const FLOZ = 29.57;               // grams in one US fluid ounce of a drink that weighs about what water does
const CUP_GRAMS = 240;

export const GRAM_OPTION = Object.freeze({ key: 'g', label: 'g', grams: 1, step: 5, plural: false });

// What one "piece" is called for each built-in food that comes in pieces.
const PIECE_NAMES = {
  eggs: 'egg', banana: 'banana', apple: 'apple', orange: 'orange', bread: 'slice', tortilla: 'tortilla', bagel: 'bagel',
  donut: 'donut', pizza: 'slice', bacon: 'slice', avocado: 'avocado', carrots: 'carrot', cheddar: 'slice', potato: 'potato',
  sweetpot: 'sweet potato', strawberries: 'strawberry', grapes: 'grape', almonds: 'almond',
};

// Foods with a unit of their own beyond pieces, cups and spoons.
const EXTRA_UNITS = { cola: { can: 355 } };

// How much is filled in by default: [unit, count]. The grams for it are the food's `serving`.
export const DEFAULT_PORTIONS = {
  chicken: ['oz', 5], steak: ['oz', 6], salmon: ['oz', 5], eggs: ['piece', 2], rice: ['cup', 1], pasta: ['cup', 1.5],
  bread: ['piece', 2], broccoli: ['cup', 1], salad: ['oz', 3], carrots: ['oz', 3.5], sweetpot: ['piece', 1], potato: ['piece', 1],
  apple: ['piece', 1], banana: ['piece', 1], orange: ['piece', 1], berries: ['cup', 1], cheddar: ['piece', 1], yogurt: ['oz', 6],
  oats: ['cup', 1], beans: ['cup', 0.75], donut: ['piece', 1], milk: ['cup', 1], avocado: ['piece', 1], pbutter: ['tbsp', 2],
  tuna: ['oz', 3], bacon: ['piece', 3], pizza: ['piece', 1], fries: ['oz', 4], cereal: ['cup', 1], almonds: ['oz', 1],
  chocolate: ['oz', 1], icecream: ['cup', 0.5], cola: ['can', 1], oj: ['cup', 1], coffee: ['cup', 1], hummus: ['tbsp', 2],
  tofu: ['oz', 4], shrimp: ['oz', 3], cottage: ['cup', 0.5], bagel: ['piece', 1], tortilla: ['piece', 1], butter: ['tbsp', 1],
  strawberries: ['cup', 1], grapes: ['cup', 1],
};

const IRREGULAR = { potato: 'potatoes', 'sweet potato': 'sweet potatoes', strawberry: 'strawberries', 'fl oz': 'fl oz', oz: 'oz', tbsp: 'tbsp', g: 'g' };

export function pluralize(label, count) {
  return Number(count) === 1 ? label : IRREGULAR[label] ?? `${label}s`;
}

/** 1.5 -> "1.5", 2 -> "2", 0.333 -> "0.33" */
export const formatCount = (n) => String(Math.round(Number(n) * 100) / 100);

const round1 = (n) => Math.round(n * 10) / 10;

/** The options for a built-in food, its usual unit first and grams last. */
export function presetPortions(preset) {
  const own = UNITS[preset.id] ?? {};
  const extra = EXTRA_UNITS[preset.id] ?? {};
  const drink = preset.category === 'drink';
  const all = [];
  if (own.piece) all.push({ key: 'piece', label: PIECE_NAMES[preset.id] ?? 'piece', grams: own.piece, step: 1, plural: true });
  if (extra.can) all.push({ key: 'can', label: 'can', grams: extra.can, step: 1, plural: true });
  if (own.cup) all.push({ key: 'cup', label: 'cup', grams: own.cup, step: 0.25, plural: true });
  if (own.tbsp) all.push({ key: 'tbsp', label: 'tbsp', grams: own.tbsp, step: 0.5, plural: true });
  if (drink) all.push({ key: 'floz', label: 'fl oz', grams: own.cup ? own.cup / 8 : FLOZ, step: 1, plural: true });
  else all.push({ key: 'oz', label: 'oz', grams: OZ, step: 0.5, plural: true });

  const first = DEFAULT_PORTIONS[preset.id]?.[0];
  const primary = all.find((o) => o.key === first);
  const ordered = primary ? [primary, ...all.filter((o) => o !== primary)] : all;
  return [...ordered, GRAM_OPTION];
}

/** The amount filled in for a built-in food: { option, count }. A serving the user set (in grams) is shown in the best-fitting unit. */
export function defaultAmount(preset, settings) {
  const options = presetPortions(preset);
  const own = settings?.servings?.[preset.id];
  if (Number.isFinite(own) && own > 0) return fitPortion(options, own);
  const [, count] = DEFAULT_PORTIONS[preset.id] ?? [];
  return count ? { option: options[0], count } : fitPortion(options, preset.serving);
}

/**
 * Shows `grams` in the first option that makes a tidy count of it (within a gram), else in grams.
 * 142 g of chicken is "5 oz"; 150 g is "150 g".
 */
export function fitPortion(options, grams) {
  for (const option of options) {
    if (option.key === 'g') continue;
    const count = grams / option.grams;
    const tidy = Math.round(count / option.step) * option.step;
    if (tidy >= option.step && Math.abs(count - tidy) * option.grams <= 1) return { option, count: Math.round(tidy * 1000) / 1000 };
  }
  return { option: GRAM_OPTION, count: round1(grams) };
}

/** The same grams in another unit, to the nearest step: switching from 1 cup to fl oz gives 8. */
export function convertCount(grams, option) {
  const count = grams / option.grams;
  if (option.key === 'g') return round1(count); // grams stay exact
  return Math.round(Math.max(option.step, Math.round(count / option.step) * option.step) * 1000) / 1000;
}

/** "2 slices", "1 cup", "5 oz": how the amount is described on screens. Null for plain grams. */
export function describeAmount(option, count) {
  if (!option || option.key === 'g') return null;
  const name = String(option.label).replace(/\s*\(.*\)\s*$/, '').trim(); // "sandwich (219 g)" -> "sandwich"
  return `${formatCount(count)} ${option.plural ? pluralize(name, count) : name}`;
}

/** Every option's text for the current count: "slice" becomes "slices" when you ask for two. */
export const optionText = (option, count) => (option.plural ? pluralize(option.label, count) : option.label);

/** USDA writes "1 sandwich (219 g)": the leading 1 is the count box's job, so it is dropped. */
export function cleanPortionLabel(label) {
  return String(label ?? '').replace(/^1(?:\.0+)?\s+(?=\D)/, '').trim();
}

function stepFor(label) {
  if (/\bcups?\b/i.test(label)) return 0.25;
  if (/\b(tbsp|tablespoons?|tsp|teaspoons?|oz|ounces?)\b/i.test(label)) return 0.5;
  return 1;
}

/**
 * Options for a looked-up food: the portions USDA lists for it, then ounces (or fluid ounces and cups
 * for drinks) and grams, so there is always a familiar unit to choose.
 * `portions` is [{ label, grams }].
 */
export function lookupPortions(portions, category) {
  const options = [];
  const seen = new Set();
  portions.forEach((p, i) => {
    const label = cleanPortionLabel(p.label);
    if (!label || !(p.grams > 0) || seen.has(label.toLowerCase())) return;
    seen.add(label.toLowerCase());
    options.push({ key: `p${i}`, label, grams: p.grams, step: stepFor(label), plural: false });
  });
  const has = (re) => options.some((o) => re.test(o.label));
  if (category === 'drink') {
    if (!has(/^fl\.? ?oz/i)) options.push({ key: 'floz', label: 'fl oz', grams: FLOZ, step: 1, plural: true });
    if (!has(/^cups?\b/i)) options.push({ key: 'cup', label: 'cup', grams: CUP_GRAMS, step: 0.25, plural: true });
  } else if (!has(/^oz\b/i)) {
    options.push({ key: 'oz', label: 'oz', grams: OZ, step: 0.5, plural: true });
  }
  return [...options, GRAM_OPTION];
}

/** Options for a food whose source is not known (an imported or picked entry): ounces or fluid ounces, and grams. */
export const genericPortions = (category) => lookupPortions([], category);

/** The grams filled in by default for a built-in food (checked against its `serving` by the tests). */
export function defaultGrams(preset) {
  const { option, count } = defaultAmount(preset, null);
  return Math.round(option.grams * count);
}
