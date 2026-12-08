import 'fake-indexeddb/auto'; // gives Node an IndexedDB, so the real store code runs in these tests
import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { local } from '../public/js/data/local.js';
import { openStore } from '../public/js/data/store.js';

const DAY = 86_400_000;
const chicken = { name: 'Chicken breast', category: 'meat', grams: 150, calories: 248, protein: 46.5, carbs: 0, fat: 5.4 };
const food = (id, eatenAt, extra = {}) => ({ id, ...chicken, color: null, variant: null, eatenAt, createdAt: eatenAt, ...extra });
const meal = (id, scheduledAt) => ({ id, name: `Meal ${id}`, scheduledAt, items: [chicken], createdAt: scheduledAt });

let counter = 0;
const accountId = () => `account-${Date.now()}-${counter++}-abcdefgh`;

/** The same behaviour is required of the real IndexedDB store and of the in-memory fallback. */
function storeSuite(label, open) {
  describe(label, () => {
    test('stores and finds foods by time range (start included, end excluded), oldest first', async () => {
      const s = await open(accountId());
      await s.putFood(food('c', 3000)); await s.putFood(food('a', 1000)); await s.putFood(food('b', 2000)); await s.putFood(food('d', 4000));
      assert.deepEqual((await s.foodsBetween(1000, 4000)).map((f) => f.id), ['a', 'b', 'c']);
      assert.deepEqual((await s.foodsBetween(1001, 3001)).map((f) => f.id), ['b', 'c']);
      assert.deepEqual((await s.allFoods()).map((f) => f.id), ['a', 'b', 'c', 'd']);
      assert.deepEqual(await s.counts(), { foods: 4, meals: 0 });
      await s.close();
    });

    test('meals: range, upcoming from a moment, deletion', async () => {
      const s = await open(accountId());
      await s.putMeals([meal('m3', 3000), meal('m1', 1000), meal('m2', 2000)]);
      assert.deepEqual((await s.mealsBetween(1000, 3000)).map((m) => m.id), ['m1', 'm2']);
      assert.deepEqual((await s.mealsFrom(1500, 10)).map((m) => m.id), ['m2', 'm3']);
      assert.deepEqual((await s.mealsFrom(0, 2)).map((m) => m.id), ['m1', 'm2']);
      assert.equal(await s.deleteMeal('m2'), true);
      assert.equal(await s.deleteMeal('m2'), false);
      assert.equal((await s.allMeals()).length, 2);
      await s.close();
    });

    test('a planned meal is found by id; completing it adds its foods and removes the plan in one step', async () => {
      const s = await open(accountId());
      await s.putMeals([meal('m1', 1000), meal('m2', 2000)]);
      assert.equal((await s.getMeal('m1')).name, 'Meal m1');
      assert.equal(await s.getMeal('nope'), undefined);
      assert.equal(await s.completeMeal('m1', [food('f1', 900), food('f2', 900)]), true);
      assert.equal(await s.getMeal('m1'), undefined);
      assert.deepEqual((await s.allFoods()).map((f) => f.id).sort(), ['f1', 'f2']);
      assert.deepEqual((await s.allMeals()).map((m) => m.id), ['m2']);
      // A plan that is already gone changes nothing (no foods are added for it).
      assert.equal(await s.completeMeal('m1', [food('f3', 900)]), false);
      assert.equal((await s.allFoods()).length, 2);
      await s.close();
    });

    test('deleting a food reports whether it existed', async () => {
      const s = await open(accountId());
      await s.putFood(food('x', 1));
      assert.equal(await s.deleteFood('x'), true);
      assert.equal(await s.deleteFood('x'), false);
      assert.equal(await s.deleteFood('never-there'), false);
      await s.close();
    });

    test('small values (settings, name) are kept by key', async () => {
      const s = await open(accountId());
      assert.equal(await s.getMeta('settings'), undefined);
      await s.setMeta('settings', { calorieLimit: 1800 });
      await s.setMeta('profile', { displayName: 'Sam' });
      assert.deepEqual(await s.getMeta('settings'), { calorieLimit: 1800 });
      assert.deepEqual(await s.getMeta('profile'), { displayName: 'Sam' });
      await s.close();
    });

    test('merging adds only records it does not have yet; replacing swaps everything', async () => {
      const s = await open(accountId());
      await s.putFood(food('a', 1000));
      assert.deepEqual(await s.addAll({ foods: [food('a', 1000), food('b', 2000)], meals: [meal('m1', 5000)] }), { foodsAdded: 1, mealsAdded: 1 });
      assert.deepEqual(await s.addAll({ foods: [food('a', 1000), food('b', 2000)], meals: [meal('m1', 5000)] }), { foodsAdded: 0, mealsAdded: 0 });
      assert.deepEqual(await s.counts(), { foods: 2, meals: 1 });
      await s.replaceAll({ foods: [food('z', 9000)], meals: [] });
      assert.deepEqual((await s.allFoods()).map((f) => f.id), ['z']);
      assert.deepEqual(await s.counts(), { foods: 1, meals: 0 });
      await s.close();
    });

    test('each account has its own, separate data', async () => {
      const one = await open(accountId());
      const two = await open(accountId());
      await one.putFood(food('mine', 1));
      assert.deepEqual(await two.counts(), { foods: 0, meals: 0 });
      assert.equal((await one.allFoods()).length, 1);
      await one.close(); await two.close();
    });

    test('wiping removes everything for that account only', async () => {
      const gone = await open(accountId());
      const kept = await open(accountId());
      await gone.putFood(food('a', 1)); await gone.setMeta('profile', { displayName: 'X' });
      await kept.putFood(food('b', 1));
      await gone.wipe();
      assert.equal((await kept.allFoods()).length, 1);
      await kept.close();
    });
  });
}

