import { cleanCustomFoods, listCustomFoods } from './data/custom-foods.js';

// The foods this person added themselves and kept ("Your foods"), loaded when the app opens and kept up to date
// whenever one is added, edited or removed. The food chooser and Settings read them from here, so neither has to
// wait for the on-device store. Plain module (no browser APIs).

let foods = {};

/** Replaces the saved foods (after sign-in, and after any change). Anything that is not a set of foods is ignored. */
export function useMyFoods(next) {
  foods = cleanCustomFoods(next);
}

/** Every saved food, A to Z. */
export const myFoods = () => listCustomFoods(foods);

export const myFoodById = (id) => (Object.hasOwn(foods, id) ? foods[id] : null);
