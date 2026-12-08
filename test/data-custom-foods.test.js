import 'fake-indexeddb/auto';
import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { applySnapshot, createBackup, readBackup, sanitizeSnapshot, snapshotFrom } from '../public/js/data/backup.js';
import {
  MAX_CUSTOM_FOODS, cleanCustomFoods, listCustomFoods, parseCustomFood, perServing, rememberEntered, sameName, updateCustomFood, withoutCustomFood,
} from '../public/js/data/custom-foods.js';
import { local } from '../public/js/data/local.js';
import { makeFood } from '../public/js/data/records.js';
import { openStore } from '../public/js/data/store.js';
import { macrosFor } from '../public/js/foods.js';
import { lookFields, choiceById } from '../public/js/model-choices.js';

// The foods a person adds with "Custom food" are kept on the device, so they can be picked again,
// updated from a label photo, edited or removed in Settings, and moved to another device.

// What the "Custom food" form hands over: a name, a look, the grams eaten and the totals for those grams.
const lasagna = {
  name: 'Grandma’s lasagna', ...lookFields(choiceById('pasta')), grams: 250, calories: 480, protein: 28, carbs: 45, fat: 20, micros: { calcium: 300, iron: 3 },
};
let counter = 0;
const ids = () => `my-test${String(counter += 1).padStart(6, '0')}`;
const remember = (set, entered, now = 1000) => rememberEntered(set, entered, { now, makeId: ids });
const accountId = () => `custom-${Date.now()}-${counter += 1}-abcdefgh`;

describe('keeping a food typed into the "Custom food" form', () => {
  test('its numbers are kept per 100 g, so any amount of it can be worked out later', () => {
    const { set, food, created } = remember({}, lasagna);
    assert.equal(created, true);
    assert.deepEqual(Object.keys(set), [food.id]);
    assert.equal(food.name, 'Grandma’s lasagna');
    assert.equal(food.serving, 250);
    assert.equal(food.per100.calories, 192);
    assert.equal(food.per100.protein, 11.2);
    assert.equal(food.per100.carbs, 18);
    assert.equal(food.per100.fat, 8);
    assert.deepEqual(food.per100.micros, { calcium: 120, iron: 1.2 });
    assert.equal(food.createdAt, 1000);
    assert.equal(food.updatedAt, 1000);
    assert.ok(!('labelAt' in food));
  });

  test('picking it for the same amount again gives back exactly the numbers that were typed', () => {
    const tenth = (n) => Math.round(n * 10) / 10;
    for (const grams of [250, 33, 100, 1, 120.5, 4999.5]) {
      const typed = {
        name: 'X', category: 'other', grams, calories: Math.round(grams * 1.93), protein: tenth(grams * 0.07), carbs: tenth(grams * 0.12), fat: tenth(grams * 0.045),
      };
      const { food } = remember({}, typed);
      assert.deepEqual(macrosFor(food.per100, food.serving), {
        calories: typed.calories, protein: typed.protein, carbs: typed.carbs, fat: typed.fat,
      }, `${grams} g`);
    }
    const { food } = remember({}, lasagna);
    assert.deepEqual(macrosFor(food.per100, food.serving), { calories: 480, protein: 28, carbs: 45, fat: 20, micros: { calcium: 300, iron: 3 } });
  });

  test('its look is kept as the three fields a food already carries, so it is drawn the same on the plate', () => {
    const { food } = remember({}, { ...lasagna, ...lookFields(choiceById('burger')) });
    assert.equal(food.category, 'burger');
    assert.equal(food.variant, null);
    const pasta = remember({}, lasagna).food;
    assert.equal(pasta.variant, 'pasta');
    assert.equal(pasta.category, 'pasta');
    // and it can be logged as it is: the same rules as any food
    assert.doesNotThrow(() => makeFood({ name: food.name, category: food.category, variant: food.variant, color: food.color, grams: food.serving, ...macrosFor(food.per100, food.serving) }));
  });

  test('a food typed again under the same name is updated, not added twice', () => {
    const first = remember({}, lasagna, 1000);
    const again = remember(first.set, { ...lasagna, name: '  grandma’s LASAGNA ', grams: 300, calories: 600, protein: 30, carbs: 50, fat: 25, micros: undefined }, 2000);
    assert.equal(again.created, false);
    assert.equal(Object.keys(again.set).length, 1);
    assert.equal(again.food.id, first.food.id);
    assert.equal(again.food.createdAt, 1000);
    assert.equal(again.food.updatedAt, 2000);
    assert.equal(again.food.serving, 300);
    assert.equal(again.food.per100.calories, 200);
    // vitamins it already had are kept when none are typed this time, and replaced when they are
    assert.deepEqual(again.food.per100.micros, { calcium: 120, iron: 1.2 });
    const more = remember(again.set, { ...lasagna, micros: { iron: 5 } }, 3000);
    assert.deepEqual(more.food.per100.micros, { calcium: 120, iron: 2 });
  });

  test('different names are different foods, and each gets its own id', () => {
    const a = remember({}, lasagna);
    const b = remember(a.set, { ...lasagna, name: 'Chili' });
    assert.equal(Object.keys(b.set).length, 2);
    assert.notEqual(a.food.id, b.food.id);
    assert.match(parseCustomFood('my-1a2b3c4d5e6f', { ...a.food }).id, /^my-/);
  });

  test('numbers that cannot be real for that amount are refused, with a message to show', () => {
    assert.throws(() => remember({}, { ...lasagna, grams: 10, calories: 480 }), /Calories comes to more than 100 g/);
    assert.throws(() => remember({}, { ...lasagna, grams: 100, protein: 60, carbs: 40, fat: 20 }), /more than the amount itself/);
    assert.throws(() => remember({}, { ...lasagna, calories: 'lots' }), /Calories must be a number/);
    assert.throws(() => remember({}, { ...lasagna, grams: 0 }), /serving size/);
    assert.throws(() => remember({}, { ...lasagna, name: '   ' }), /Name is required/);
    assert.throws(() => remember({}, { ...lasagna, category: 'spaceship' }), /Pick a food type/);
    assert.throws(() => remember({}, { ...lasagna, micros: { iron: -2 } }), /Iron must be a number/);
    assert.throws(() => remember({}, null), /Invalid food/);
    // exactly 100 g of fat, protein and carbs together is possible
    assert.doesNotThrow(() => remember({}, { ...lasagna, grams: 100, calories: 900, protein: 30, carbs: 40, fat: 30 }));
  });

  test('there is a limit, and updating a food that is already there is still allowed when it is reached', () => {
    let set = {};
    for (let i = 0; i < MAX_CUSTOM_FOODS; i += 1) set = remember(set, { ...lasagna, name: `Food ${i}` }).set;
    assert.equal(Object.keys(set).length, MAX_CUSTOM_FOODS);
    assert.throws(() => remember(set, { ...lasagna, name: 'One too many' }), /holds up to 200/);
    assert.doesNotThrow(() => remember(set, { ...lasagna, name: 'food 7' }));
  });
});

