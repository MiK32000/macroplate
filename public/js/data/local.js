import {
  buildCalendar, buildPlate, checkWindow, foodDto, makeFood, makeMeal, makeMealSpan, mealDto, sortFoods, sortMeals, sumMacros, takeMealItem,
} from './records.js';
import { cleanCustomFoods, rememberEntered, updateCustomFood, withoutCustomFood } from './custom-foods.js';
import { cleanLabels, parseLabel, withLabel, withoutLabel } from './labels.js';
import { DataError, isObject, loadSettings, parseSettings } from './settings.js';

// The app's data API. It answers exactly the questions the server used to answer (today's plate,
// the calendar, a day, settings...) from this device's own store, in the same shapes, so the
// screens did not have to change.

let store = null;
const open = () => {
  if (!store) throw new DataError('Your data is not open yet. Sign in again.', 500);
  return store;
};

export const local = {
  use(next) { store = next; },
  get store() { return store; },

  async plate(start, end) {
    checkWindow(start, end, 2);
    const s = open();
    const now = Date.now();
    const [eaten, upcoming] = await Promise.all([s.foodsBetween(start, end), s.mealsFrom(start, 200)]);
    return buildPlate({ eaten, upcoming, now, end });
  },

  async calendar(start, end, tz) {
    checkWindow(start, end, 400);
    const s = open();
    const [foods, meals] = await Promise.all([s.foodsBetween(start, end), s.mealsBetween(start, end)]);
    return { days: buildCalendar({ foods, meals, tz }) };
  },

  async day(start, end) {
    checkWindow(start, end, 2);
    const s = open();
    const eaten = sortFoods(await s.foodsBetween(start, end)).map(foodDto);
    const planned = sortMeals(await s.mealsBetween(start, end)).map(mealDto);
    return { eaten, totals: sumMacros(eaten), planned };
  },

  async addFood(body) {
    const record = makeFood(body);
    await open().putFood(record);
    return { food: foodDto(record) };
  },

  async deleteFood(id) {
    if (!(await open().deleteFood(String(id)))) throw new DataError('Not found.', 404);
    return { ok: true };
  },

  async addMeal(body) {
    const record = makeMeal(body);
    await open().putMeals([record]);
    return { meal: mealDto(record) };
  },

  async addMealSpan(body) {
    const records = makeMealSpan(body);
    await open().putMeals(records);
    return { created: records.length };
  },

  async deleteMeal(id) {
    if (!(await open().deleteMeal(String(id)))) throw new DataError('Not found.', 404);
    return { ok: true };
  },

  /**
   * "I ate this", for one food of a planned meal (`body.item` is its place in the meal): it becomes a logged food (at
   * `eatenAt`, scaled to the `calories` really eaten) and leaves the plan. Returns the food and what is left of the meal
   * (null when that was the last food, which removes the plan).
   */
  async eatMealItem(id, body) {
    const s = open();
    const meal = await s.getMeal(String(id));
    if (!meal) throw new DataError('That planned meal is gone.', 404);
    const { food, remaining } = takeMealItem(meal, isObject(body) ? body : {});
    if (!(await s.completeMeal(meal.id, [food], remaining))) throw new DataError('That planned meal is gone.', 404);
    return { food: foodDto(food), meal: remaining.length ? mealDto({ ...meal, items: remaining }) : null };
  },

  async settings() {
    return { settings: loadSettings(await open().getMeta('settings')) };
  },

  async saveSettings(body) {
    const settings = parseSettings(body);
    await open().setMeta('settings', settings);
    return { settings };
  },

  /** Numbers copied from nutrition labels, by food id: { labels: { hummus: { name, per100, updatedAt } } }. */
  async labels() {
    return { labels: cleanLabels(await open().getMeta('labels')) };
  },

  /** Saves a food's label values (body: { name, per100 }), replacing any it had. Returns every saved label. */
  async saveLabel(id, body) {
    const s = open();
    const { id: key, entry } = parseLabel(String(id), body);
    const labels = withLabel(cleanLabels(await s.getMeta('labels')), key, entry);
    await s.setMeta('labels', labels);
    return { labels };
  },

  /** Puts a food back to the app's own numbers. */
  async removeLabel(id) {
    const s = open();
    const labels = cleanLabels(await s.getMeta('labels'));
    if (!Object.hasOwn(labels, String(id))) throw new DataError('Not found.', 404);
    const rest = withoutLabel(labels, String(id));
    await s.setMeta('labels', rest);
    return { labels: rest };
  },

  /** The foods a person added with "Custom food" and kept, by id: { foods: { 'my-1a2b…': { name, per100, serving, … } } }. */
  async customFoods() {
    return { foods: cleanCustomFoods(await open().getMeta('customFoods')) };
  },

  /** Keeps a food just typed into the "Custom food" form (see rememberEntered). Returns every saved food, this one, and whether it is new. */
  async rememberCustomFood(body) {
    const s = open();
    const { set, food, created } = rememberEntered(cleanCustomFoods(await s.getMeta('customFoods')), body);
    await s.setMeta('customFoods', set);
    return { foods: set, food, created };
  },

  /** Changes one saved food (edit it, or numbers read from a label: body.fromLabel). Returns every saved food and this one. */
  async saveCustomFood(id, body) {
    const s = open();
    const { set, food } = updateCustomFood(cleanCustomFoods(await s.getMeta('customFoods')), String(id), isObject(body) ? body : {}, { fromLabel: isObject(body) && body.fromLabel === true });
    await s.setMeta('customFoods', set);
    return { foods: set, food };
  },

  async removeCustomFood(id) {
    const s = open();
    const foods = cleanCustomFoods(await s.getMeta('customFoods'));
    if (!Object.hasOwn(foods, String(id))) throw new DataError('Not found.', 404);
    const rest = withoutCustomFood(foods, String(id));
    await s.setMeta('customFoods', rest);
    return { foods: rest };
  },

  async profile() {
    return (await open().getMeta('profile')) ?? {};
  },

  async saveProfile(profile) {
    await open().setMeta('profile', profile);
  },
};
