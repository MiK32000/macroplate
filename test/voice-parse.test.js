import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { matchPreset, parseVoice } from '../public/js/voice-parse.js';

// A fixed "now" so the tests do not depend on the day they run: Thursday 3 Dec 2026, 2:00 pm.
const NOW = new Date(2026, 11, 3, 14, 0);
const parse = (text, settings) => parseVoice(text, { now: NOW, settings });
const at = (y, m, d, h = 0, min = 0) => new Date(y, m - 1, d, h, min).getTime();
const summary = (r) => r.items.map((i) => `${i.preset?.id ?? `?${i.phrase}`}:${i.grams ?? '-'}${i.brand ? `@${i.brand}` : ''}`);

describe('what you ate', () => {
  test('"I had two eggs and a banana for breakfast"', () => {
    const r = parse('I had two eggs and a banana for breakfast');
    assert.equal(r.intent, 'eaten');
    assert.equal(r.meal, 'Breakfast');
    assert.equal(r.when.getTime(), at(2026, 12, 3, 8, 0));
    assert.deepEqual(summary(r), ['eggs:100', 'banana:118']);
  });

  test('weights and measures: grams, cups, slices, halves, number words', () => {
    assert.deepEqual(summary(parse('I ate 200 grams of chicken breast and a cup of rice')), ['chicken:200', 'rice:158']);
    assert.deepEqual(summary(parse('two slices of pizza and half an avocado')), ['pizza:214', 'avocado:68']);
    assert.deepEqual(summary(parse('three eggs')), ['eggs:150']);
    assert.deepEqual(summary(parse('3 eggs')), ['eggs:150']);
    assert.deepEqual(summary(parse('a tablespoon of peanut butter')), ['pbutter:16']);
    assert.deepEqual(summary(parse('6 ounces of salmon')), ['salmon:170.1']);
    assert.deepEqual(summary(parse('a large pizza slice')), ['pizza:139.1']);
  });

  test('with no amount, a food counts as one default serving (your own if you changed it)', () => {
    assert.deepEqual(summary(parse('chicken and rice')), ['chicken:142', 'rice:158']);
    assert.deepEqual(summary(parse('chicken', { servings: { chicken: 250 } })), ['chicken:250']);
  });

  test('no time said means now; a meal name uses its usual time when that has already passed', () => {
    assert.equal(parse('I had an apple').when.getTime(), at(2026, 12, 3, 14, 0));
    assert.equal(parse('I had lunch: pasta').when.getTime(), at(2026, 12, 3, 12, 30));
    // "dinner" would be 6:30 pm, which has not happened yet, so it is treated as now
    const dinner = parse('I had dinner, a salad');
    assert.equal(dinner.intent, 'eaten');
    assert.equal(dinner.when.getTime(), at(2026, 12, 3, 14, 0));
  });

  test('past days', () => {
    const y = parse('yesterday I had a burger');
    assert.equal(y.intent, 'eaten');
    assert.equal(y.when.getTime(), at(2026, 12, 2, 12, 0));
    assert.deepEqual(summary(y), ['?burger:-']);
    const monday = parse('I had pizza on Monday'); // the Monday just gone, not the next one
    assert.equal(monday.when.getTime(), at(2026, 11, 30, 12, 0));
    assert.equal(parse('I had cereal this morning').when.getTime(), at(2026, 12, 3, 8, 0));
  });

  test('"and" inside a dish does not split it', () => {
    const r = parse('I had mac and cheese and a coke');
    assert.deepEqual(summary(r), ['?mac and cheese:-', 'cola:355']);
  });
});

