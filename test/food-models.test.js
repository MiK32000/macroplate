import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import * as THREE from 'three';
import { buildFood } from '../public/js/food-models.js';
import { CATEGORY_META } from '../public/js/foods.js';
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
        assert.ok(meshes >= 2, `has ${meshes} parts`);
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
