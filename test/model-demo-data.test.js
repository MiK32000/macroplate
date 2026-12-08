import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { offsetOf, wrap } from '../public/js/carousel-math.js';
import { MODEL_CHOICES, MODEL_GROUPS } from '../public/js/model-choices.js';
import { EXAMPLES, lookIndex, routeTo } from '../public/js/landing/model-demo-data.js';

// What the home page's look-picker demo plays, and how it turns the ring to get there.

/** Where a person ends up after following `route` from look number `from`: arrow keys step, a chip jumps to its group. */
function follow(from, route) {
  let at = from;
  for (const move of route) {
    if (move.chip !== undefined) at = MODEL_GROUPS[move.chip].start;
    else at = wrap(at + move.key, MODEL_CHOICES.length);
  }
  return at;
}

describe('the look-picker demo', () => {
  test('its sample foods each have a look that exists, and their button names are their own', () => {
    assert.equal(EXAMPLES.length, 4);
    assert.equal(new Set(EXAMPLES.map((e) => e.button)).size, EXAMPLES.length);
    for (const e of EXAMPLES) {
      assert.ok(lookIndex(e) >= 0, `${e.name}: look "${e.look}" is in the picker`);
      assert.ok(e.name.length > 1 && e.name.length <= 40, 'fits the name box');
      assert.equal(e.button, e.name);
    }
  });

  test('the foods are matched with looks that suit them', () => {
    const look = Object.fromEntries(EXAMPLES.map((e) => [e.name, e.look]));
    assert.equal(look['Grandma’s lasagna'], 'pasta');
    assert.equal(look['Chicken burrito'], 'wrap');
    assert.equal(look['Mango smoothie'], 'oj');
    assert.equal(look['Dad’s chili'], 'soup');
  });

  test('the route to every sample food, from a new form (the plain mound), ends on its look', () => {
    for (const e of EXAMPLES) {
      const route = routeTo(0, lookIndex(e));
      assert.equal(follow(0, route), lookIndex(e), e.name);
      assert.ok(route.length >= 1 && route.length <= 6, `${e.name}: ${route.length} steps`);
    }
  });

  test('from any look to any other, the route arrives, and never takes more than a handful of steps', () => {
    const n = MODEL_CHOICES.length;
    for (let from = 0; from < n; from += 1) {
      for (let to = 0; to < n; to += 1) {
        const route = routeTo(from, to);
        assert.equal(follow(from, route), to, `${from} -> ${to}`);
        assert.ok(route.length <= 8, `${from} -> ${to}: ${route.length} steps`);
      }
    }
  });

  test('a short way round is only arrow presses, and a long way starts by jumping with a group chip', () => {
    assert.deepEqual(routeTo(5, 5), []);
    assert.deepEqual(routeTo(5, 7), [{ key: 1 }, { key: 1 }]);
    assert.deepEqual(routeTo(5, 4), [{ key: -1 }]);
    // The ring loops: from the first look the last is one step left, and the third from last is three.
    assert.deepEqual(routeTo(0, MODEL_CHOICES.length - 1), [{ key: -1 }]);
    assert.deepEqual(routeTo(0, MODEL_CHOICES.length - 3), [{ key: -1 }, { key: -1 }, { key: -1 }]);
    // Far away: the group chip first, then the arrows.
    const far = routeTo(0, lookIndex({ look: 'oj' }));
    assert.equal(far[0].chip, MODEL_GROUPS.findIndex((g) => g.id === 'drinks'));
    assert.ok(far.slice(1).every((m) => m.key !== undefined));
    assert.ok(far.length <= 3);
  });

  test('the demo shows both ways round the ring and the chips', () => {
    const routes = EXAMPLES.map((e) => routeTo(0, lookIndex(e)));
    assert.ok(routes.some((r) => r.some((m) => m.key === -1) && r.every((m) => m.key !== undefined)), 'a trip left, round the end of the ring');
    assert.ok(routes.some((r) => r.some((m) => m.chip !== undefined)), 'a trip by group chip');
    assert.ok(routes.some((r) => r.some((m) => m.key === 1)), 'a trip right');
    for (const e of EXAMPLES) assert.ok(Math.abs(offsetOf(lookIndex(e), 0, MODEL_CHOICES.length)) >= 1);
  });
});
