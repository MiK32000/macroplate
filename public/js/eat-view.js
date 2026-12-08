import { api } from './api.js';
import { clear, h } from './dom.js';
import {
  amountLabel, kcal, timeLabel, toTimeInput, toast, whenLabel,
} from './format.js';
import { emit, state } from './state.js';
import { field } from './ui.js';

// "Confirm eaten": the small pop-up behind a food's Confirm button (Totals and Items screens). A planned meal for
// today is shown see-through on the plate, one food at a time; here the person says when they ate that food and how
// many calories they really had (all of it, or just part), and that food becomes real, solid food on today's plate.
// The rest of the meal stays planned, and see-through, until each of its foods is confirmed.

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

/** `meal`: a planned meal ({ id, name, scheduledAt, items, totals }) scheduled for today. `index`: which of its foods was eaten. */
export function openEat(meal, index) {
  const food = meal.items[index];
  if (!food) return;
  const planned = food;
  const plannedKcal = Math.round(planned.calories);

  const when = h('input', { class: 'input', type: 'time', value: toTimeInput(new Date()), required: true });
  // A food with no calories (black coffee, water) is confirmed as it is: there is nothing to change.
  const calories = h('input', {
    class: 'input', type: 'number', inputmode: 'numeric', min: '1', max: '100000', step: '1', value: String(plannedKcal),
    disabled: plannedKcal < 1,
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
      const eaten = plannedKcal < 1 ? 0 : Number(calories.value);
      if (plannedKcal >= 1 && (!Number.isFinite(eaten) || eaten < 1)) { error.textContent = 'Enter how many calories you ate.'; return; }
      submit.disabled = true;
      try {
        // Leaving the calories as planned keeps the amount exactly as planned.
        const { meal: rest } = await api.eatMealItem(meal.id, {
          item: index, eatenAt, ...(Math.round(eaten) === plannedKcal || plannedKcal < 1 ? {} : { calories: eaten }),
        });
        dialog.close();
        toast(`${food.name} eaten at ${timeLabel(eatenAt)} · ${kcal(eaten)}`);
        // What is left of the meal stays on the plate, see-through, beside the solid food just eaten (it is one of
        // today's planned meals, so it is there anyway). A meal picked in the calendar stays picked while it has foods.
        if (state.preview?.id === meal.id) state.preview = rest;
        emit('mutated');
      } catch (err) {
        error.textContent = err.message;
      } finally {
        submit.disabled = false;
      }
    },
  },
  h('p', { class: 'hint', text: `${food.name} · ${amountLabel(food)}` }),
  h('p', { class: 'field-hint', text: `From ${meal.name}, planned for ${whenLabel(meal.scheduledAt)}` }),
  h('div', { class: 'grid-2' },
    field('Time eaten', when),
    field('Calories eaten', h('span', { class: 'with-unit' }, calories, h('span', { class: 'unit', text: 'kcal' })))),
  note,
  h('p', { class: 'field-hint', text: 'Once you confirm, this food turns solid on today’s plate. The rest of the meal stays see-through.' }),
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
