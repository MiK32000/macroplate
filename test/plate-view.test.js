import assert from 'node:assert/strict';
import { beforeEach, describe, test } from 'node:test';
import { plateItems, plateView, state } from '../public/js/state.js';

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

  test('a meal planned for tomorrow is not on the plate, not even see-through', () => {
    const tomorrow = { ...meal([food('Pasta', 400)], NOW + 86_400_000), id: 'm2', name: 'Tomorrow' };
    // Nothing else: the plate is empty (the plan is known, for the calendar, but it is not drawn).
    state.data = { mode: 'empty', eaten: [], totals: { calories: 0 }, next: tomorrow, upcoming: [tomorrow], planned: [] };
    const none = plateView();
    assert.equal(none.mode, 'empty');
    assert.deepEqual(plateItems(), []);
    assert.equal(none.meal, null);
    // With something eaten today, only that is on the plate.
    state.data = { mode: 'eaten', eaten: [eaten('Toast', 90)], totals: { calories: 90 }, next: tomorrow, upcoming: [tomorrow], planned: [] };
    const some = plateView();
    assert.equal(some.mode, 'eaten');
    assert.deepEqual(some.items.map((i) => i.name), ['Toast']);
    assert.ok(some.items.every((i) => !i.ghost && i.mealId === undefined), 'nothing to confirm');
    // Even if the data has no `planned` list at all, the next meal (tomorrow's) is not drawn.
    state.data = { mode: 'planned', eaten: [], totals: { calories: 0 }, next: tomorrow, upcoming: [tomorrow] };
    assert.equal(plateView().mode, 'empty');
    assert.deepEqual(plateItems(), []);
  });

  test('foods eaten today are solid', () => {
    state.data = { mode: 'eaten', eaten: [eaten('Toast', 90)], totals: { calories: 90 }, next: null, upcoming: [] };
    const view = plateView();
    assert.equal(view.mode, 'eaten');
    assert.equal(view.eatenCount, 1);
    assert.ok(view.items.every((i) => !i.ghost));
  });

  test('a meal planned for today is see-through, and each food knows its place in the meal', () => {
    const dinner = meal([food('Chicken', 248), food('Rice', 260)], NOW + 3600_000);
    state.data = { mode: 'planned', eaten: [], totals: { calories: 0 }, next: dinner, upcoming: [dinner], planned: [dinner] };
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

  test('a meal planned for another day, picked in the calendar, is shown with what was eaten today', () => {
    const later = meal([food('Pasta', 400)], NOW + 3 * 86_400_000);
    state.data = { mode: 'eaten', eaten: [eaten('Toast', 90)], totals: { calories: 90 }, next: null, upcoming: [later] };
    state.preview = later;
    const view = plateView();
    assert.equal(view.eatenCount, 1);
    assert.deepEqual(view.items.map((i) => [i.name, Boolean(i.ghost)]), [['Toast', false], ['Pasta', true]]);
    assert.equal(view.totals.calories, 490);
  });

  test('planned foods stay on the plate when food is added: the new food is solid, the planned ones stay see-through', () => {
    const dinner = meal([food('Chicken', 248), food('Rice', 260)], NOW + 3600_000);
    state.data = { mode: 'planned', eaten: [], totals: { calories: 0 }, next: dinner, upcoming: [dinner], planned: [dinner] };
    assert.deepEqual(plateView().items.map((i) => i.name), ['Chicken', 'Rice']);
    // Now a snack is logged: the plan is still there, behind it.
    state.data = { mode: 'planned', eaten: [eaten('Toast', 90)], totals: { calories: 90 }, next: dinner, upcoming: [dinner], planned: [dinner] };
    const view = plateView();
    assert.equal(view.mode, 'planned');
    assert.equal(view.previewed, false);
    assert.equal(view.eatenCount, 1);
    assert.deepEqual(view.items.map((i) => [i.name, Boolean(i.ghost)]), [['Toast', false], ['Chicken', true], ['Rice', true]]);
    assert.equal(view.totals.calories, 598, 'eaten and still planned together');
    // A second snack goes in too, and the see-through foods keep their meal and place for Confirm.
    state.data = { ...state.data, eaten: [eaten('Toast', 90), eaten('Apple', 80)] };
    const again = plateView();
    assert.deepEqual(again.items.map((i) => i.name), ['Toast', 'Apple', 'Chicken', 'Rice']);
    assert.deepEqual(again.items.filter((i) => i.ghost).map((i) => [i.mealId, i.mealIndex, i.mealName]), [['m1', 0, 'Dinner'], ['m1', 1, 'Dinner']]);
  });

  test('several planned meals for today are all on the plate, each food knowing its own meal', () => {
    const lunch = { ...meal([food('Soup', 150)], NOW - 3600_000), id: 'm0', name: 'Lunch' }; // time passed, not confirmed
    const dinner = meal([food('Chicken', 248)], NOW + 3600_000);
    state.data = { mode: 'planned', eaten: [], totals: { calories: 0 }, next: lunch, upcoming: [lunch, dinner], planned: [lunch, dinner] };
    const view = plateView();
    assert.deepEqual(view.meals.map((m) => m.name), ['Lunch', 'Dinner']);
    assert.equal(view.meal.name, 'Lunch', 'the heading is about the first');
    assert.deepEqual(view.items.map((i) => [i.name, i.mealId]), [['Soup', 'm0'], ['Chicken', 'm1']]);
    assert.equal(view.totals.calories, 398);
  });

  test('the plate holds nine: the planned foods are kept and the oldest eaten ones are dropped first', () => {
    const many = Array.from({ length: 8 }, (_, i) => eaten(`Snack ${i}`, 50));
    const dinner = meal([food('Chicken', 248), food('Rice', 260)], NOW + 3600_000);
    state.data = { mode: 'planned', eaten: many, totals: { calories: 400 }, next: dinner, upcoming: [dinner], planned: [dinner] };
    const shown = plateItems();
    assert.equal(shown.length, 9);
    assert.deepEqual(shown.slice(-2).map((i) => i.name), ['Chicken', 'Rice']);
    assert.equal(shown[0].name, 'Snack 1');
  });

  test('the calendar-picked meal is added to the ones already planned for today', () => {
    const dinner = meal([food('Chicken', 248)], NOW + 3600_000);
    const friday = { ...meal([food('Pasta', 400)], NOW + 3 * 86_400_000), id: 'm9', name: 'Friday' };
    state.data = { mode: 'planned', eaten: [eaten('Toast', 90)], totals: { calories: 90 }, next: dinner, upcoming: [dinner, friday], planned: [dinner] };
    state.preview = friday;
    const view = plateView();
    assert.deepEqual(view.items.map((i) => i.name), ['Toast', 'Chicken', 'Pasta']);
    assert.equal(view.meal.name, 'Friday', 'the heading is about the one picked');
    assert.equal(view.previewed, true);
    state.preview = dinner; // picking one that is already there does not repeat it
    assert.deepEqual(plateView().items.map((i) => i.name), ['Toast', 'Chicken']);
  });
});