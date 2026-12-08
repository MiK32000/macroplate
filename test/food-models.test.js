import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import * as THREE from 'three';
import { buildFood, hasAmountModel } from '../public/js/food-models.js';
import { CATEGORY_META, PRESETS } from '../public/js/foods.js';
import { PRESET_MODELS } from '../public/js/food-presets.js';
import { mulberry32 } from '../public/js/food-kit.js';
import { guessModel } from '../public/js/food-category.js';

// The 3D models are built from code, so nothing can be "missing a file", but a typo in a
// builder would still draw nothing, or something enormous. Check every kind, headless.

const VARIANTS = {
  fruit: [null, 'banana', 'berries', 'citrus'],
  root: [null, 'lump'],
  sandwich: [null, 'hotdog'],
  pizza: [null, 'plain'],
  soup: [null, 'noodle'],
  drink: [null, 'hot'],
};

const measure = (model) => {
  model.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(model);
  let meshes = 0;
  model.traverse((o) => { if (o.isMesh) meshes += 1; });
  return { box, size: box.getSize(new THREE.Vector3()), meshes };
};

describe('3D food models', () => {
  for (const category of Object.keys(CATEGORY_META)) {
    for (const variant of VARIANTS[category] ?? [null]) {
      test(`${category}${variant ? `/${variant}` : ''} builds a finite model resting on the plate`, () => {
        const { box, size, meshes } = measure(buildFood({ name: 'Test food', category, variant, color: null, seed: 'seed' }));
        assert.ok(meshes >= 1, `has ${meshes} parts`);
        for (const v of [size.x, size.y, size.z, box.min.y]) assert.ok(Number.isFinite(v), 'finite size');
        assert.ok(Math.abs(box.min.y) < 1e-6, 'sits on y = 0');
        assert.ok(size.x > 0.4 && size.x < 3.2 && size.z > 0.4 && size.z < 3.2, `footprint ${size.x.toFixed(2)} x ${size.z.toFixed(2)}`);
        assert.ok(size.y > 0.1 && size.y < 3.2, `height ${size.y.toFixed(2)}`);
      });
    }
  }

  test('the same food is always drawn the same way', () => {
    const a = measure(buildFood({ name: 'Big Mac', category: 'burger', seed: '1' })).size;
    const b = measure(buildFood({ name: 'Big Mac', category: 'burger', seed: '1' })).size;
    assert.deepEqual(a, b);
  });

  test('a color changes the broth, the cup and the bun', () => {
    const colors = (item) => {
      const found = new Set();
      buildFood({ ...item, seed: 's' }).traverse((o) => { if (o.isMesh && o.material.color) found.add(o.material.color.getHexString()); });
      return found;
    };
    assert.ok(colors({ name: 'a', category: 'soup', color: '#c9552f' }).has('c9552f'));
    assert.ok(colors({ name: 'a', category: 'drink', color: '#f08aa8' }).has('f08aa8'));
    assert.ok([...colors({ name: 'a', category: 'burger', color: '#d9993f' })].length > 4);
  });

  test('an unknown category falls back to a plain mound instead of failing', () => {
    const { meshes } = measure(buildFood({ name: 'Mystery', category: 'dragon', seed: 's' }));
    assert.ok(meshes >= 1);
  });

  test('every name the matcher recognises maps to a category that can be drawn', () => {
    const names = ['Big Mac', 'Chicken sandwich', 'Hot dog', 'Chicken burrito', 'Pepperoni pizza', 'Zuppa Toscana soup', 'Vanilla latte', 'Orange juice', 'Caesar salad'];
    for (const name of names) {
      const { category } = guessModel(name);
      assert.ok(CATEGORY_META[category], `${name} -> ${category}`);
    }
  });
});

