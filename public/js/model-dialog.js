import { clear, h } from './dom.js';
import { createModelCarousel } from './model-carousel.js';
import {
  DEFAULT_LOOK, MODEL_CHOICES, MODEL_GROUPS, colorOfChoice,
} from './model-choices.js';

// The pop-up for choosing which 3D model a food you add yourself is drawn with (the #models dialog in the app).
// It holds the look picker (model-carousel.js) and opens on top of whatever is open, such as the add-food sheet.

/**
 * The "Looks like" button of a form: a dot in the look's color and its name, which opens the pop-up. `onPick(look)` is
 * called after a different look is chosen. `.look` is the look now shown; `.set(look)` changes it without the pop-up.
 */
export function createLookButton(look = DEFAULT_LOOK, onPick = () => {}) {
  const dot = h('span', { class: 'dot' });
  const name = h('span', { class: 'look-name' });
  const go = h('span', { class: 'look-go', 'aria-hidden': 'true', text: '›' });
  const button = h('button', { type: 'button', class: 'look-btn', 'aria-haspopup': 'dialog' }, dot, name, go);
  const control = {
    el: button,
    look,
    set(next) {
      control.look = next;
      dot.style.setProperty('--dot', colorOfChoice(next));
      name.textContent = next.name;
      button.setAttribute('aria-label', `Looks like ${next.name}. Choose a different 3D look.`);
    },
  };
  button.addEventListener('click', async () => {
    const picked = await pickLook(control.look);
    if (!picked) return;
    control.set(picked);
    onPick(picked);
  });
  control.set(look);
  return control;
}

/**
 * Opens the pop-up with `current` (a look from model-choices.js) in front.
 * Resolves with the look the person chose, or null when they closed it without choosing.
 */
export function pickLook(current) {
  const dialog = document.querySelector('#models');
  const body = document.querySelector('#models-body');
  const closeButton = document.querySelector('#models-close');
  const start = Math.max(0, MODEL_CHOICES.findIndex((c) => c.id === current?.id));

  return new Promise((resolve) => {
    let chosen = null;
    const carousel = createModelCarousel({
      choices: MODEL_CHOICES, groups: MODEL_GROUPS, index: start, active: false, label: 'Looks for your food',
    });
    const use = h('button', {
      type: 'button', class: 'btn btn-primary', text: 'Use this look',
      onclick: () => { chosen = carousel.choice; dialog.close(); },
    });
    const cancel = h('button', { type: 'button', class: 'btn btn-ghost', text: 'Cancel', onclick: () => dialog.close() });
    clear(body).append(h('div', { class: 'sheet-panel' },
      h('p', { class: 'hint', text: 'Turn the ring to the 3D model this food is drawn with. It loops round.' }),
      carousel.el,
      h('div', { class: 'row-buttons look-actions' }, use, cancel)));

    // The arrow keys work wherever focus is in the pop-up, not only on the ring itself.
    const onKey = (event) => { if (!carousel.el.contains(event.target)) carousel.handleKey(event); };
    const onBackdrop = (event) => { if (event.target === dialog) dialog.close(); };
    const onClose = () => dialog.close();
    dialog.addEventListener('keydown', onKey);
    dialog.addEventListener('click', onBackdrop);
    closeButton.addEventListener('click', onClose);
    dialog.addEventListener('close', () => {
      dialog.removeEventListener('keydown', onKey);
      dialog.removeEventListener('click', onBackdrop);
      closeButton.removeEventListener('click', onClose);
      carousel.dispose();
      clear(body);
      resolve(chosen);
    }, { once: true });

    dialog.showModal();
    carousel.setActive(true);
    carousel.focus();
  });
}
