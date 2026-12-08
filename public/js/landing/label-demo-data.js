import { PRESETS } from '../foods.js';
import { parseLabelText } from '../label-parse.js';

// The sample labels of the home page's "update a food from its label" demo (label-demo.js).
//
// Each example is a label as it is printed (`label`) and the way a text reader typically gets it wrong
// (`misreads`: a few characters changed, as they are in life). The demo reads the label with the app's own
// parser (label-parse.js), so what shows up in the form, and what gets flagged, is what the app would do.
// Plain module (no browser APIs).

const row = (name, amount, dv = '', kind = '') => ({ name, amount, dv, kind });

export const EXAMPLES = [
  {
    id: 'hummus', button: 'Hummus', food: 'hummus', name: 'Hummus',
    note: 'No vitamins on file for hummus: the label adds five.',
    label: {
      container: '8 servings per container', serving: '2 Tbsp (28g)', calories: 70,
      rows: [
        row('Total Fat', '5g', '6%'), row('Saturated Fat', '0.5g', '3%', 'indent'), row('Trans Fat', '0g', '', 'indent italic'),
        row('Cholesterol', '0mg', '0%'), row('Sodium', '130mg', '6%'),
        row('Total Carbohydrate', '4g', '1%'), row('Dietary Fiber', '1g', '4%', 'indent'), row('Total Sugars', '0g', '', 'indent'),
        row('Protein', '2g'),
        row('Vitamin D', '0mcg', '0%', 'thin'), row('Calcium', '10mg', '0%', 'thin'), row('Iron', '0.5mg', '2%', 'thin'), row('Potassium', '60mg', '2%', 'thin'),
      ],
    },
    misreads: [['Trans Fat 0g', 'Trans Fat Og'], ['Cholesterol 0mg', 'Cholesterol Omg'], ['Vitamin D 0mcg', 'Vitamin D Omeg']],
  },
  {
    id: 'cereal', button: 'Corn flakes', food: 'cereal', name: 'Corn flakes',
    note: 'Corn flakes have no vitamins on file either: the label adds seven.',
    label: {
      container: 'About 13 servings per container', serving: '1 cup (30g)', calories: 110,
      rows: [
        row('Total Fat', '0.5g', '1%'), row('Saturated Fat', '0g', '0%', 'indent'), row('Cholesterol', '0mg', '0%'), row('Sodium', '210mg', '9%'),
        row('Total Carbohydrate', '25g', '9%'), row('Dietary Fiber', '1g', '4%', 'indent'), row('Total Sugars', '3g', '', 'indent'),
        row('Protein', '2g'),
        row('Vitamin D', '2mcg', '10%', 'thin'), row('Calcium', '10mg', '0%', 'thin'), row('Iron', '8mg', '45%', 'thin'), row('Potassium', '35mg', '0%', 'thin'),
        row('Vitamin B6', '0.5mg', '30%', 'thin'), row('Vitamin B12', '1.4mcg', '60%', 'thin'),
      ],
    },
    misreads: [['Total Fat 0.5g', 'Total Fat 0,5g'], ['Cholesterol 0mg', 'Cholesterol Omg']],
  },
  {
    id: 'pbutter', button: 'Peanut butter', food: 'pbutter', name: 'Peanut butter',
    note: 'A hard-to-read line: the demo flags it, so you check it against the label.',
    label: {
      container: 'About 14 servings per container', serving: '2 Tbsp (32g)', calories: 190,
      rows: [
        row('Total Fat', '16g', '21%'), row('Saturated Fat', '3g', '15%', 'indent'), row('Trans Fat', '0g', '', 'indent italic'),
        row('Cholesterol', '0mg', '0%'), row('Sodium', '140mg', '6%'),
        row('Total Carbohydrate', '7g', '3%'), row('Dietary Fiber', '2g', '7%', 'indent'), row('Total Sugars', '2g', '', 'indent'),
        row('Protein', '7g'),
        row('Vitamin D', '0mcg', '0%', 'thin'), row('Calcium', '15mg', '2%', 'thin'), row('Iron', '0.6mg', '4%', 'thin'), row('Potassium', '200mg', '4%', 'thin'),
      ],
    },
    // The g after 32 was read as a 9, and the g after the protein number was lost.
    misreads: [['(32g)', '(329)'], ['Protein 7g', 'Protein 7']],
  },
  {
    id: 'yogurt', button: 'Greek yogurt', food: 'yogurt', name: 'Greek yogurt',
    note: 'A food that already shows vitamins works too: this vanilla label replaces the numbers of the plain yogurt.',
    label: {
      container: '1 serving per container', serving: '2/3 cup (170g)', calories: 150,
      rows: [
        row('Total Fat', '2.5g', '3%'), row('Saturated Fat', '1.5g', '8%', 'indent'), row('Trans Fat', '0g', '', 'indent italic'),
        row('Cholesterol', '15mg', '5%'), row('Sodium', '70mg', '3%'),
        row('Total Carbohydrate', '17g', '6%'), row('Dietary Fiber', '0g', '0%', 'indent'), row('Total Sugars', '15g', '', 'indent'),
        row('Protein', '14g'),
        row('Vitamin D', '0mcg', '0%', 'thin'), row('Calcium', '150mg', '10%', 'thin'), row('Iron', '0mg', '0%', 'thin'), row('Potassium', '230mg', '6%', 'thin'),
      ],
    },
    misreads: [['Total Fat 2.5g', 'Total Fat 2,5g'], ['Trans Fat 0g', 'Trans Fat Og'], ['Cholesterol 15mg', 'Cholesterol 1Smg']],
  },
];

/** The text a reader makes of an example's photo: the label's lines, with the example's misreads in them. */
export function ocrText(example) {
  const { label } = example;
  const lines = [
    'Nutrition Facts', label.container, `Serving size ${label.serving}`, 'Amount per serving', `Calories ${label.calories}`, '% Daily Value*',
    ...label.rows.map((r) => `${r.name} ${r.amount}${r.dv ? `   ${r.dv}` : ''}`),
  ];
  let text = lines.join('\n');
  for (const [from, to] of example.misreads ?? []) text = text.replace(from, to);
  return text;
}

/** What the app's parser makes of an example (per serving, as the label shows it). */
export const readExample = (example) => parseLabelText(ocrText(example));

/** The app's own numbers for the example's food, per 100 g (what the label would replace). */
export const builtInOf = (example) => PRESETS.find((p) => p.id === example.food).per100;