describe('checking a saved food', () => {
  const good = remember({}, lasagna).food;

  test('a good one keeps a fixed shape, and ignores anything extra', () => {
    const food = parseCustomFood('my-abc123', { ...good, evil: '<script>', per100: { ...good.per100, extra: 1 } }, 5000);
    assert.deepEqual(Object.keys(food).sort(), ['category', 'color', 'createdAt', 'id', 'name', 'per100', 'serving', 'updatedAt', 'variant']);
    assert.deepEqual(Object.keys(food.per100).sort(), ['calories', 'carbs', 'fat', 'micros', 'protein']);
  });

  test('odd ids are refused', () => {
    for (const bad of ['', ' ', '<b>', 'a b', '../x', '_x', 'x'.repeat(41), 7, null, undefined, '__proto__']) {
      assert.throws(() => parseCustomFood(bad, good), /Invalid food/, `id ${String(bad)}`);
    }
  });

  test('a set from outside keeps the good foods and drops the rest', () => {
    const clean = cleanCustomFoods({
      'my-ok': good,
      'my-bad': { ...good, per100: { ...good.per100, calories: 99999 } },
      '<b>': good,
      'my-junk': 'text',
      'my-nolook': { ...good, category: 'nope' },
    });
    assert.deepEqual(Object.keys(clean), ['my-ok']);
    for (const raw of [null, undefined, 'x', 3, [1, 2]]) assert.deepEqual(cleanCustomFoods(raw), {});
  });

  test('a set is never longer than the limit', () => {
    const many = Object.fromEntries(Array.from({ length: MAX_CUSTOM_FOODS + 50 }, (_, i) => [`my-${i}`, { ...good, name: `F${i}` }]));
    assert.equal(Object.keys(cleanCustomFoods(many)).length, MAX_CUSTOM_FOODS);
  });

  test('the list is A to Z, ignoring capitals', () => {
    const set = {};
    for (const name of ['banana split', 'Apple pie', 'cherry tart']) set[`my-${name.length}${name[0]}`] = { ...good, name };
    assert.deepEqual(listCustomFoods(set).map((f) => f.name), ['Apple pie', 'banana split', 'cherry tart']);
    assert.deepEqual(listCustomFoods(null), []);
    assert.equal(sameName(' Chili ', 'chili'), true);
    assert.equal(sameName('Chili', 'Chilli'), false);
  });
});

