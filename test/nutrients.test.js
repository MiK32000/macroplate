import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { sanitizeSnapshot } from '../public/js/data/backup.js';
import { DataError } from '../public/js/data/settings.js';
import { foodDto, makeFood, makeMeal, normalizeFoodRecord, parseFood } from '../public/js/data/records.js';
import { PRESETS, macrosFor } from '../public/js/foods.js';
import {
  NUTRIENTS, NUTRIENT_KEYS, cleanMicros, formatAmount, microsFromFdc, microsFromList, percentDV, perHundred, scaleMicros, sumMicros,
} from '../public/js/nutrients.js';
import { PRESET_MICROS } from '../public/js/preset-micros.js';
import { normalizeSearch } from '../server/lookup.js';

const chicken = { name: 'Chicken breast', category: 'meat', grams: 150, calories: 248, protein: 46.5, carbs: 0, fat: 5.4 };

describe('nutrient list', () => {
  test('every nutrient has a unit, a Daily Value and a USDA id, and keys are unique', () => {
    assert.equal(new Set(NUTRIENT_KEYS).size, NUTRIENTS.length);
    for (const n of NUTRIENTS) {
      assert.ok(n.label && n.unit && n.dv > 0 && Number.isInteger(n.fdc), n.key);
      assert.ok(['vitamin', 'mineral'].includes(n.group), n.key);
    }
  });

  test('percent of Daily Value and readable amounts', () => {
    assert.equal(percentDV('vitC', 45), 50);
    assert.equal(percentDV('sodium', 4600), 200); // not capped: twice the limit
    assert.equal(formatAmount('vitC', 41.234), '41.2 mg');
    assert.equal(formatAmount('b12', 2.4), '2.4 µg');
    assert.equal(formatAmount('calcium', 712.6), '713 mg');
    assert.equal(formatAmount('b1', 0.164), '0.16 mg');
  });
});

describe('amounts and totals', () => {
  test('cleanMicros keeps known nutrients, drops unknown keys, refuses nonsense', () => {
    assert.deepEqual(cleanMicros({ vitC: 12.3456, calcium: '80', bogus: 5, iron: '', zinc: null }), { vitC: 12.346, calcium: 80 });
    assert.equal(cleanMicros(undefined), null);
    assert.equal(cleanMicros({}), null);
    assert.equal(cleanMicros({ bogus: 1 }), null);
    for (const bad of [{ vitC: -1 }, { vitC: 'lots' }, { vitC: NaN }, { vitC: 1e9 }, 'text', [1, 2]]) {
      assert.throws(() => cleanMicros(bad), Error, JSON.stringify(bad));
    }
  });

  test('scaling to an amount eaten and back to per 100 g', () => {
    const per100 = { vitC: 40, calcium: 100 };
    assert.deepEqual(scaleMicros(per100, 150), { vitC: 60, calcium: 150 });
    assert.deepEqual(perHundred({ vitC: 60, calcium: 150 }, 150), per100);
    assert.equal(scaleMicros(undefined, 100), null);
    assert.equal(scaleMicros({}, 100), null);
  });

  test('totals count how many foods list each nutrient, and unknown is not zero', () => {
    const sum = sumMicros([
      { micros: { vitC: 10, calcium: 100 } },
      { micros: { vitC: 5.5 } },
      {}, // a food with no vitamin data at all
    ]);
    assert.equal(sum.count, 3);
    assert.deepEqual(sum.totals, { vitC: 15.5, calcium: 100 });
    assert.deepEqual(sum.known, { vitC: 2, calcium: 1 });
    assert.deepEqual(sumMicros([]), { count: 0, totals: {}, known: {} });
  });
});

