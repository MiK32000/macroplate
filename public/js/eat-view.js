import { api } from './api.js';
import { clear, h } from './dom.js';
import {
  kcal, timeLabel, toTimeInput, toast, whenLabel,
} from './format.js';
import { emit } from './state.js';
import { field } from './ui.js';

// "Confirm eaten": the small pop-up behind the button on the Totals screen. A planned meal for today is
// shown see-through on the plate; here the person says when they ate it and how many calories they really
// had (all of it, or just part), and it becomes real, solid food on today's plate.

const $ = (selector) => document.querySelector(selector);
const dialog = $('#eat');

/** The time of day typed in the box, on today's date (or null if the box is empty). */
function timeToday(value) {
  const match = /^(\d{1,2}):(\d{2})/.exec(value);
  if (!match) return null;
  const at = new Date();
  at.setHours(Number(match[1]), Number(match[2]), 0, 0);
  return at.getTime();
}

/** `meal`: a planned meal ({ id, name, scheduledAt, items, totals }) scheduled for today. */
export function openEat(meal) {
  const planned = meal.totals;
  const plannedKcal = Math.round(planned.calories);

  const when = h('input', { class: 'input', type: 'time', value: toTimeInput(new Date()), required: true });
  const calories = h('input', {
    class: 'input', type: 'number', inputmode: 'numeric', min: '1', max: '100000', step: '1', value: String(plannedKcal),
  });
  const note = h('p', { class: 'field-hint eat-note' });
  const error = h('p', { class: 'form-error', role: 'alert' });
  const submit = h('button', { class: 'btn btn-primary btn-block', type: 'submit', text: 'Confirm' });

  /** What share of the plan was eaten, with the macros that goes with. */
  const share = () => {
    const eaten = Number(calories.value);
    return Number.isFinite(eaten) && eaten > 0 && plannedKcal > 0 ? eaten / plannedKcal : 1;
  };
  const paintNote = () => {
    const f = share();
    const macros = `P ${Math.round(planned.protein * f)} g · C ${Math.round(planned.carbs * f)} g · F ${Math.round(planned.fat * f)} g`;
    note.textContent = Math.abs(f - 1) < 0.005
      ? `All of it: ${macros}`
      : `${Math.round(f * 100)}% of the planned ${kcal(plannedKcal)}: ${macros}`;
  };
  calories.addEventListener('input', paintNote);
  paintNote();

  const form = h('form', {
    class: 'sheet-panel', novalidate: true,
    onsubmit: async (event) => {
      event.preventDefault();
      error.textContent = '';
      const eatenAt = timeToday(when.value);
      if (eatenAt === null) { error.textContent = 'Pick when you ate it.'; return; }
      const eaten = Number(calories.value);
      if (!Number.isFinite(eaten) || eaten < 1) { error.textContent = 'Enter how many calories you ate.'; return; }
      submit.disabled = true;
      try {
        // Leaving the calories as planned keeps every amount exactly as planned.
        await api.eatMeal(meal.id, { eatenAt, ...(Math.round(eaten) === plannedKcal ? {} : { calories: eaten }) });
        dialog.close();
        toast(`${meal.name} eaten at ${timeLabel(eatenAt)} · ${kcal(eaten)}`);
        emit('mutated'); // today's plate now shows it, solid
      } catch (err) {
        error.textContent = err.message;
      } finally {
        submit.disabled = false;
      }
    },
  },
  h('p', { class: 'hint', text: `${meal.name} · planned for ${whenLabel(meal.scheduledAt)}` }),
  h('div', { class: 'grid-2' },
    field('Time eaten', when),
    field('Calories eaten', h('span', { class: 'with-unit' }, calories, h('span', { class: 'unit', text: 'kcal' })))),
  note,
  h('p', { class: 'field-hint', text: 'Once you confirm, the see-through meal turns solid on today’s plate.' }),
  error,
  h('div', { class: 'row-buttons' }, submit,
    h('button', { type: 'button', class: 'btn btn-ghost', text: 'Cancel', onclick: () => dialog.close() })));

  clear($('#eat-body')).append(form);
  dialog.showModal();
}

export function initEat() {
  $('#eat-close').addEventListener('click', () => dialog.close());
  // A click on the dimmed backdrop lands on the <dialog> element itself.
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
}
