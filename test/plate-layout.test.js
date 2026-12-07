import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { USABLE, layoutSlots } from '../public/js/plate-layout.js';

// Where a food sits, as an angle from the front of the plate: 0 is the front, positive is to the right.
const angleOf = (slot) => Math.atan2(slot.x, slot.z);
const wrap = (a) => Math.atan2(Math.sin(a), Math.cos(a));
const ringOf = (slots) => (slots.length > 6 ? slots.slice(1) : slots); // with more than 6 foods, food 1 is in the middle

describe('where the foods sit on the plate', () => {
  test('nothing, one food, and many', () => {
    assert.deepEqual(layoutSlots(0), []);
    assert.equal(layoutSlots(1).length, 1);
    assert.equal(layoutSlots(1)[0].x, 0);
    for (let n = 2; n <= 9; n += 1) assert.equal(layoutSlots(n).length, n, `${n} foods`);
  });

  test('every food stays on the flat part of the plate', () => {
    for (let n = 2; n <= 9; n += 1) {
      for (const s of layoutSlots(n)) assert.ok(Math.hypot(s.x, s.z) + s.r <= USABLE + 0.1, `${n} foods: ${JSON.stringify(s)}`);
    }
  });

  test('food 1 is at the back, and with more than 6 foods the first sits in the middle', () => {
    const six = layoutSlots(6);
    assert.ok(Math.abs(six[0].x) < 1e-9 && six[0].z < 0);
    const nine = layoutSlots(9);
    assert.equal(nine[0].x, 0);
    assert.equal(nine[0].z, 0);
  });

  test('"next" (right arrow, swipe left) brings in the food to the right, so the plate turns the way the arrow points', () => {
    // To show a food the plate turns until it faces the front. The next food is further to the right
    // (a bigger angle), so it arrives from the right while the one before leaves to the left.
    // (Two foods sit exactly opposite each other, so left and right are the same turn: nothing to check.)
    for (let n = 3; n <= 9; n += 1) {
      const ring = ringOf(layoutSlots(n));
      for (let i = 0; i < ring.length; i += 1) {
        const step = wrap(angleOf(ring[(i + 1) % ring.length]) - angleOf(ring[i])); // includes last -> first
        assert.ok(step > 0.1, `${n} foods: moving from food ${i + 1} to the next goes the wrong way (${step.toFixed(2)} rad)`);
      }
    }
  });

  test('the foods are evenly spread, so every step turns the plate by the same amount', () => {
    for (let n = 3; n <= 9; n += 1) {
      const ring = ringOf(layoutSlots(n));
      const steps = ring.map((s, i) => wrap(angleOf(ring[(i + 1) % ring.length]) - angleOf(s)));
      for (const step of steps) assert.ok(Math.abs(step - (2 * Math.PI) / ring.length) < 1e-9, `${n} foods`);
    }
  });
});