storeSuite('on-device store (IndexedDB)', (id) => openStore(id));
storeSuite('temporary memory store (when a browser blocks IndexedDB)', (id) => openStore(id, { indexedDB: null }));

describe('on-device store specifics', () => {
  test('data survives closing and reopening (IndexedDB), and is gone after a wipe', async () => {
    const id = accountId();
    const first = await openStore(id);
    assert.equal(first.persistent, true);
    await first.putFood(food('keep', 1000));
    await first.setMeta('settings', { calorieLimit: 1700 });
    await first.close();

    const second = await openStore(id);
    assert.deepEqual((await second.allFoods()).map((f) => f.id), ['keep']);
    assert.deepEqual(await second.getMeta('settings'), { calorieLimit: 1700 });
    await second.wipe();

    const third = await openStore(id);
    assert.deepEqual(await third.counts(), { foods: 0, meals: 0 });
    assert.equal(await third.getMeta('settings'), undefined);
    await third.close();
  });

  test('the fallback is marked temporary so the app can warn', async () => {
    assert.equal((await openStore(accountId(), { indexedDB: null })).persistent, false);
  });

  test('a missing or odd account id is refused', async () => {
    for (const bad of [undefined, '', 'short', 'has spaces in it!', 'x'.repeat(65), 42]) {
      await assert.rejects(openStore(bad), /account id/i);
    }
  });
});