// Every food in the everyday list has a model of that food that also shows how much of it there is.
describe('everyday food models', () => {
  const build = (p, grams) => buildFood({ name: p.name, category: p.category, variant: p.variant, color: null, grams, seed: 's' });
  // Every part of the model, as a box, so two amounts of a food can be told apart by what is drawn.
  const fingerprint = (model) => {
    model.updateMatrixWorld(true);
    const parts = [];
    model.traverse((o) => {
      if (!o.isMesh) return;
      const b = new THREE.Box3().setFromObject(o);
      parts.push([b.min.x, b.min.y, b.min.z, b.max.x, b.max.y, b.max.z].map((v) => v.toFixed(2)).join(','));
    });
    return parts.join('|');
  };

  test('all 44 everyday foods have their own model, named by the food\'s variant', () => {
    assert.equal(PRESETS.length, 44);
    assert.deepEqual(Object.keys(PRESET_MODELS).sort(), PRESETS.map((p) => p.id).sort());
    for (const p of PRESETS) {
      assert.equal(p.variant, p.id, `${p.id}: the model id is kept in the saved food's variant`);
      assert.ok(hasAmountModel(p), `${p.id} is drawn by its own model`);
    }
  });

  for (const p of PRESETS) {
    test(`${p.id}: half, the usual serving and double all build a sane model resting on the plate`, () => {
      for (const grams of [p.serving * 0.5, p.serving, p.serving * 2]) {
        const { box, size, meshes } = measure(build(p, grams));
        assert.ok(meshes >= 1, `${grams} g has ${meshes} parts`);
        for (const v of [size.x, size.y, size.z, box.min.y]) assert.ok(Number.isFinite(v), `${grams} g: finite size`);
        assert.ok(Math.abs(box.min.y) < 1e-6, `${grams} g: sits on y = 0`);
        assert.ok(size.x > 0.3 && size.x < 3.6 && size.z > 0.3 && size.z < 3.6, `${grams} g: footprint ${size.x.toFixed(2)} x ${size.z.toFixed(2)}`);
        assert.ok(size.y > 0.02 && size.y < 3.6, `${grams} g: height ${size.y.toFixed(2)}`);
      }
    });

    test(`${p.id}: more food looks like more food`, () => {
      assert.notEqual(fingerprint(build(p, p.serving * 0.5)), fingerprint(build(p, p.serving * 2)));
    });
  }

  test('a model with no weight still builds the usual serving', () => {
    const chicken = PRESETS.find((p) => p.id === 'chicken');
    assert.equal(fingerprint(build(chicken, 0)), fingerprint(build(chicken, chicken.serving)));
  });

  test('butter is cut off a stick: 1 tablespoon is 1/8 of a stick, a stick is all of it, more is more sticks', () => {
    const butterMesh = (grams) => PRESET_MODELS.butter({ rnd: mulberry32(1), color: new THREE.Color(0xf3d36b), grams, ref: 14, id: 'butter' });
    const slabs = (grams) => { // bare pieces of butter: boxes about as long as one tablespoon (4.75 / 8)
      let n = 0;
      butterMesh(grams).traverse((o) => {
        if (o.isMesh && !Array.isArray(o.material) && o.geometry.parameters?.width < 0.62 && o.geometry.parameters?.width > 0.3) n += 1;
      });
      return n;
    };
    const stickLength = (grams) => measure(butterMesh(grams)).size.x;
    assert.equal(slabs(14), 1, '1 tbsp: one slab');
    assert.equal(slabs(28), 2, '2 tbsp: two slabs');
    assert.equal(slabs(56), 4, '4 tbsp: four slabs (half a stick)');
    assert.equal(slabs(113), 8, 'a 113 g stick: eight slabs, not eight and a sliver');
    assert.ok(stickLength(14) < 5.2, 'the 1 tbsp slab still sits by the stick it came from');
    const one = measure(butterMesh(113)).size.z;
    const two = measure(butterMesh(226)).size.z;
    assert.ok(two > one * 1.9, 'two sticks are twice as wide as one');
  });
});