describe('USDA and built-in data', () => {
  test('reads vitamins and minerals out of a USDA nutrient list', () => {
    assert.deepEqual(microsFromFdc({ 1162: 12.5, 1087: 80, 1003: 20, 1093: 0 }), { vitC: 12.5, calcium: 80, sodium: 0 });
    assert.equal(microsFromFdc({ 1003: 20 }), null);
    assert.equal(microsFromFdc({ 1114: 5 }).vitD, 5);
    assert.equal(microsFromFdc({ 1110: 400 }).vitD, 10); // labels that only list IU: 40 IU = 1 µg
    assert.equal(microsFromFdc({ 1114: 5, 1110: 400 }).vitD, 5); // micrograms win when both are listed
  });

  test('search results carry per-100 g micros only when the entry lists some', () => {
    const base = [{ nutrientId: 1008, value: 100 }, { nutrientId: 1003, value: 5 }, { nutrientId: 1005, value: 10 }, { nutrientId: 1004, value: 2 }];
    const [withMicros, without] = normalizeSearch({
      foods: [
        { fdcId: 1, description: 'Spinach, cooked', dataType: 'SR Legacy', foodNutrients: [...base, { nutrientId: 1162, value: 9.8 }, { nutrientId: 1087, value: 136 }] },
        { fdcId: 2, description: 'Plain thing', dataType: 'SR Legacy', foodNutrients: base },
      ],
    });
    assert.deepEqual(withMicros.per100.micros, { vitC: 9.8, calcium: 136 });
    assert.equal('micros' in without.per100, false);
  });

  test('every built-in list has one entry per nutrient, and the foods carry them', () => {
    for (const [id, list] of Object.entries(PRESET_MICROS)) {
      if (list === null) continue; // no data yet
      assert.equal(list.length, NUTRIENTS.length, id);
      for (const v of list) assert.ok(v === null || (Number.isFinite(v) && v >= 0), `${id}: ${v}`);
    }
    for (const id of Object.keys(PRESET_MICROS)) assert.ok(PRESETS.some((p) => p.id === id), `${id} is not a built-in food`);
    const withData = PRESETS.filter((p) => p.per100.micros);
    assert.ok(withData.length >= 40, `only ${withData.length} built-in foods have vitamins`);
    assert.deepEqual(microsFromList([1, null, 3]), { vitA: 1, vitD: 3 });
    assert.equal(microsFromList(null), null);
  });

  test('macrosFor scales the micros with the macros', () => {
    const broccoli = PRESETS.find((p) => p.id === 'broccoli');
    const m = macrosFor(broccoli.per100, 200);
    assert.ok(Math.abs(m.micros.vitC - 2 * broccoli.per100.micros.vitC) < 0.01);
    assert.equal(m.calories, 70);
    const plain = macrosFor({ calories: 100, protein: 1, carbs: 1, fat: 1 }, 50);
    assert.equal('micros' in plain, false);
  });
});

describe('records with vitamins', () => {
  test('a logged food keeps its micros; without them nothing changes', () => {
    const withMicros = makeFood({ ...chicken, micros: { b3: 20.5, zinc: 1.5, bogus: 9 } });
    assert.deepEqual(withMicros.micros, { b3: 20.5, zinc: 1.5 });
    assert.deepEqual(foodDto(withMicros).micros, { b3: 20.5, zinc: 1.5 });
    const plain = makeFood(chicken);
    assert.equal('micros' in plain, false);
    assert.equal('micros' in foodDto(plain), false);
  });

  test('invalid micros are refused', () => {
    assert.throws(() => parseFood({ ...chicken, micros: { vitC: -3 } }), DataError);
    assert.throws(() => parseFood({ ...chicken, micros: { vitC: 'a lot' } }), DataError);
    assert.throws(() => parseFood({ ...chicken, micros: 7 }), DataError);
  });

  test('planned meals and imported backups keep them too', () => {
    const meal = makeMeal({ name: 'Dinner', scheduledAt: Date.now() + 3_600_000, items: [{ ...chicken, micros: { vitC: 4 } }] });
    assert.deepEqual(meal.items[0].micros, { vitC: 4 });
    const record = { id: 'f1', ...chicken, eatenAt: Date.now() - 1000, micros: { iron: 2.2 } };
    assert.deepEqual(normalizeFoodRecord(record).micros, { iron: 2.2 });
    const snap = sanitizeSnapshot({ foods: [record], meals: [], settings: {}, profile: {} });
    assert.deepEqual(snap.foods[0].micros, { iron: 2.2 });
    // a backup made before vitamins existed still loads
    const old = sanitizeSnapshot({ foods: [{ id: 'f2', ...chicken, eatenAt: Date.now() - 1000 }], meals: [], settings: {}, profile: {} });
    assert.equal('micros' in old.foods[0], false);
  });
});
