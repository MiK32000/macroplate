import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { makeFood, normalizeFoodRecord, parseFood } from '../public/js/data/records.js';
import { PRESETS, servingFor } from '../public/js/foods.js';
import {
  DEFAULT_PORTIONS, GRAM_OPTION, cleanPortionLabel, convertCount, defaultAmount, defaultGrams, describeAmount,
  fitPortion, formatCount, genericPortions, lookupPortions, optionText, pluralize, presetPortions,
} from '../public/js/portions.js';

const NOW = Date.UTC(2026, 11, 3, 19, 0);
const preset = (id) => PRESETS.find((p) => p.id === id);
const keys = (options) => options.map((o) => o.key);

describe('built-in foods are measured the way people measure them', () => {
  test('every food has a usual unit, and its default serving is a tidy count of it', () => {
    for (const p of PRESETS) {
      assert.ok(DEFAULT_PORTIONS[p.id], `${p.id} has no usual portion`);
      const options = presetPortions(p);
      assert.equal(options[0].key, DEFAULT_PORTIONS[p.id][0], `${p.id} should list its usual unit first`);
      assert.equal(options.at(-1), GRAM_OPTION, `${p.id} should end with grams`);
      assert.ok(Math.abs(p.serving - defaultGrams(p)) <= 1, `${p.id}: serving ${p.serving} g vs ${defaultGrams(p)} g`);
      assert.notEqual(defaultAmount(p, null).option.key, 'g', `${p.id} should not default to grams`);
    }
  });

  test('coffee is counted in cups and fluid ounces, not grams or ounces of weight', () => {
    const coffee = preset('coffee');
    const options = presetPortions(coffee);
    assert.deepEqual(keys(options), ['cup', 'floz', 'g']);
    assert.deepEqual(describeAmount(options[0], 1), '1 cup');
    assert.equal(convertCount(coffee.serving, options[1]), 8); // 1 cup is 8 fl oz
  });

  test('pizza, burgers and eggs count in whole pieces', () => {
    for (const id of ['pizza', 'eggs', 'banana', 'bread', 'bagel', 'donut']) {
      const first = presetPortions(preset(id))[0];
      assert.equal(first.key, 'piece', id);
      assert.equal(first.step, 1, `${id} moves in whole numbers`);
    }
    assert.equal(describeAmount(presetPortions(preset('pizza'))[0], 2), '2 slices');
    assert.equal(describeAmount(presetPortions(preset('pizza'))[0], 1), '1 slice');
    assert.equal(describeAmount(presetPortions(preset('eggs'))[0], 2), '2 eggs');
    assert.equal(describeAmount(presetPortions(preset('cola'))[0], 1), '1 can');
  });

  test('meat is in ounces, rice and oats in cups, and the default matches the usual serving', () => {
    const usual = (id) => { const { option, count } = defaultAmount(preset(id), null); return describeAmount(option, count); };
    assert.equal(usual('chicken'), '5 oz');
    assert.equal(usual('rice'), '1 cup');
    assert.equal(usual('pbutter'), '2 tbsp');
    assert.equal(usual('pasta'), '1.5 cups');
  });

  test('a serving you set in grams shows in the unit that fits it', () => {
    const chicken = preset('chicken');
    const mine = (grams) => defaultAmount(chicken, { servings: { chicken: grams } });
    assert.equal(servingFor(chicken, { servings: { chicken: 227 } }), 227);
    assert.equal(describeAmount(mine(227).option, mine(227).count), '8 oz');
    assert.equal(mine(150).option.key, 'g'); // 150 g is no tidy number of ounces, so it stays in grams
    assert.equal(mine(150).count, 150);
  });
});

describe('fitting grams to a unit', () => {
  const chicken = presetPortions(preset('chicken'));
  const pizza = presetPortions(preset('pizza'));

  test('tidy amounts are shown in the unit, others in grams', () => {
    assert.deepEqual(fitPortion(chicken, 142), { option: chicken[0], count: 5 });
    assert.deepEqual(fitPortion(pizza, pizza[0].grams * 2), { option: pizza[0], count: 2 });
    assert.deepEqual(fitPortion(chicken, 150), { option: GRAM_OPTION, count: 150 });
  });

  test('switching units keeps the grams: counts snap to the unit\'s step, grams stay exact', () => {
    assert.equal(convertCount(250, GRAM_OPTION), 250);
    assert.equal(convertCount(1, pizza[0]), 1); // never rounds down to nothing
    assert.equal(convertCount(pizza[0].grams * 2.4, pizza[0]), 2); // whole slices
    assert.equal(convertCount(chicken[0].grams * 3.3, chicken[0]), 3.5); // half ounces
  });
});

