import {
  buildCalendar, buildPlate, checkWindow, foodDto, makeFood, makeMeal, makeMealSpan, mealDto, mealToFoods, sortFoods, sortMeals, sumMacros,
} from './records.js';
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
    const [eaten, upcoming] = await Promise.all([s.foodsBetween(start, end), s.mealsFrom(now, 200)]);
    return buildPlate({ eaten, upcoming, now });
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

  /** "I ate this": the planned meal becomes logged foods (at `eatenAt`, scaled to the `calories` really eaten) and the plan is removed. */
  async eatMeal(id, body) {
    const s = open();
    const meal = await s.getMeal(String(id));
    if (!meal) throw new DataError('That planned meal is gone.', 404);
    const foods = mealToFoods(meal, isObject(body) ? body : {});
    if (!(await s.completeMeal(meal.id, foods))) throw new DataError('That planned meal is gone.', 404);
    return { foods: foods.map(foodDto) };
  },

  async settings() {
    return { settings: loadSettings(await open().getMeta('settings')) };
  },

  async saveSettings(body) {
    const settings = parseSettings(body);
    await open().setMeta('settings', settings);
    return { settings };
  },

  async profile() {
    return (await open().getMeta('profile')) ?? {};
  },

  async saveProfile(profile) {
    await open().setMeta('profile', profile);
  },
};