describe('changing a saved food', () => {
  const start = remember({}, lasagna, 1000);
  const id = start.food.id;
  const numbers = { calories: 250, protein: 10, carbs: 30, fat: 9 };

  test('new numbers replace the old ones; vitamins the new numbers do not list stay', () => {
    const { set, food } = updateCustomFood(start.set, id, { serving: 200, per100: { ...numbers, micros: { sodium: 400 } } }, { now: 2000 });
    assert.equal(food.per100.calories, 250);
    assert.equal(food.serving, 200);
    assert.deepEqual(food.per100.micros, { calcium: 120, iron: 1.2, sodium: 400 });
    assert.equal(food.createdAt, 1000);
    assert.equal(food.updatedAt, 2000);
    assert.ok(!('labelAt' in food), 'typed by hand, not read from a label');
    assert.equal(set[id], food);
    assert.equal(start.set[id].per100.calories, 192, 'the old set is untouched');
  });

  test('numbers read from a label are marked with when', () => {
    const { food } = updateCustomFood(start.set, id, { per100: numbers }, { now: 3000, fromLabel: true });
    assert.equal(food.labelAt, 3000);
    const typedAfter = updateCustomFood({ [id]: food }, id, { name: 'Lasagna' }, { now: 4000 });
    assert.equal(typedAfter.food.labelAt, 3000, 'a rename keeps it');
    assert.equal(typedAfter.food.per100.calories, 250);
  });

  test('the name and the look can change, but not onto another saved food\'s name', () => {
    const two = remember(start.set, { ...lasagna, name: 'Chili' });
    const renamed = updateCustomFood(two.set, id, { name: 'Lasagna', ...lookFields(choiceById('soup')) });
    assert.equal(renamed.food.name, 'Lasagna');
    assert.equal(renamed.food.category, 'soup');
    assert.throws(() => updateCustomFood(two.set, id, { name: 'chili' }), /already have a food called Chili/);
    assert.doesNotThrow(() => updateCustomFood(two.set, id, { name: 'GRANDMA’S LASAGNA' }), 'its own name, in other capitals');
  });

  test('impossible numbers, a missing food, or bad input change nothing', () => {
    assert.throws(() => updateCustomFood(start.set, id, { per100: { ...numbers, calories: 5000 } }), /Calories/);
    assert.throws(() => updateCustomFood(start.set, 'my-nothere', { name: 'X' }), (e) => e.status === 404);
    assert.throws(() => updateCustomFood(start.set, id, { name: '' }), /Name is required/);
    assert.throws(() => updateCustomFood(start.set, id, { serving: 0 }), /serving size|Grams/i);
    assert.equal(start.set[id].per100.calories, 192);
  });

  test('removing one leaves the rest', () => {
    const two = remember(start.set, { ...lasagna, name: 'Chili' });
    const rest = withoutCustomFood(two.set, id);
    assert.deepEqual(listCustomFoods(rest).map((f) => f.name), ['Chili']);
    assert.equal(Object.keys(two.set).length, 2);
  });

  test('its numbers for the amount it is edited at read back as they were saved', () => {
    const shown = perServing(start.food, 250);
    assert.deepEqual(shown, { servingGrams: 250, calories: 480, protein: 28, carbs: 45, fat: 20, micros: { calcium: 300, iron: 3 } });
    assert.equal(perServing(start.food, 100).calories, 192);
    assert.deepEqual(perServing({ per100: { calories: 1, protein: 0, carbs: 0, fat: 0 } }, 50).micros, {});
  });
});

