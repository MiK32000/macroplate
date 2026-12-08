import assert from 'node:assert/strict';
import { afterEach, describe, test } from 'node:test';
import { rememberEntered } from '../public/js/data/custom-foods.js';
import { myFoodById, myFoods, useMyFoods } from '../public/js/my-foods.js';

// The foods a person added themselves, as the food chooser and Settings read them.

const entered = (name) => ({ name, category: 'other', grams: 100, calories: 100, protein: 5, carbs: 10, fat: 3 });
const kept = (...names) => names.reduce((set, name) => rememberEntered(set, entered(name)).set, {});

describe('the foods a person added themselves, in the app', () => {
  afterEach(() => useMyFoods({}));

  test('none to start with', () => {
    assert.deepEqual(myFoods(), []);
    assert.equal(myFoodById('my-nothing'), null);
  });

  test('they are listed A to Z and found by id', () => {
    const set = kept('Zucchini bread', 'apple crumble', 'Mac and cheese');
    useMyFoods(set);
    assert.deepEqual(myFoods().map((f) => f.name), ['apple crumble', 'Mac and cheese', 'Zucchini bread']);
    const [first] = myFoods();
    assert.equal(myFoodById(first.id), first);
    assert.equal(myFoodById('__proto__'), null);
    assert.equal(myFoodById('toString'), null);
  });

  test('a new set replaces the old one, and anything that is not a set empties it', () => {
    useMyFoods(kept('One', 'Two'));
    assert.equal(myFoods().length, 2);
    useMyFoods(kept('Three'));
    assert.deepEqual(myFoods().map((f) => f.name), ['Three']);
    for (const junk of [null, undefined, 'x', 7, []]) {
      useMyFoods(kept('Four'));
      useMyFoods(junk);
      assert.deepEqual(myFoods(), [], String(junk));
    }
  });

  test('what is not a valid food is left out', () => {
    const good = kept('Good');
    useMyFoods({ ...good, 'my-bad': { name: 'Bad', per100: { calories: 99999, protein: 1, carbs: 1, fat: 1 }, category: 'other', serving: 100 } });
    assert.deepEqual(myFoods().map((f) => f.name), ['Good']);
  });
});
