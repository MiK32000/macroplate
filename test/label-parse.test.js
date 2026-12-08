import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { cleanText, isComplete, labelWarnings, mergeReadings, parseLabelText } from '../public/js/label-parse.js';

// The text of a label as a text reader gives it back: stray rules and bullets, a zero read as an O,
// "mcg" read as "meg", the big calorie number on a line of its own.

const HUMMUS = `
Nutrition Facts
8 servings per container
Serving size 2 Tbsp (28g)
Amount per serving
Calories
70
% Daily Value*
Total Fat 5g 6%
Saturated Fat 0.5g 3%
Trans Fat Og
Cholesterol Omg 0%
Sodium 130mg 6%
Total Carbohydrate 4g 1%
Dietary Fiber 1g 4%
Total Sugars Og
Includes Og Added Sugars 0%
Protein 2g
| Vitamin D Omeg 0%
Calcium 10mg 0%
Iron 0.5mg 2%
Potassium 60mg 2%
`;

describe('reading a nutrition label', () => {
  test('a typical US label, read line by line', () => {
    const r = parseLabelText(HUMMUS);
    assert.equal(r.servingGrams, 28);
    assert.equal(r.servingText, '2 Tbsp (28g)');
    assert.equal(r.calories, 70);
    assert.equal(r.fat, 5);
    assert.equal(r.carbs, 4);
    assert.equal(r.protein, 2);
    assert.deepEqual(r.micros, { sodium: 130, vitD: 0, calcium: 10, iron: 0.5, potassium: 60 });
    assert.deepEqual(r.guessed, ['calories'], 'the calories were on a line of their own, so they get a second look');
    assert.deepEqual(labelWarnings(r), []);
  });

  test('calories on the same line, a dual-column label (per serving first), and a serving without brackets', () => {
    const r = parseLabelText(`Serving size 30g
Calories 230 1840
Total Fat 8g 10% 64g 82%
Total Carbohydrate 37g 13%
Protein 3g
Sodium 0.16g 7%
Vitamin D 2mcg 10%
Iron 8mg 45%`);
    assert.equal(r.servingGrams, 30);
    assert.equal(r.calories, 230);
    assert.equal(r.fat, 8);
    assert.equal(r.carbs, 37);
    assert.equal(r.protein, 3);
    assert.equal(r.micros.sodium, 160, 'grams of sodium become milligrams');
    assert.equal(r.micros.vitD, 2);
    assert.equal(r.micros.iron, 8);
    assert.deepEqual(r.guessed, []);
  });

  test('the serving size can sit on the line under its name', () => {
    const r = parseLabelText('Serving size\n1 cup (240mL)\nCalories 120\nTotal Fat 0g\nTotal Carbohydrate 30g\nProtein 0g');
    assert.equal(r.servingGrams, 240);
    assert.equal(r.servingIsMl, true);
  });

  test('old-style labels: calories from fat are skipped, vitamins that only show a % Daily Value are worked out from it', () => {
    const r = parseLabelText(`Serving Size 1 cup (228g)
Calories 250 Calories from Fat 110
Total Fat 12g 18%
Saturated Fat 3g 15%
Total Carbohydrate 31g 10%
Protein 5g
Vitamin A 4% • Vitamin C 2%
Calcium 20% • Iron 4%`);
    assert.equal(r.calories, 250);
    assert.equal(r.fat, 12);
    assert.equal(r.micros.vitA, 36, '4% of 900 µg');
    assert.equal(r.micros.vitC, 1.8, '2% of 90 mg');
    assert.equal(r.micros.calcium, 260, '20% of 1300 mg');
    assert.equal(r.micros.iron, 0.72, '4% of 18 mg');
    assert.deepEqual(r.guessed.sort(), ['calcium', 'iron', 'vitA', 'vitC']);
  });

  test('a label that gives everything per 100 g (no serving size) uses 100 g', () => {
    const r = parseLabelText(`Typical values per 100g
Energy 1230kJ / 294kcal
Fat 11g
of which saturates 4.1g
Carbohydrate 38g
Protein 7.5g
Salt 1.2g`);
    assert.equal(r.servingGrams, 100);
    assert.equal(r.calories, 294);
    assert.equal(r.fat, 11, 'the "saturates" line is not the fat');
    assert.equal(r.carbs, 38);
    assert.equal(r.protein, 7.5);
  });

  test('saturated and trans fat are never mistaken for the total fat', () => {
    const r = parseLabelText('Saturated Fat 4g 20%\nTrans Fat 0g\nTotal Fat 9g 12%\nProtein 2g');
    assert.equal(r.fat, 9);
  });

  test('a g read as a 9 in the serving size is offered as a guess', () => {
    const r = parseLabelText('Serving size 2 Tbsp (289)\nCalories 70');
    assert.equal(r.servingGrams, 28);
    assert.ok(r.guessed.includes('servingGrams'));
  });

  test('grams that do not fit the household measure beside them (an extra digit) are offered as a guess', () => {
    // Seen on a real read of "2 Tbsp (28g)": the g came out as "9g", so the serving became 289 g.
    const r = parseLabelText('Serving size                   2 Tbsp (289g)\nCalories 70');
    assert.equal(r.servingGrams, 28);
    assert.ok(r.guessed.includes('servingGrams'));
    // Cannot be rescued by dropping a digit: kept as read, but still marked for checking.
    const odd = parseLabelText('Serving size 2 Tbsp (1200g)\nCalories 70');
    assert.equal(odd.servingGrams, 1200);
    assert.ok(odd.guessed.includes('servingGrams'));
    const ounce = parseLabelText('Serving size 1 oz (289g)\nCalories 70');
    assert.equal(ounce.servingGrams, 28);
    assert.ok(ounce.guessed.includes('servingGrams'));
  });

  test('real servings of very light, heavy and runny foods are not doubted', () => {
    const cases = [
      ['2 Tbsp (28g)', 28], ['2/3 cup (55g)', 55], ['1 cup (30g)', 30], ['1 cup (8g)', 8], // cereal, popcorn
      ['1 1/2 cup (360g)', 360], ['1 Tbsp (21g)', 21], ['1 tsp (6g)', 6], ['2 Tbsp (6g)', 6], // honey, salt, whipped topping
      ['3 oz (85g)', 85], ['1 oz (28g)', 28], ['1 slice (21g)', 21], ['1 cup (240mL)', 240], ['8 fl oz (240mL)', 240], ['1 bar (40g)', 40],
    ];
    for (const [text, grams] of cases) {
      const r = parseLabelText(`Serving size ${text}\nCalories 70`);
      assert.equal(r.servingGrams, grams, text);
      assert.ok(!r.guessed.includes('servingGrams'), `${text} is not a guess`);
    }
  });

  test('a number with no unit is used but marked as a guess', () => {
    const r = parseLabelText('Serving size 28g\nCalories 70\nTotal Fat 5 6%\nProtein 2g');
    assert.equal(r.fat, 5);
    assert.ok(r.guessed.includes('fat'));
    assert.ok(!r.guessed.includes('protein'));
  });

  test('nothing readable gives nothing, and never throws', () => {
    for (const junk of ['', '   ', null, undefined, '!!!! ???? ####', 'Ingredients: milk, sugar, high protein blend']) {
      const r = parseLabelText(junk);
      assert.equal(r.calories, null);
      assert.equal(r.servingGrams, null);
      assert.deepEqual(r.micros, {});
    }
  });

  test('text cleaning: rules and bullets go, O becomes 0 next to a unit, commas are decimals or thousands', () => {
    assert.equal(cleanText('Fat Og | 5,5g • 1,840'), 'Fat 0g 5.5g 1840');
    assert.equal(cleanText('Iron 1O mg'), 'Iron 10 mg', 'a letter O after a digit and before a unit is a zero');
    assert.equal(cleanText('Total Fat Og'), 'Total Fat 0g');
    assert.equal(cleanText('Vitamin D Omeg 0%'), 'Vitamin D 0mcg 0%');
    assert.equal(cleanText('Vitamin D 2 meg'), 'Vitamin D 2mcg');
  });
});

