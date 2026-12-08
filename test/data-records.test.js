import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  CATEGORIES, buildCalendar, buildPlate, makeFood, makeMeal, makeMealSpan, newId, normalizeFoodRecord, normalizeMealRecord, parseFood, sumMacros, takeMealItem,
} from '../public/js/data/records.js';
import { CATEGORY_META } from '../public/js/foods.js';
import { DEFAULT_SETTINGS, DataError, loadSettings, parseSettings } from '../public/js/data/settings.js';

const DAY = 86_400_000;
const NOW = Date.UTC(2026, 11, 3, 19, 0); // Thu 3 Dec 2026, 19:00 UTC
const chicken = { name: 'Chicken breast', category: 'meat', grams: 150, calories: 248, protein: 46.5, carbs: 0, fat: 5.4 };

describe('food entries', () => {
  test('a valid entry is cleaned up and given an id', () => {
    const f = makeFood({ ...chicken, name: '  Chicken\u0007 breast ', color: '#E0B27A', eatenAt: NOW - 3600_000 }, NOW);
    assert.equal(f.name, 'Chicken breast');
    assert.equal(f.color, '#e0b27a');
    assert.match(f.id, /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
    assert.equal(f.eatenAt, NOW - 3600_000);
    assert.equal(f.createdAt, NOW);
    assert.notEqual(makeFood(chicken, NOW).id, makeFood(chicken, NOW).id);
  });

  test('refuses bad values with a readable message', () => {
    const msg = (body) => { try { makeFood(body, NOW); } catch (e) { return `${e.constructor.name}: ${e.message}`; } return 'accepted'; };
    assert.match(msg({ ...chicken, category: 'dragon' }), /^DataError: Pick a food type/);
    assert.match(msg({ ...chicken, grams: -5 }), /Grams must be between/);
    assert.match(msg({ ...chicken, grams: 'lots' }), /Grams must be a number/);
    assert.match(msg({ ...chicken, color: 'red' }), /Invalid color/);
    assert.match(msg({ ...chicken, name: '' }), /Name is required/);
    assert.match(msg({ ...chicken, name: 'x'.repeat(81) }), /80 characters/);
    assert.match(msg({ ...chicken, eatenAt: NOW + DAY }), /in the future/);
    assert.match(msg({ ...chicken, eatenAt: NOW - 400 * DAY }), /too far in the past/);
    assert.match(msg({ ...chicken, eatenAt: 1.5 }), /not a valid time/);
    assert.match(msg(null), /Invalid food/);
  });

  test('every kind of food the app can draw can also be saved (and nothing else)', () => {
    for (const category of Object.keys(CATEGORY_META)) {
      assert.equal(makeFood({ ...chicken, category, variant: 'hot' }, NOW).category, category, category);
    }
    assert.deepEqual([...CATEGORIES], Object.keys(CATEGORY_META));
  });

  test('a minute or two in the future is fine (clocks differ), and no time means now', () => {
    assert.equal(makeFood({ ...chicken, eatenAt: NOW + 120_000 }, NOW).eatenAt, NOW + 120_000);
    assert.equal(makeFood(chicken, NOW).eatenAt, NOW);
  });
});

describe('planned meals', () => {
  const items = [chicken];
  test('one meal, and the same meal over several days', () => {
    const meal = makeMeal({ name: 'Lunch', scheduledAt: NOW + DAY, items }, NOW);
    assert.equal(meal.items.length, 1);
    const span = makeMealSpan({ name: 'Lunch prep', items, times: [NOW + DAY, NOW + 2 * DAY, NOW + 3 * DAY] }, NOW);
    assert.equal(span.length, 3);
    assert.equal(new Set(span.map((m) => m.id)).size, 3);
    assert.deepEqual(span.map((m) => m.scheduledAt), [NOW + DAY, NOW + 2 * DAY, NOW + 3 * DAY]);
  });

  test('refuses past times, empty meals and oversized plans', () => {
    assert.throws(() => makeMeal({ name: 'Old', scheduledAt: NOW - DAY, items }, NOW), /future/);
    assert.throws(() => makeMeal({ name: 'Empty', scheduledAt: NOW + DAY, items: [] }, NOW), /at least one food/);
    assert.throws(() => makeMeal({ name: 'Big', scheduledAt: NOW + DAY, items: Array(21).fill(chicken) }, NOW), /at most 20/);
    assert.throws(() => makeMealSpan({ name: 'x', items, times: [] }, NOW), /at least one day/);
    assert.throws(() => makeMealSpan({ name: 'x', items, times: [NOW - 3 * DAY] }, NOW), /future/);
    assert.throws(() => makeMealSpan({ name: 'x', items, times: Array.from({ length: 201 }, (_, i) => NOW + DAY + i) }, NOW), /at most 200/);
  });
});

describe('confirming one food of a planned meal as eaten', () => {
  const rice = { name: 'Rice', category: 'rice', grams: 200, calories: 260, protein: 5, carbs: 56, fat: 0.5 };
  const meal = {
    id: 'm1', name: 'Dinner', scheduledAt: NOW + 3600_000,
    items: [{ ...chicken, portion: '1 breast', micros: { vitC: 10 } }, rice],
  }; // chicken 248 kcal + rice 260 kcal planned
  const eatenAt = NOW - 5 * 60_000;

  test('all of it: the food is kept exactly, at the time given, and only the other foods stay planned', () => {
    const { food, remaining } = takeMealItem(meal, { item: 0, eatenAt }, NOW);
    assert.equal(food.name, 'Chicken breast');
    assert.equal(food.eatenAt, eatenAt);
    assert.equal(food.createdAt, NOW);
    assert.equal(food.portion, '1 breast');
    assert.deepEqual(food.micros, { vitC: 10 });
    assert.equal(food.calories, chicken.calories);
    assert.match(food.id, /^[A-Za-z0-9_-]+$/);
    assert.deepEqual(remaining, [rice]);
    assert.equal(meal.items.length, 2, 'the meal itself is not changed');
  });

  test('the second food can be eaten first, and eating the last one leaves nothing planned', () => {
    const { food, remaining } = takeMealItem(meal, { item: 1, eatenAt }, NOW);
    assert.equal(food.name, 'Rice');
    assert.deepEqual(remaining.map((i) => i.name), ['Chicken breast']);
    assert.deepEqual(takeMealItem({ ...meal, items: [rice] }, { item: 0, eatenAt }, NOW).remaining, []);
  });

  test('part of it: that food, its macros and its vitamins are scaled in proportion', () => {
    const { food, remaining } = takeMealItem(meal, { item: 0, eatenAt, calories: 124 }, NOW); // half of 248
    assert.equal(food.grams, 75);
    assert.equal(food.calories, 124);
    assert.equal(food.protein, 23.3);
    assert.deepEqual(food.micros, { vitC: 5 });
    assert.equal(food.portion, undefined, '"1 breast" is no longer true');
    assert.deepEqual(remaining, [rice], 'the other foods stay exactly as planned');
  });

  test('more than planned scales up, and a tiny share never leaves less than 1 g', () => {
    assert.equal(takeMealItem(meal, { item: 1, eatenAt, calories: 520 }, NOW).food.calories, 520);
    assert.equal(takeMealItem(meal, { item: 1, eatenAt, calories: 1 }, NOW).food.grams, 1);
  });

  test('refuses a time that has not happened yet, a missing time, no calories, a missing food and an empty meal', () => {
    assert.throws(() => takeMealItem(meal, { item: 0, eatenAt: NOW + DAY }, NOW), /in the future/);
    assert.throws(() => takeMealItem(meal, { item: 0 }, NOW), /not a valid time/);
    assert.throws(() => takeMealItem(meal, { item: 0, eatenAt, calories: 0 }, NOW), /Calories eaten/);
    assert.throws(() => takeMealItem(meal, { item: 0, eatenAt, calories: 'lots' }, NOW), /Calories eaten must be a number/);
    for (const item of [undefined, -1, 2, 0.5, '0']) {
      assert.throws(() => takeMealItem(meal, { item, eatenAt }, NOW), /which food/, `item ${String(item)}`);
    }
    assert.throws(() => takeMealItem({ ...meal, items: [] }, { item: 0, eatenAt }, NOW), /no foods/);
    assert.ok(takeMealItem(meal, { item: 0, eatenAt: NOW + 120_000 }, NOW).food, 'a minute or two ahead is fine');
  });
});
describe('records from outside (older server data, backups)', () => {
  test('numeric ids become text ids; unknown fields are dropped', () => {
    const f = normalizeFoodRecord({ ...chicken, id: 42, eatenAt: NOW, __proto__: { evil: 1 }, extra: 'x', isAdmin: true });
    assert.equal(f.id, '42');
    assert.equal(f.extra, undefined);
    assert.equal(f.isAdmin, undefined);
    assert.equal(f.createdAt, NOW);
  });

  test('bad ids and bad meals are refused', () => {
    assert.throws(() => normalizeFoodRecord({ ...chicken, id: '<script>', eatenAt: NOW }), /Invalid id/);
    assert.throws(() => normalizeFoodRecord({ ...chicken, id: 'a'.repeat(65), eatenAt: NOW }), /Invalid id/);
    assert.throws(() => normalizeFoodRecord({ ...chicken, eatenAt: NOW }), /Invalid id/);
    assert.throws(() => normalizeMealRecord({ id: 'm1', name: 'x', scheduledAt: NOW, items: [] }), /at least one food/);
    const meal = normalizeMealRecord({ id: 'm1', name: 'Dinner', scheduledAt: NOW + DAY, items: [chicken] });
    assert.equal(meal.id, 'm1');
  });

  test('parseFood alone has no time rules, so old entries from any date can be restored', () => {
    assert.equal(parseFood(chicken).grams, 150);
    assert.equal(normalizeFoodRecord({ ...chicken, id: 'old', eatenAt: NOW - 900 * DAY }).eatenAt, NOW - 900 * DAY);
  });

  test('random ids work without crypto.randomUUID (plain-http pages)', () => {
    const fakeCrypto = { getRandomValues: (a) => { a.fill(255); return a; } };
    assert.match(newId(fakeCrypto), /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/);
  });
});

describe('the home plate', () => {
  const food = (name, eatenAt, calories = 100) => ({ id: name, ...chicken, name, eatenAt, calories, createdAt: eatenAt });
  const meal = (name, scheduledAt) => ({ id: name, name, scheduledAt, items: [chicken], createdAt: 1 });

  test('empty, planned, then eaten', () => {
    assert.equal(buildPlate({ eaten: [], upcoming: [], now: NOW }).mode, 'empty');
    const planned = buildPlate({ eaten: [], upcoming: [meal('Dinner', NOW + 3600_000), meal('Lunch', NOW + 1000)], now: NOW });
    assert.equal(planned.mode, 'planned');
    assert.equal(planned.next.name, 'Lunch'); // the soonest, however they were stored
    assert.deepEqual(planned.upcoming.map((m) => m.name), ['Lunch', 'Dinner']);
    const eaten = buildPlate({ eaten: [food('b', NOW - 1000), food('a', NOW - 5000)], upcoming: [], now: NOW });
    assert.equal(eaten.mode, 'eaten');
    assert.deepEqual(eaten.eaten.map((f) => f.name), ['a', 'b']); // oldest first
    assert.equal(eaten.totals.calories, 200);
    assert.equal(eaten.eaten[0].createdAt, undefined); // only the fields the screens use
  });

  test('a planned meal stays on the plate when food is eaten: the plate is "planned", with the eaten foods beside it', () => {
    const plate = buildPlate({ eaten: [food('b', NOW - 1000)], upcoming: [meal('Dinner', NOW + 1000)], now: NOW });
    assert.equal(plate.mode, 'planned');
    assert.deepEqual(plate.planned.map((m) => m.name), ['Dinner']);
    assert.equal(plate.totals.calories, 100, 'totals are what was eaten; the planned meal has its own');
    assert.equal(plate.next.name, 'Dinner');
  });

  test('every planned meal of today is on the plate (even one whose time has passed); meals of later days are not', () => {
    const END = NOW + 6 * 3600_000; // end of "today" for this test
    const lunch = meal('Lunch', NOW - 2 * 3600_000); // earlier today, not confirmed yet
    const dinner = meal('Dinner', NOW + 3600_000);
    const friday = meal('Friday', NOW + 3 * 86_400_000);
    const both = buildPlate({ eaten: [], upcoming: [friday, dinner, lunch], now: NOW, end: END });
    assert.deepEqual(both.planned.map((m) => m.name), ['Lunch', 'Dinner']);
    assert.deepEqual(both.upcoming.map((m) => m.name), ['Lunch', 'Dinner', 'Friday'], 'still known, for the calendar and the timer');
    assert.equal(both.mode, 'planned');
  });

  test('a meal planned for tomorrow is not on today\'s plate, not even see-through; it is there once its day comes', () => {
    const END = NOW + 6 * 3600_000; // midnight, in this test
    const tomorrow = meal('Breakfast', END + 3600_000); // just after midnight
    const lastMinute = meal('Late snack', END - 60_000); // the last minute of today
    const first = meal('Midnight snack', END); // the first moment of tomorrow
    const none = buildPlate({ eaten: [], upcoming: [tomorrow, first], now: NOW, end: END });
    assert.deepEqual(none.planned, []);
    assert.equal(none.mode, 'empty', 'nothing eaten and nothing planned for today');
    assert.equal(buildPlate({ eaten: [food('x', NOW - 1000)], upcoming: [tomorrow], now: NOW, end: END }).mode, 'eaten', 'only what was eaten');
    assert.deepEqual(buildPlate({ eaten: [], upcoming: [tomorrow, lastMinute, first], now: NOW, end: END }).planned.map((m) => m.name), ['Late snack']);
    // The next day: the same meal, with the day's end moved on, is on the plate.
    const next = buildPlate({ eaten: [], upcoming: [tomorrow], now: END + 1000, end: END + 86_400_000 });
    assert.deepEqual(next.planned.map((m) => m.name), ['Breakfast']);
    assert.deepEqual(buildPlate({ eaten: [], upcoming: [], now: NOW, end: END }).planned, []);
  });
});

describe('the calendar', () => {
  test('groups totals by the viewer\'s local day and counts plans', () => {
    // 03:30 UTC is still the evening before in New York.
    const eatenAt = Date.UTC(2026, 10, 10, 3, 30);
    const foods = [
      { ...chicken, id: 'a', eatenAt, createdAt: 1 },
      { ...chicken, id: 'b', eatenAt: eatenAt + 60_000, createdAt: 2 },
    ];
    const meals = [{ id: 'm', name: 'Lunch', scheduledAt: eatenAt + 2 * DAY, items: [chicken, chicken], createdAt: 3 }];
    const ny = buildCalendar({ foods, meals, tz: 'America/New_York' });
    assert.equal(ny['2026-11-09'].count, 2);
    assert.equal(ny['2026-11-09'].calories, 496);
    assert.equal(ny['2026-11-11'].planned, 1);
    assert.equal(ny['2026-11-11'].plannedCalories, 496);
    const utc = buildCalendar({ foods, meals, tz: 'UTC' });
    assert.equal(utc['2026-11-10'].count, 2);
    assert.equal(buildCalendar({ foods, meals, tz: 'Not/A_Zone' })['2026-11-10'].count, 2); // unknown zone falls back to UTC
    assert.deepEqual(buildCalendar({ foods: [], meals: [], tz: 'UTC' }), {});
  });
});

describe('settings', () => {
  test('defaults, valid changes, and unknown keys dropped', () => {
    assert.equal(parseSettings({}).calorieLimit, 2000);
    const s = parseSettings({ theme: 'dark', accent: 'blue', calorieLimit: 2400, servings: { chicken: 220 }, isAdmin: true });
    assert.equal(s.theme, 'dark');
    assert.equal(s.servings.chicken, 220);
    assert.equal('isAdmin' in s, false);
    assert.deepEqual(DEFAULT_SETTINGS.servings, {}); // the shared defaults are never changed
  });

  test('swipes drag the page by default; the old swipe setting is ignored', () => {
    assert.equal(DEFAULT_SETTINGS.swipeMode, 'drag');
    assert.equal(parseSettings({}).swipeMode, 'drag');
    assert.equal(parseSettings({ swipeMode: 'keys' }).swipeMode, 'keys');
    const old = parseSettings({ swipe: 'arrows' }); // saved by the previous version
    assert.equal(old.swipeMode, 'drag');
    assert.equal('swipe' in old, false);
  });

  test('invalid values are refused; unreadable stored settings fall back to defaults', () => {
    for (const bad of [{ theme: 'neon' }, { swipeMode: 'sideways' }, { calorieLimit: 50 }, { servings: { 'bad key!': 10 } }, { servings: { rice: 0 } }, { spin: 'yes' }, 'text', null]) {
      assert.throws(() => parseSettings(bad), DataError, JSON.stringify(bad));
    }
    assert.equal(loadSettings({ theme: 'neon' }).theme, 'auto');
    assert.equal(loadSettings(undefined).calorieLimit, 2000);
  });
});