describe('words for amounts', () => {
  test('plurals follow the count', () => {
    assert.equal(pluralize('slice', 1), 'slice');
    assert.equal(pluralize('slice', 2), 'slices');
    assert.equal(pluralize('slice', 0.5), 'slices');
    assert.equal(pluralize('potato', 2), 'potatoes');
    assert.equal(pluralize('strawberry', 3), 'strawberries');
    assert.equal(pluralize('oz', 5), 'oz');
    assert.equal(pluralize('fl oz', 8), 'fl oz');
    assert.equal(optionText({ label: 'cup', plural: true }, 2), 'cups');
    assert.equal(optionText({ label: 'sandwich (219 g)', plural: false }, 2), 'sandwich (219 g)');
  });

  test('counts print without trailing zeros', () => {
    assert.equal(formatCount(2), '2');
    assert.equal(formatCount(1.5), '1.5');
    assert.equal(formatCount(0.3333), '0.33');
  });

  test('a unit that came from USDA loses its leading "1" and its weight in the description', () => {
    assert.equal(cleanPortionLabel('1 sandwich (219 g)'), 'sandwich (219 g)');
    assert.equal(cleanPortionLabel('1 cup'), 'cup');
    assert.equal(cleanPortionLabel('12 fl oz'), '12 fl oz');
    assert.equal(describeAmount({ key: 'p0', label: 'sandwich (219 g)', grams: 219, plural: false }, 2), '2 sandwich');
    assert.equal(describeAmount(GRAM_OPTION, 150), null);
  });
});

describe('restaurant amounts', () => {
  const lookup = [
    { label: '1 slice', grams: 107 },
    { label: '1 sandwich (219 g)', grams: 219 },
    { label: '1 slice', grams: 107 }, // listed twice
    { label: '', grams: 50 },
    { label: '1 bad', grams: 0 },
  ];

  test('keeps what USDA lists once each, then adds ounces and grams', () => {
    const options = lookupPortions(lookup, 'pizza');
    assert.deepEqual(options.map((o) => o.label), ['slice', 'sandwich (219 g)', 'oz', 'g']);
    assert.equal(options.at(-1), GRAM_OPTION);
  });

  test('pieces move one at a time, never 0.1, 1.1, 2.1', () => {
    const options = lookupPortions(lookup, 'pizza');
    for (const o of options.filter((x) => x.key.startsWith('p'))) assert.equal(o.step, 1, o.label);
    assert.equal(convertCount(107 * 2.2, options[0]), 2);
  });

  test('cups and spoons use quarter and half steps', () => {
    const options = lookupPortions([{ label: '1 cup', grams: 244 }, { label: '2 tbsp', grams: 30 }], 'soup');
    assert.equal(options[0].step, 0.25);
    assert.equal(options[1].step, 0.5);
  });

  test('drinks get fluid ounces and cups, food gets ounces', () => {
    assert.deepEqual(keys(lookupPortions([], 'drink')), ['floz', 'cup', 'g']);
    assert.deepEqual(keys(genericPortions('drink')), ['floz', 'cup', 'g']);
    assert.deepEqual(keys(genericPortions('burger')), ['oz', 'g']);
    // a unit USDA already gave is not added a second time
    assert.deepEqual(lookupPortions([{ label: '1 cup', grams: 240 }], 'drink').map((o) => o.label), ['cup', 'fl oz', 'g']);
  });
});

describe('the portion stays with the saved food', () => {
  const chicken = { name: 'Chicken breast', category: 'meat', grams: 142, calories: 234, protein: 44, carbs: 0, fat: 5.1 };

  test('a portion text is kept, trimmed and limited', () => {
    assert.equal(parseFood({ ...chicken, portion: '  5 oz ' }).portion, '5 oz');
    assert.equal(makeFood({ ...chicken, portion: '2 slices' }, NOW).portion, '2 slices');
    assert.throws(() => parseFood({ ...chicken, portion: 'x'.repeat(41) }), /40 characters/);
  });

  test('foods without one (grams, older records) have no portion field at all', () => {
    assert.equal('portion' in parseFood(chicken), false);
    assert.equal('portion' in parseFood({ ...chicken, portion: '' }), false);
    assert.equal('portion' in parseFood({ ...chicken, portion: null }), false);
  });

  test('backups and imports keep it', () => {
    const saved = makeFood({ ...chicken, portion: '5 oz' }, NOW);
    assert.equal(normalizeFoodRecord(JSON.parse(JSON.stringify(saved))).portion, '5 oz');
    assert.equal('portion' in normalizeFoodRecord(makeFood(chicken, NOW)), false);
  });
});
