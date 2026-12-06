import { h } from './dom.js';
import {
  GRAM_OPTION, convertCount, describeAmount, formatCount, optionText,
} from './portions.js';
import { field } from './ui.js';

/**
 * "How many" and "Portion": a count box next to a list of units (slices, cups, oz, grams...).
 * The count moves by whole numbers for things you count, by quarters for cups, and so on, and
 * switching unit keeps the amount the same (1 cup becomes 8 fl oz). Everything is read out in grams.
 *
 *   const amount = createAmount({ options, option, count, onChange });
 *   amount.el       put this on the page
 *   amount.grams()  the amount in grams
 *   amount.portion() "2 slices", or null when the unit is plain grams
 */
export function createAmount({
  options, option = options[0], count = 1, onChange = () => {}, compact = false, label = '',
} = {}) {
  let list = options;
  let touched = false;

  const countInput = h('input', {
    class: 'input', type: 'number', inputmode: 'decimal', min: '0', step: String(option.step),
    value: count === '' ? '' : formatCount(count), 'aria-label': `${label}How many`,
  });
  const select = h('select', { class: 'input', 'aria-label': `${label}Portion` });

  const current = () => list[Number(select.value)] ?? list[0];
  const number = () => Number(countInput.value) || 0;
  const grams = () => Math.max(0, number() * current().grams);

  function paintLabels() {
    const n = number() || 1;
    [...select.options].forEach((o, i) => { o.textContent = optionText(list[i], n); });
  }

  function paintList(selected) {
    select.replaceChildren(...list.map((o, i) => h('option', { value: String(i), text: optionText(o, number() || 1) })));
    select.value = String(Math.max(0, list.indexOf(selected)));
    countInput.step = String(current().step);
  }

  let before = grams();
  countInput.addEventListener('input', () => { touched = true; paintLabels(); before = grams(); onChange(); });
  select.addEventListener('change', () => {
    touched = true;
    const next = current();
    countInput.step = String(next.step);
    if (before > 0) countInput.value = formatCount(convertCount(before, next));
    paintLabels();
    before = grams();
    onChange();
  });

  paintList(option);

  const el = compact
    ? h('span', { class: 'amount compact' }, countInput, select)
    : h('div', { class: 'grid-2 amount' }, field('How many', countInput), field('Portion', select));

  return {
    el,
    grams,
    portion: () => describeAmount(current(), number()),
    get option() { return current(); },
    /** True once the person has changed the count or the unit themselves. */
    get touched() { return touched; },
    /** Swap the list of units (lookups bring more once they load, a drink has fluid ounces). */
    setOptions(next, { option: pick, count: nextCount, keepGrams = false } = {}) {
      const keptGrams = grams();
      const keptKey = current().key;
      list = next;
      const target = pick ?? next.find((o) => o.key === keptKey) ?? next[0] ?? GRAM_OPTION;
      paintList(target);
      if (nextCount !== undefined) countInput.value = nextCount === '' ? '' : formatCount(nextCount);
      else if (keepGrams && keptGrams > 0) countInput.value = formatCount(convertCount(keptGrams, target));
      paintLabels();
      before = grams();
      onChange();
    },
    focus: () => countInput.focus(),
  };
}
