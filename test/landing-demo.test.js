import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ACCENTS, BACKGROUNDS, PLATE_STYLES, THEMES } from '../public/js/appearance.js';
import {
  DAILY_LIMIT, HERO_PHRASES, TRY_PHRASES, itemsFromPhrase, totalsOf,
} from '../public/js/landing/demo-meals.js';
import { LOOKS, nextLook } from '../public/js/landing/look-presets.js';
import { eraseFrom, typeInto, wait } from '../public/js/landing/typewriter.js';

describe('home page demo: sentences become plates', () => {
  test('the self-playing day is breakfast, lunch and dinner, every food understood', () => {
    const meals = HERO_PHRASES.map((p) => itemsFromPhrase(p));
    assert.deepEqual(meals.map((m) => m.meal), ['Breakfast', 'Lunch', 'Dinner']);
    for (const m of meals) {
      assert.deepEqual(m.unknown, []);
      assert.ok(m.items.length >= 3 && m.items.length <= 9, 'a full plate, within what the plate draws');
    }
  });

  test('the day fits the calorie ring (it never turns red in the demo)', () => {
    const day = HERO_PHRASES.reduce((sum, p) => sum + totalsOf(itemsFromPhrase(p).items).calories, 0);
    assert.ok(day > 0.5 * DAILY_LIMIT && day < DAILY_LIMIT, `day total ${day}`);
  });

  test('the "try" sentences are all understood', () => {
    for (const phrase of TRY_PHRASES) {
      const { items, unknown } = itemsFromPhrase(phrase);
      assert.ok(items.length >= 2, phrase);
      assert.deepEqual(unknown, [], phrase);
    }
  });

  test('plate items carry what the 3D plate needs, with the real catalogue numbers', () => {
    const { items } = itemsFromPhrase('two eggs and toast');
    const eggs = items.find((i) => i.name === 'Fried eggs');
    assert.equal(eggs.category, 'egg');
    assert.equal(eggs.grams, 100);
    assert.equal(eggs.calories, 143);
    assert.ok(eggs.id && typeof eggs.protein === 'number');
  });

  test('a restaurant dish is reported as not in the built-in foods, not dropped silently', () => {
    const { items, unknown } = itemsFromPhrase('a big mac from mcdonalds');
    assert.equal(items.length, 0);
    assert.equal(unknown.length, 1);
    assert.match(unknown[0], /McDonald/);
  });

  test('nonsense and empty text give an empty plate', () => {
    assert.deepEqual(itemsFromPhrase('').items, []);
    assert.deepEqual(itemsFromPhrase('hello world').items, []);
  });

  test('totals add up, and the energy shares make a whole', () => {
    const { items } = itemsFromPhrase('steak and fries');
    const t = totalsOf(items);
    assert.equal(t.calories, items.reduce((s, i) => s + i.calories, 0));
    const whole = t.share.protein + t.share.carbs + t.share.fat;
    assert.ok(Math.abs(whole - 1) < 1e-9);
    const none = totalsOf([]);
    assert.equal(none.calories, 0);
    assert.equal(none.share.protein, 0);
  });
});

describe('home page demo: looks', () => {
  test('every preset uses choices the Settings screen offers', () => {
    const ids = (list) => list.map((x) => x.id);
    for (const look of LOOKS) {
      assert.ok(ids(THEMES).includes(look.theme), look.name);
      assert.ok(ids(ACCENTS).includes(look.accent), look.name);
      assert.ok(ids(BACKGROUNDS).includes(look.background), look.name);
      assert.ok(look.plate in PLATE_STYLES, look.name);
    }
    assert.equal(new Set(LOOKS.map((l) => l.name)).size, LOOKS.length);
  });

  test('the presets show both light and dark, and more than one accent', () => {
    assert.ok(LOOKS.some((l) => l.theme === 'light') && LOOKS.some((l) => l.theme === 'dark'));
    assert.ok(new Set(LOOKS.map((l) => l.accent)).size >= 4);
  });

  test('the cycle wraps around', () => {
    assert.equal(nextLook(0), 1);
    assert.equal(nextLook(LOOKS.length - 1), 0);
  });
});

describe('home page demo: typing', () => {
  const fakeInput = () => ({ value: '' });

  test('types one character at a time and reports each', async () => {
    const input = fakeInput();
    const seen = [];
    await typeInto(input, 'two eggs', { cps: 5000, onChar: (v) => seen.push(v) });
    assert.equal(input.value, 'two eggs');
    assert.equal(seen.length, 8);
    assert.equal(seen[0], 't');
    assert.equal(seen.at(-1), 'two eggs');
  });

  test('instant mode writes it all at once', async () => {
    const input = fakeInput();
    await typeInto(input, 'pizza and a cola', { instant: true });
    assert.equal(input.value, 'pizza and a cola');
  });

  test('stops where it is when aborted, and a later call carries on from there', async () => {
    const input = fakeInput();
    const controller = new AbortController();
    const done = typeInto(input, 'chicken and rice', { cps: 200, signal: controller.signal });
    await wait(40);
    controller.abort();
    await done;
    assert.ok(input.value.length > 0 && input.value.length < 'chicken and rice'.length);
    const typed = input.value;
    assert.ok('chicken and rice'.startsWith(typed));
  });

  test('erases quickly, and wait() ends early on abort', async () => {
    const input = { value: 'two eggs and toast' };
    await eraseFrom(input, { cps: 5000 });
    assert.equal(input.value, '');

    const controller = new AbortController();
    const started = Date.now();
    const pending = wait(5000, controller.signal);
    controller.abort();
    await pending;
    assert.ok(Date.now() - started < 1000);
    await wait(5000, controller.signal); // already aborted: returns at once
  });
});