describe('plans', () => {
  test('"plan chicken and rice for dinner tomorrow at 6:30 pm"', () => {
    const r = parse('Plan chicken and rice for dinner tomorrow at 6:30 pm');
    assert.equal(r.intent, 'plan');
    assert.equal(r.meal, 'Dinner');
    assert.equal(r.when.getTime(), at(2026, 12, 4, 18, 30));
    assert.deepEqual(summary(r), ['chicken:142', 'rice:158']);
  });

  test('future wording and clock times without am/pm', () => {
    assert.equal(parse("I'll have a bagel at 6:15 pm").intent, 'plan');
    const dinner = parse('dinner at 7: salmon');
    assert.equal(dinner.intent, 'plan');
    assert.equal(dinner.when.getTime(), at(2026, 12, 3, 19, 0));
    assert.equal(parse('breakfast at 7: oatmeal').when.getTime(), at(2026, 12, 3, 7, 0));
    assert.equal(parse('lunch at 1 pizza').when.getTime(), at(2026, 12, 3, 13, 0));
    assert.equal(parse('snack at 3 an apple').when.getTime(), at(2026, 12, 3, 15, 0));
    assert.equal(parse('plan an apple tomorrow at noon').when.getTime(), at(2026, 12, 4, 12, 0));
  });

  test('a planned meal whose time has passed today moves to tomorrow', () => {
    const r = parse('plan lunch: a banana');
    assert.equal(r.intent, 'plan');
    assert.equal(r.when.getTime(), at(2026, 12, 4, 12, 30));
  });

  test('weekdays and days of the week', () => {
    const fri = parse('plan pizza for friday');
    assert.equal(fri.intent, 'plan');
    assert.equal(fri.when.getTime(), at(2026, 12, 4, 12, 0));
    assert.equal(parse('plan pizza on monday').when.getTime(), at(2026, 12, 7, 12, 0));
    assert.equal(parse('plan pizza on thursday').when.getTime(), at(2026, 12, 10, 12, 0)); // today is Thursday: next week
  });

  test('repeats over a span of days', () => {
    const weekdays = parse('lunch every weekday a turkey sandwich');
    assert.equal(weekdays.intent, 'plan');
    assert.equal(weekdays.meal, 'Lunch');
    assert.deepEqual(weekdays.repeat, { days: [1, 2, 3, 4, 5], spanDays: 7 });
    assert.deepEqual(summary(weekdays), ['?turkey sandwich:-']);

    const daily = parse('breakfast every day for 10 days oatmeal');
    assert.deepEqual(daily.repeat, { days: [0, 1, 2, 3, 4, 5, 6], spanDays: 10 });
    assert.deepEqual(summary(daily), ['oats:234']);

    assert.deepEqual(parse('dinner every monday for two weeks pasta').repeat, { days: [1], spanDays: 14 });
    assert.equal(parse('I had an apple').repeat, null);
  });
});

describe('restaurants', () => {
  test('"from McDonald\'s" covers the whole order', () => {
    const r = parse("I had a Big Mac and fries from McDonald's");
    assert.equal(r.intent, 'eaten');
    assert.deepEqual(summary(r), ["?big mac:-@McDonald's", "fries:113@McDonald's"]);
  });

  test('a chain named inside one item', () => {
    const r = parse("McDonald's fries and a banana");
    assert.deepEqual(summary(r), ["fries:113@McDonald's", 'banana:118']);
    const bowl = parse('a Chipotle burrito bowl');
    assert.equal(bowl.items[0].brand, 'Chipotle');
    assert.equal(bowl.items[0].phrase, 'burrito bowl');
  });

  test('a restaurant named once also covers items only a restaurant would have', () => {
    const r = parse("a banana and a whopper at Burger King");
    assert.equal(r.items.find((i) => i.phrase === 'whopper').brand, 'Burger King');
  });
});

describe('matching foods', () => {
  test('whole names match, look-alikes do not', () => {
    assert.equal(matchPreset('scrambled eggs')?.id, 'eggs');
    assert.equal(matchPreset('grilled chicken')?.id, 'chicken');
    assert.equal(matchPreset('orange juice')?.id, 'oj');
    assert.equal(matchPreset('orange')?.id, 'orange');
    assert.equal(matchPreset('sweet potato')?.id, 'sweetpot');
    assert.equal(matchPreset('cheese pizza')?.id, 'pizza');
    assert.equal(matchPreset('blueberries')?.id, 'berries');
    assert.equal(matchPreset('chicken sandwich'), null);
    assert.equal(matchPreset('peanut butter sandwich'), null);
    assert.equal(matchPreset('chicken salad'), null);
    assert.equal(matchPreset('sweet potato fries'), null);
    assert.equal(matchPreset(''), null);
  });
});

describe('bad input', () => {
  test('nothing useful in, nothing invented out', () => {
    for (const text of ['', '   ', 'um', 'uh okay so', '???']) {
      const r = parse(text);
      assert.deepEqual(r.items, [], text);
      assert.equal(r.warnings.length, 1, text);
    }
  });

  test('never throws on odd text', () => {
    for (const text of ['1/0 eggs', '9999999 eggs', 'at 99:99 pm eggs', '🍕🍕', 'x'.repeat(5000), 'and and and, , ;', "mcdonald's"]) {
      assert.doesNotThrow(() => parse(text), text);
    }
  });
});
