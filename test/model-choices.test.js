import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import * as THREE from 'three';
import { parseFood } from '../public/js/data/records.js';
import { CATEGORY_META, PRESETS } from '../public/js/foods.js';
import { buildFood, hasAmountModel } from '../public/js/food-models.js';
import {
  DEFAULT_LOOK, MODEL_CHOICES, MODEL_GROUPS, choiceById, choiceForFood, colorOfChoice, lookFields, sampleGrams,
} from '../public/js/model-choices.js';

// The looks a food you add yourself can wear: every 3D model the app has, in the order the picker's ring turns through them.

const size = (model) => {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  return { box, size: box.getSize(new THREE.Vector3()) };
};

describe('the looks a custom food can wear', () => {
  test('every everyday food has its look in the picker, once, so a food added to the catalogue cannot be left out', () => {
    const ids = MODEL_CHOICES.map((c) => c.id);
    assert.equal(new Set(ids).size, ids.length, 'every look has its own id');
    for (const p of PRESETS) assert.equal(ids.filter((id) => id === p.id).length, 1, `${p.name} is in the picker once`);
  });

  test('a look is the three fields a food carries, and nothing more is needed to draw it', () => {
    for (const c of MODEL_CHOICES) {
      assert.ok(Object.hasOwn(CATEGORY_META, c.category), `${c.name}: category ${c.category}`);
      assert.ok(c.variant === null || /^[a-z]{1,16}$/.test(c.variant), `${c.name}: variant ${c.variant}`);
      assert.ok(c.color === null || /^#[0-9a-f]{6}$/i.test(c.color), `${c.name}: color ${c.color}`);
      assert.ok(typeof c.name === 'string' && c.name.length > 1);
      assert.match(colorOfChoice(c), /^#[0-9a-f]{6}$/i);
    }
  });

  test('the ring starts on a plain mound, the look a custom food had before, and the rest follow in groups', () => {
    assert.equal(DEFAULT_LOOK.id, 'mound');
    assert.equal(DEFAULT_LOOK.category, 'other');
    assert.equal(DEFAULT_LOOK.variant, null);
    assert.equal(MODEL_CHOICES[0], DEFAULT_LOOK);
    assert.equal(MODEL_CHOICES.length, 51);
    // Groups follow one another with no gaps, and each look says which group it is in.
    let next = 0;
    for (const g of MODEL_GROUPS) {
      assert.equal(g.start, next, `${g.label} starts where the last group ended`);
      assert.ok(g.count >= 1);
      for (let i = g.start; i < g.start + g.count; i += 1) assert.equal(MODEL_CHOICES[i].group, g.id);
      next += g.count;
    }
    assert.equal(next, MODEL_CHOICES.length);
    assert.ok(MODEL_GROUPS.length >= 5 && MODEL_GROUPS.length <= 9, 'a short row of chips');
  });

  test('the restaurant-style dishes are offered too, since their models exist and nothing else uses them for your own foods', () => {
    for (const id of ['burger', 'sub', 'hotdog', 'wrap', 'soup', 'noodlesoup']) assert.ok(choiceById(id), id);
    assert.equal(choiceById('hotdog').variant, 'hotdog');
    assert.equal(choiceById('noodlesoup').variant, 'noodle');
    assert.equal(choiceById('nothing'), null);
  });

  test('every look draws a real model, the same way the plate does', () => {
    for (const c of MODEL_CHOICES) {
      const { box, size: s } = size(buildFood({ name: c.name, ...lookFields(c), seed: c.id }));
      for (const v of [s.x, s.y, s.z, box.min.y]) assert.ok(Number.isFinite(v), `${c.name}: finite size`);
      assert.ok(Math.abs(box.min.y) < 1e-6, `${c.name} sits on the table`);
      assert.ok(s.x > 0.4 && s.z > 0.4 && s.x < 3.4 && s.z < 3.4, `${c.name}: footprint ${s.x.toFixed(2)} x ${s.z.toFixed(2)}`);
    }
  });

  test('an everyday food picked as a look keeps its own amount-aware model, and a dish uses the category model', () => {
    for (const p of PRESETS) assert.ok(hasAmountModel({ variant: choiceById(p.id).variant }), `${p.name} draws with the amount on the plate`);
    for (const id of ['mound', 'burger', 'sub', 'hotdog', 'wrap', 'soup', 'noodlesoup']) assert.ok(!hasAmountModel({ variant: choiceById(id).variant }), id);
  });

  test('a custom food wearing a look is accepted as it is saved, and comes back the same', () => {
    for (const c of MODEL_CHOICES) {
      const saved = parseFood({
        name: 'My food', ...lookFields(c), grams: 150, calories: 200, protein: 5, carbs: 30, fat: 6,
      });
      assert.equal(saved.category, c.category, c.name);
      assert.equal(saved.variant, c.variant, c.name);
      assert.equal(saved.color, c.color === null ? null : c.color.toLowerCase(), c.name);
    }
  });

  test('a saved food finds its look again from the fields it carries, for every look', () => {
    for (const c of MODEL_CHOICES) {
      assert.equal(choiceForFood(lookFields(c)), c, c.name);
      // the same after the food has been through storage (the color is kept as typed, and does not decide the look)
      assert.equal(choiceForFood({ ...lookFields(c), color: '#123456' }), c, `${c.name} with another tint`);
    }
    // a food that wears none of them (an old or imported one) is shown as the plain mound
    assert.equal(choiceForFood({ category: 'meat', variant: 'nothing' }), DEFAULT_LOOK);
    assert.equal(choiceForFood(null), DEFAULT_LOOK);
    assert.equal(choiceForFood({ category: 'other', variant: undefined }), DEFAULT_LOOK);
  });

  test('a look has a usual amount, so it can be shown on a plate', () => {
    for (const c of MODEL_CHOICES) {
      const grams = sampleGrams(c);
      assert.ok(grams >= 10 && grams <= 500, `${c.name}: ${grams} g`);
    }
    assert.equal(sampleGrams(choiceById('pasta')), PRESETS.find((p) => p.id === 'pasta').serving);
  });
});