describe('checking what was read', () => {
  const good = { servingGrams: 28, calories: 70, protein: 2, carbs: 4, fat: 5, micros: {} };

  test('plausible numbers raise nothing', () => assert.deepEqual(labelWarnings(good), []));

  test('a missing serving size is asked for', () => {
    assert.match(labelWarnings({ ...good, servingGrams: null })[0], /serving size in grams/);
  });

  test('macros heavier than the serving mean a misread', () => {
    assert.match(labelWarnings({ ...good, fat: 59 }).join(' '), /Fat \(59 g\) is more than the whole serving \(28 g\)/);
    assert.match(labelWarnings({ ...good, protein: 12, carbs: 12, fat: 12 }).join(' '), /add up to more than the serving size/, 'each fits, together they do not');
  });

  test('calories that do not fit the macros are flagged, small differences from rounding are not', () => {
    assert.match(labelWarnings({ ...good, calories: 170 }).join(' '), /do not match/);
    assert.deepEqual(labelWarnings({ ...good, calories: 60 }), []);
    assert.deepEqual(labelWarnings({ ...good, calories: 5, protein: 0, carbs: 1, fat: 0, servingGrams: 240 }), [], 'a near-zero drink');
  });

  test('a vitamin far above any Daily Value is flagged', () => {
    assert.match(labelWarnings({ ...good, micros: { calcium: 26000 } }).join(' '), /Calcium looks very high/);
  });
});

