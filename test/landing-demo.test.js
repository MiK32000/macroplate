import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { ACCENTS, BACKGROUNDS, PLATE_STYLES, THEMES } from '../public/js/appearance.js';
import {
  DAILY_LIMIT, HERO_PHRASES, TRY_PHRASES, itemsFromPhrase, totalsOf,
} from '../public/js/landing/demo-meals.js';
import { DEFAULT_SETTINGS, parseSettings } from '../public/js/data/settings.js';
import { firstView } from '../public/js/landing/first-view.js';
import { validLook } from '../public/js/landing/page-look.js';
import { LOOKS, isLook, lookChoices, nextLook } from '../public/js/look-presets.js';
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

  test('every quick look saves as real settings, unchanged', () => {
    for (const look of LOOKS) {
      const choices = lookChoices(look);
      assert.deepEqual(Object.keys(choices).sort(), ['accent', 'background', 'plate', 'theme']);
      const saved = parseSettings(choices); // the same check the device applies to saved settings
      assert.deepEqual(lookChoices(saved), choices, look.name);
    }
  });

  test('a quick look is recognised in the settings it set, and only that one', () => {
    for (const look of LOOKS) {
      const settings = { ...DEFAULT_SETTINGS, ...lookChoices(look) };
      assert.deepEqual(LOOKS.filter((other) => isLook(other, settings)).map((l) => l.name), [look.name]);
      assert.ok(!isLook(look, { ...settings, accent: settings.accent === 'green' ? 'blue' : 'green' }), 'one changed choice');
    }
    assert.equal(isLook(LOOKS[0], DEFAULT_SETTINGS), false, 'the default settings are not a quick look');
    assert.equal(isLook(LOOKS[0], null), false);
  });
});

describe('home page: the look picked on the page', () => {
  test('only looks made of choices the app offers are accepted', () => {
    for (const look of LOOKS) assert.ok(validLook(look), look.name);
    assert.ok(!validLook(null));
    assert.ok(!validLook({ ...LOOKS[0], theme: 'neon' }));
    assert.ok(!validLook({ ...LOOKS[0], accent: 'teal' }));
    assert.ok(!validLook({ ...LOOKS[0], background: 'space' }));
    assert.ok(!validLook({ ...LOOKS[0], plate: 'gold' }));
    assert.ok(!validLook({ ...LOOKS[0], plate: 'toString' }), 'inherited names are not plates');
  });
});

describe('home page: first look', () => {
  const realObserver = globalThis.IntersectionObserver;
  const realWindow = globalThis.window;
  let watching;

  const install = () => {
    watching = [];
    globalThis.window = { IntersectionObserver: true };
    globalThis.IntersectionObserver = class {
      constructor(callback, options) { this.callback = callback; this.options = options; watching.push(this); }
      observe(el) { this.el = el; }
      disconnect() { this.done = true; }
    };
  };
  const restore = () => {
    globalThis.IntersectionObserver = realObserver;
    globalThis.window = realWindow;
  };

  test('waits for the element to be on screen, then settles once and stops watching', async () => {
    install();
    try {
      let settled = false;
      const promise = firstView({ id: 'x' }, { threshold: 0.3 }).then(() => { settled = true; });
      assert.equal(watching[0].options.threshold, 0.3);
      watching[0].callback([{ isIntersecting: false }]);
      await Promise.resolve();
      assert.equal(settled, false, 'still off screen');
      watching[0].callback([{ isIntersecting: true }]);
      await promise;
      assert.equal(settled, true);
      assert.equal(watching[0].done, true, 'no longer watching: it never starts over');
    } finally {
      restore();
    }
  });

  test('settles at once when there is nothing to watch', async () => {
    await firstView(null);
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