describe('saved foods in the on-device data API', () => {
  async function fresh() {
    const s = await openStore(accountId());
    local.use(s);
    return s;
  }
  afterEach(() => local.use(null));

  test('none at first; keeping one, typing it again, editing, removing', async () => {
    await fresh();
    assert.deepEqual(await local.customFoods(), { foods: {} });
    const kept = await local.rememberCustomFood(lasagna);
    assert.equal(kept.created, true);
    assert.match(kept.food.id, /^my-[0-9a-f]{12}$/);
    assert.deepEqual(Object.keys((await local.customFoods()).foods), [kept.food.id]);

    const again = await local.rememberCustomFood({ ...lasagna, calories: 500 });
    assert.equal(again.created, false);
    assert.equal(again.food.id, kept.food.id);
    assert.equal(again.food.per100.calories, 200);

    const edited = await local.saveCustomFood(kept.food.id, { name: 'Lasagna', per100: { calories: 210, protein: 11, carbs: 18, fat: 8 }, serving: 300, fromLabel: true });
    assert.equal(edited.food.name, 'Lasagna');
    assert.equal(edited.food.serving, 300);
    assert.equal(typeof edited.food.labelAt, 'number');
    assert.deepEqual(edited.food.per100.micros, { calcium: 120, iron: 1.2 });

    const rest = await local.removeCustomFood(kept.food.id);
    assert.deepEqual(rest, { foods: {} });
    await assert.rejects(local.removeCustomFood(kept.food.id), (e) => e.status === 404 && /Not found/.test(e.message));
    await assert.rejects(local.saveCustomFood(kept.food.id, { name: 'X' }), (e) => e.status === 404);
  });

  test('bad numbers are refused with a message to show, and nothing is saved', async () => {
    await fresh();
    await assert.rejects(local.rememberCustomFood({ ...lasagna, grams: 5, calories: 900 }), (e) => e.status === 400 && /Calories/.test(e.message));
    await assert.rejects(local.rememberCustomFood({ ...lasagna, name: '' }), /Name is required/);
    assert.deepEqual(await local.customFoods(), { foods: {} });
  });

  test('each account keeps its own', async () => {
    await fresh();
    await local.rememberCustomFood(lasagna);
    await fresh();
    assert.deepEqual(await local.customFoods(), { foods: {} });
  });
});

describe('saved foods in backups and in what moves to another device', () => {
  test('a backup carries them, and the other device gets them', async () => {
    const laptop = await openStore(accountId());
    const { set } = remember({}, lasagna);
    await laptop.setMeta('customFoods', set);
    const snapshot = await snapshotFrom(laptop);
    assert.equal(Object.keys(snapshot.customFoods).length, 1);

    const file = await createBackup(snapshot, 'correct horse battery');
    assert.ok(!file.includes('lasagna') && !file.includes('Grandma'), 'the file does not reveal the foods');
    const clean = sanitizeSnapshot(await readBackup(file, 'correct horse battery'));
    const phone = await openStore(accountId());
    await applySnapshot(phone, clean);
    const there = Object.values(await phone.getMeta('customFoods'));
    assert.equal(there.length, 1);
    assert.equal(there[0].name, 'Grandma’s lasagna');
    assert.equal(there[0].per100.calories, 192);
  });

  test('older backups with none are fine and change nothing', async () => {
    const clean = sanitizeSnapshot({ foods: [], meals: [] });
    assert.deepEqual(clean.customFoods, {});
    const device = await openStore(accountId());
    await device.setMeta('customFoods', remember({}, lasagna).set);
    await applySnapshot(device, clean);
    assert.equal(Object.keys(await device.getMeta('customFoods')).length, 1);
  });

  test('merging keeps this device\'s own copy of a food, and never adds a name twice; replacing uses the backup\'s', async () => {
    const device = await openStore(accountId());
    const mine = remember({}, { ...lasagna, calories: 111 });
    await device.setMeta('customFoods', mine.set);
    const other = remember({}, lasagna); // a different id, the same name
    const chili = remember(other.set, { ...lasagna, name: 'Chili' });
    const clean = sanitizeSnapshot({ foods: [], meals: [], customFoods: chili.set });

    await applySnapshot(device, clean);
    const merged = Object.values(await device.getMeta('customFoods'));
    assert.deepEqual(merged.map((f) => f.name).sort(), ['Chili', 'Grandma’s lasagna']);
    assert.equal(merged.find((f) => f.name.startsWith('Grandma')).per100.calories, 44.4, 'this device keeps its own');

    await applySnapshot(device, clean, { replace: true });
    const replaced = Object.values(await device.getMeta('customFoods'));
    assert.equal(replaced.find((f) => f.name.startsWith('Grandma')).per100.calories, 192);
  });

  test('replacing with a backup that has none clears them', async () => {
    const device = await openStore(accountId());
    await device.setMeta('customFoods', remember({}, lasagna).set);
    await applySnapshot(device, sanitizeSnapshot({ foods: [], meals: [] }), { replace: true });
    assert.deepEqual(await device.getMeta('customFoods'), {});
  });

  test('a damaged or hostile section is cleaned, not trusted', () => {
    const good = remember({}, lasagna).food;
    const clean = sanitizeSnapshot({
      foods: [],
      meals: [],
      customFoods: {
        'my-ok': good,
        'my-evil': { ...good, name: '<img src=x onerror=alert(1)>', per100: { calories: 'NaN', protein: 1, carbs: 1, fat: 1 } },
        __proto__: { x: 1 },
      },
    });
    assert.deepEqual(Object.keys(clean.customFoods), ['my-ok']);
  });
});
