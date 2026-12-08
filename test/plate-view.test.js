import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { plateView, state } from '../public/js/state.js';

// What the 3D plate shows: foods eaten today are solid, a planned meal is see-through one food at a time, so
// confirming a single food turns just that one solid while the rest of the meal stays planned.

const NOW = Date.now();
const food = (name, calories, extra = {}) => ({ name, category: 'other', color: null, grams: 100, calories, protein: 1, carbs: 2, fat: 3, ...extra });
const eaten = (name, calories) => ({ id: `e-${name}`, ...food(name, calories), eatenAt: NOW - 60_000 });
const meal = (items, scheduledAt) => ({
  id: 'm1', name: 'Dinner', scheduledAt, items,
  totals: { calories: items.reduce((s, i) => s + i.calories, 0), protein: items.length, carbs: 2 * items.length, fat: 3 * items.length },
});

beforeEach(() => { state.data = null; state.preview = null; });

describe('what is on the plate', () => {
  test('nothing at all is an empty plate', () => {
    assert.equal(plateView().mode, 'empty');
    state.data = { mode: 'empty', eaten: [], totals: { calories: 0 }, next: null, upcoming: [] };
    assert.deepEqual(plateView().items, []);
  });

  test('foods eaten today are solid', () => {
    state.data = { mode: 'eaten', eaten: [eaten('Toast', 90)], totals: { calories: 90 }, next: null, upcoming: [] };
    const view = plateView();
    assert.equal(view.mode, 'eaten');
    assert.equal(view.eatenCount, 1);
    assert.ok(view.items.every((i) => !i.ghost));
  });

  test('the next planned meal is see-through, and each food knows its place in the meal', () => {
    const dinner = meal([food('Chicken', 248), food('Rice', 260)], NOW + 3600_000);
    state.data = { mode: 'planned', eaten: [], totals: { calories: 0 }, next: dinner, upcoming: [dinner] };
    const view = plateView();
    assert.equal(view.mode, 'planned');
    assert.equal(view.eatenCount, 0);
    assert.deepEqual(view.items.map((i) => [i.name, i.ghost, i.mealId, i.mealIndex]), [['Chicken', true, 'm1', 0], ['Rice', true, 'm1', 1]]);
    assert.equal(view.totals.calories, 508);
    assert.equal(dinner.items[0].ghost, undefined, 'the meal itself is not marked');
  });

  test('a meal planned for today sits beside what was eaten today: solid first, then see-through', () => {
    const toast = eaten('Toast', 90);
    const rest = meal([food('Rice', 260)], NOW + 3600_000);
    state.data = { mode: 'eaten', eaten: [toast], totals: { calories: 90 }, next: null, upcoming: [rest] };
    state.preview = rest;
    const view = plateView();
    assert.equal(view.mode, 'planned');
    assert.equal(view.previewed, true);
    assert.equal(view.eatenCount, 1);
    assert.deepEqual(view.items.map((i) => [i.name, Boolean(i.ghost)]), [['Toast', false], ['Rice', true]]);
    assert.equal(view.totals.calories, 350, 'eaten and still planned together');
  });

  test('a meal planned for another day is shown on its own', () => {
    const later = meal([food('Pasta', 400)], NOW + 3 * 86_400_000);
    state.data = { mode: 'eaten', eaten: [eaten('Toast', 90)], totals: { calories: 90 }, next: null, upcoming: [later] };
    state.preview = later;
    const view = plateView();
    assert.equal(view.eatenCount, 0);
    assert.deepEqual(view.items.map((i) => i.name), ['Pasta']);
    assert.equal(view.totals.calories, 400);
  });
});