describe('combining several readings of one photo', () => {
  const reading = (over) => ({
    servingGrams: 28, servingText: '2 Tbsp (28g)', servingIsMl: false, calories: 70, fat: 5, carbs: 4, protein: 2, micros: {}, guessed: [], ...over,
  });

  test('one reading is used as it is', () => {
    const only = reading({});
    assert.equal(mergeReadings([only]), only);
  });

  test('the value most readings agree on wins, so one misread (5g read as 59) is outvoted', () => {
    const merged = mergeReadings([reading({ fat: 59, guessed: ['fat'] }), reading({}), reading({ fat: 5 })]);
    assert.equal(merged.fat, 5);
    assert.deepEqual(merged.guessed, []);
  });

  test('the serving text beside the winning grams is from a clear reading of them, not from a guess', () => {
    const guessed = reading({ servingText: '2 Tbsp (289g)', guessed: ['servingGrams'] });
    const merged = mergeReadings([guessed, reading({})]);
    assert.equal(merged.servingGrams, 28);
    assert.equal(merged.servingText, '2 Tbsp (28g)');
    assert.deepEqual(merged.guessed, []);
  });

  test('a number only one reading found is kept, and a field no reading found stays empty', () => {
    const merged = mergeReadings([reading({ calories: null, micros: { calcium: 10 } }), reading({ protein: null, micros: { iron: 0.5 } })]);
    assert.equal(merged.calories, 70);
    assert.equal(merged.protein, 2);
    assert.deepEqual(merged.micros, { calcium: 10, iron: 0.5 });
    assert.equal(mergeReadings([reading({ carbs: null }), reading({ carbs: null })]).carbs, null);
  });

  test('a clear reading outweighs two guesses that disagree, and a lone guess stays marked as one', () => {
    const merged = mergeReadings([reading({ fat: 59, guessed: ['fat'] }), reading({ fat: 55, guessed: ['fat'] }), reading({ fat: 5 })]);
    assert.equal(merged.fat, 5);
    const guess = mergeReadings([reading({ fat: 59, guessed: ['fat'] }), reading({ fat: null })]);
    assert.equal(guess.fat, 59);
    assert.deepEqual(guess.guessed, ['fat']);
  });

  test('the serving text comes from the reading whose serving size won', () => {
    const merged = mergeReadings([reading({ servingGrams: 289, servingText: 'x' }), reading({}), reading({})]);
    assert.equal(merged.servingGrams, 28);
    assert.equal(merged.servingText, '2 Tbsp (28g)');
  });

  test('a reading is complete only with every main number, nothing doubtful and nothing implausible', () => {
    assert.equal(isComplete(reading({})), true);
    assert.equal(isComplete(reading({ calories: null })), false);
    assert.equal(isComplete(reading({ guessed: ['fat'] })), false);
    assert.equal(isComplete(reading({ calories: 400 })), false, 'the calories do not fit the macros');
  });
});