describe('the data API the screens use', () => {
  async function fresh() {
    const s = await openStore(accountId());
    local.use(s);
    return s;
  }
  const dayOf = (t) => { const d = new Date(t); const start = new Date(d.getFullYear(), d.getMonth(), d.getDate()).getTime(); return [start, start + DAY]; };

  test('logging food, then the plate, a day and the calendar all agree', async () => {
    await fresh();
    const now = Date.now();
    const [start, end] = dayOf(now);
    assert.equal((await local.plate(start, end)).mode, 'empty');

    const { food: added } = await local.addFood({ ...chicken, eatenAt: now - 1000 });
    assert.equal(typeof added.id, 'string');
    const plate = await local.plate(start, end);
    assert.equal(plate.mode, 'eaten');
    assert.equal(plate.totals.calories, 248);
    const day = await local.day(start, end);
    assert.equal(day.eaten.length, 1);
    const cal = await local.calendar(start - 5 * DAY, end + 5 * DAY, 'UTC');
    assert.equal(Object.values(cal.days).reduce((n, d) => n + d.count, 0), 1);

    await local.deleteFood(added.id);
    assert.equal((await local.plate(start, end)).mode, 'empty');
    await assert.rejects(local.deleteFood(added.id), (e) => e.status === 404 && /Not found/.test(e.message));
  });

  test('planning: a meal for today is on the plate, the repeating plan (later days) is not until its day', async () => {
    await fresh();
    const now = Date.now();
    const [start, end] = dayOf(now);
    await local.addMeal({ name: 'Dinner', scheduledAt: Math.min(now + 2 * 3600_000, end - 1000), items: [chicken] }); // still today, even late in the evening
    const span = await local.addMealSpan({ name: 'Lunch prep', items: [chicken], times: [now + DAY, now + 2 * DAY, now + 3 * DAY] });
    assert.equal(span.created, 3);
    const planned = await local.plate(start, end);
    assert.equal(planned.mode, 'planned');
    assert.equal(planned.next.name, 'Dinner');
    assert.equal(planned.upcoming.length, 4);
    assert.deepEqual(planned.planned.map((m) => m.name), ['Dinner'], 'today\'s meal only; the repeating ones are on later days');
    // Food eaten meanwhile goes on the plate beside the plan; the plan stays (it is not replaced).
    await local.addFood({ ...chicken });
    const after = await local.plate(start, end);
    assert.equal(after.mode, 'planned');
    assert.equal(after.eaten.length, 1);
    assert.deepEqual(after.planned.map((m) => m.name), ['Dinner'], 'today\'s meal; the repeating ones are on later days');
    assert.equal(after.upcoming.length, 4);
    await local.deleteMeal(planned.next.id);
    const left = await local.plate(start, end);
    assert.equal(left.mode, 'eaten', 'only meals for later days are left, and they are not on today\'s plate');
    assert.deepEqual(left.planned, []);
    assert.equal(left.upcoming.length, 3, 'still planned, and on the calendar');
    await assert.rejects(local.deleteMeal(planned.next.id), (e) => e.status === 404);
  });

  test('"I ate this": one food of a planned meal becomes eaten food (scaled to the calories eaten); the rest stays planned', async () => {
    await fresh();
    const now = Date.now();
    const [start, end] = dayOf(now);
    const rice = { name: 'Rice', category: 'rice', grams: 200, calories: 260, protein: 5, carbs: 56, fat: 0.5 };
    const { meal: planned } = await local.addMeal({ name: 'Dinner', scheduledAt: Math.min(now + 2 * 3600_000, end - 1000), items: [chicken, rice] });

    // A bad time or a missing food changes nothing: the whole meal is still planned.
    await assert.rejects(local.eatMealItem(planned.id, { item: 0, eatenAt: now + DAY }), /in the future/);
    await assert.rejects(local.eatMealItem(planned.id, { item: 5, eatenAt: now }), /which food/);
    assert.equal((await local.plate(start, end)).mode, 'planned');
    assert.equal((await local.plate(start, end)).next.items.length, 2);

    // Eat the chicken, half of it: the plate now has that food, and the rice is still planned.
    const first = await local.eatMealItem(planned.id, { item: 0, eatenAt: now - 60_000, calories: 124 }); // half of 248
    assert.equal(first.food.calories, 124);
    assert.equal(first.food.grams, 75);
    assert.equal(first.meal.id, planned.id);
    assert.deepEqual(first.meal.items.map((i) => i.name), ['Rice']);
    assert.equal(first.meal.totals.calories, 260);
    let plate = await local.plate(start, end);
    assert.equal(plate.mode, 'planned', 'the rice is still planned, so it stays on the plate beside the chicken');
    assert.equal(plate.eaten.length, 1);
    assert.equal(plate.totals.calories, 124);
    assert.equal(plate.upcoming.length, 1);
    assert.equal(plate.upcoming[0].items.length, 1);

    // Eat the last food: the plan is gone.
    const last = await local.eatMealItem(planned.id, { item: 0, eatenAt: now - 30_000 });
    assert.equal(last.meal, null);
    assert.equal(last.food.name, 'Rice');
    plate = await local.plate(start, end);
    assert.equal(plate.eaten.length, 2);
    assert.equal(plate.totals.calories, 124 + 260);
    assert.equal(plate.upcoming.length, 0);

    await assert.rejects(local.eatMealItem(planned.id, { item: 0, eatenAt: now }), (e) => e.status === 404);
    await assert.rejects(local.eatMealItem('nope', { item: 0, eatenAt: now }), (e) => e.status === 404);
  });
  test('settings and name persist, and bad input is refused with a clear message', async () => {
    await fresh();
    assert.equal((await local.settings()).settings.calorieLimit, 2000);
    await local.saveSettings({ calorieLimit: 1800, accent: 'blue', servings: { rice: 120 } });
    assert.equal((await local.settings()).settings.accent, 'blue');
    await assert.rejects(local.saveSettings({ theme: 'neon' }), /theme/i);
    assert.equal((await local.settings()).settings.theme, 'auto'); // the bad save changed nothing
    await local.saveProfile({ displayName: 'Sam' });
    assert.deepEqual(await local.profile(), { displayName: 'Sam' });
    await assert.rejects(local.addFood({ ...chicken, grams: 0 }), /Grams/);
    await assert.rejects(local.plate(10, 5), /Invalid date range/);
  });

  test('two accounts on one device never see each other\'s data', async () => {
    const a = await openStore(accountId());
    const b = await openStore(accountId());
    local.use(a);
    await local.addFood({ ...chicken });
    local.use(b);
    const [start, end] = dayOf(Date.now());
    assert.equal((await local.plate(start, end)).mode, 'empty');
    local.use(a);
    assert.equal((await local.plate(start, end)).mode, 'eaten');
  });
});
