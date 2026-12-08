import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  RING, dragTo, groupAt, offsetOf, settleTarget, slotAt, wrap,
} from '../public/js/carousel-math.js';

// The arithmetic behind the look picker's ring: where each item sits as the ring turns, and where a swipe lands.

describe('the ring', () => {
  test('it loops: stepping left from the first item lands on the last, and right from the last on the first', () => {
    assert.equal(wrap(-1, 51), 50);
    assert.equal(wrap(51, 51), 0);
    assert.equal(wrap(0, 51), 0);
    assert.equal(wrap(-52, 51), 50);
    assert.equal(wrap(103, 51), 1);
  });

  test('an item is placed by the short way round, so the last item sits just left of the first', () => {
    assert.equal(offsetOf(50, 0, 51), -1);
    assert.equal(offsetOf(1, 0, 51), 1);
    assert.equal(offsetOf(0, 50, 51), 1);
    assert.equal(offsetOf(25, 0, 51), 25);
    assert.ok(Math.abs(offsetOf(26, 0, 51)) <= 25.5);
    // between two items while the ring turns
    assert.ok(Math.abs(offsetOf(2, 1.25, 51) - 0.75) < 1e-9);
    assert.ok(Math.abs(offsetOf(50, 0.5, 51) - -1.5) < 1e-9);
  });

  test('the front item is the largest and sits in front; the ones beside it curve away and shrink', () => {
    const front = slotAt(0);
    assert.equal(front.x, 0);
    assert.equal(front.z, 0);
    const right = slotAt(1);
    const left = slotAt(-1);
    assert.ok(right.x > 0 && left.x < 0, 'right items are on the right');
    assert.ok(Math.abs(right.x + left.x) < 1e-9 && Math.abs(right.z - left.z) < 1e-9 && right.scale === left.scale, 'the ring is symmetric');
    assert.ok(right.z < 0, 'items beside the front one are further away');
    assert.ok(front.scale > right.scale && right.scale > slotAt(2).scale);
  });

  test('items fade out well before the ring turns them behind the front, and are not drawn past that', () => {
    assert.ok(slotAt(RING.shown - 0.5).scale < slotAt(2).scale);
    assert.equal(slotAt(RING.shown).visible, false);
    assert.equal(slotAt(-RING.shown - 1).visible, false);
    for (const d of [0, 0.5, 1, 1.5, 2]) assert.equal(slotAt(d).visible, true, `offset ${d}`);
    // a few items each side are shown at a time, however long the ring is
    const shown = Array.from({ length: 51 }, (_, i) => slotAt(offsetOf(i, 10, 51))).filter((s) => s.visible).length;
    assert.ok(shown >= 5 && shown <= 7, `${shown} items drawn`);
  });
});

describe('swiping the ring', () => {
  test('the ring follows the finger: dragging right brings the item on the left to the front, and the other way round', () => {
    assert.ok(dragTo(10, 120, 120) < 10, 'a drag to the right turns to an earlier item');
    assert.equal(dragTo(10, 120, 120), 9);
    assert.equal(dragTo(10, -240, 120), 12);
    assert.equal(dragTo(10, 0, 120), 10);
  });

  test('where a drag comes to rest: the nearest whole item, with a flick carrying it a little further', () => {
    assert.equal(settleTarget(4.4), 4);
    assert.equal(settleTarget(4.6), 5);
    assert.equal(settleTarget(-0.6), -1);
    assert.equal(settleTarget(4.1, 8), 5, 'a quick swipe from just past an item goes one on');
    assert.equal(settleTarget(4.1, -8), 4, 'a flick back, from the same place, comes back to it');
    assert.ok(settleTarget(0, 40) > settleTarget(0, 8), 'a harder flick goes further');
    assert.equal(settleTarget(0, 1000), 7, 'but never more than a few items');
    assert.equal(settleTarget(0, -1000), -7);
  });

  test('one ordinary swipe moves one item, not two', () => {
    // 0.84 of an item dragged, at a normal swiping speed of about 7 items a second
    assert.equal(settleTarget(0.84, 7), 1);
    // a short quick flick: a third of an item, quickly
    assert.equal(settleTarget(0.33, 5.6), 1);
    // and the same going the other way
    assert.equal(settleTarget(-0.84, -7), -1);
  });
});

describe('groups', () => {
  const groups = [{ id: 'a', start: 0 }, { id: 'b', start: 5 }, { id: 'c', start: 9 }];
  test('an item belongs to the group that starts at or before it', () => {
    assert.equal(groupAt(groups, 0).id, 'a');
    assert.equal(groupAt(groups, 4).id, 'a');
    assert.equal(groupAt(groups, 5).id, 'b');
    assert.equal(groupAt(groups, 8).id, 'b');
    assert.equal(groupAt(groups, 50).id, 'c');
  });
});
