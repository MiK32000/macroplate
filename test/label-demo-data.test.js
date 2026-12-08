import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { parseLabel, per100FromServing, per100Text } from '../public/js/data/labels.js';
import { PRESETS } from '../public/js/foods.js';
import { labelWarnings } from '../public/js/label-parse.js';
import { EXAMPLES, builtInOf, ocrText, readExample } from '../public/js/landing/label-demo-data.js';

// The sample labels of the home page's "update a food from its label" demo. The demo reads them with the app's own
// label reader, so these tests keep the samples honest: what the page shows is what the app would really make of them.

const rowAmount = (ex, name) => Number.parseFloat(ex.label.rows.find((r) => r.name === name).amount);
const MICRO_ROWS = {
  'Vitamin D': 'vitD', Calcium: 'calcium', Iron: 'iron', Potassium: 'potassium', Sodium: 'sodium', 'Vitamin B6': 'b6', 'Vitamin B12': 'b12',
};
/** What the reader is expected to doubt in each sample (the others read cleanly). */
const DOUBTED = { hummus: [], cereal: [], pbutter: ['protein', 'servingGrams'], yogurt: [] };

describe('the home page label demo: sample labels', () => {
  test('four different everyday foods the app has, each with a button name, a note and a printed label', () => {
    assert.equal(EXAMPLES.length, 4);
    assert.equal(new Set(EXAMPLES.map((e) => e.id)).size, 4);
    assert.equal(new Set(EXAMPLES.map((e) => e.button)).size, 4);
    for (const ex of EXAMPLES) {
      assert.ok(PRESETS.some((p) => p.id === ex.food), `${ex.id}: the app has no food "${ex.food}"`);
      assert.ok(ex.name && ex.note && ex.button, ex.id);
      assert.ok(ex.label.rows.length >= 9, `${ex.id} shows a full label`);
    }
  });

  test('the reader gets every printed number back, whatever it misread on the way', () => {
    for (const ex of EXAMPLES) {
      const r = readExample(ex);
      assert.equal(r.servingGrams, Number.parseFloat(/\((\d+)g\)/.exec(ex.label.serving)[1]), `${ex.id} serving`);
      assert.equal(r.calories, ex.label.calories, `${ex.id} calories`);
      assert.equal(r.fat, rowAmount(ex, 'Total Fat'), `${ex.id} fat`);
      assert.equal(r.carbs, rowAmount(ex, 'Total Carbohydrate'), `${ex.id} carbs`);
      assert.equal(r.protein, rowAmount(ex, 'Protein'), `${ex.id} protein`);
      const expected = Object.fromEntries(ex.label.rows.filter((row) => MICRO_ROWS[row.name]).map((row) => [MICRO_ROWS[row.name], Number.parseFloat(row.amount)]));
      assert.deepEqual(r.micros, expected, `${ex.id} vitamins and minerals`);
    }
  });

  test('the doubtful numbers are the ones each sample is meant to show, and only those', () => {
    for (const ex of EXAMPLES) assert.deepEqual([...readExample(ex).guessed].sort(), DOUBTED[ex.id], ex.id);
  });

  test('the misreads are really in the text the reader gets', () => {
    for (const ex of EXAMPLES) {
      const text = ocrText(ex);
      for (const [from, to] of ex.misreads ?? []) {
        assert.ok(text.includes(to), `${ex.id}: "${to}" is not in the text`);
        assert.ok(!text.includes(from), `${ex.id}: "${from}" was not replaced`);
      }
    }
    assert.ok(EXAMPLES.some((ex) => ex.misreads?.length), 'at least one sample is misread');
  });

  test('none of the samples trips the app\'s own checks (the demo is about a label that is read right)', () => {
    for (const ex of EXAMPLES) assert.deepEqual(labelWarnings(readExample(ex)), [], ex.id);
  });

  test('every sample would be accepted and stored by the app, and it changes the food\'s numbers', () => {
    for (const ex of EXAMPLES) {
      const r = readExample(ex);
      const per100 = per100FromServing(r, r.servingGrams);
      const { entry } = parseLabel(ex.food, { name: ex.name, per100 }, 1);
      assert.equal(entry.name, ex.name);
      assert.notEqual(Math.round(per100.calories), Math.round(builtInOf(ex).calories), `${ex.id} replaces different numbers`);
      assert.match(per100Text(per100), /^\d+ kcal · P [\d.]+ g · C [\d.]+ g · F [\d.]+ g$/);
    }
  });

  test('the notes say true things about the foods', () => {
    const [hummus, cereal, pbutter, yogurt] = EXAMPLES;
    assert.equal(builtInOf(hummus).micros, undefined, 'hummus has no vitamins on file');
    assert.equal(builtInOf(cereal).micros, undefined, 'corn flakes have no vitamins on file');
    assert.equal(Object.keys(readExample(hummus).micros).length, 5, 'the hummus note says five');
    assert.equal(Object.keys(readExample(cereal).micros).length, 7, 'the corn flakes note says seven');
    assert.ok(Object.keys(builtInOf(yogurt).micros ?? {}).length > 0, 'yogurt already shows vitamins');
    assert.ok(readExample(pbutter).guessed.length > 0, 'the peanut butter sample has something to flag');
  });
});
