// The live demo in the home page's "fix any food with its label" section. A sample nutrition label is "photographed",
// read by the app's own label reader (label-parse.js, through label-demo-data.js), and the numbers it makes of it
// land in the same kind of review form the app has: anything doubtful is marked, the live checks (labelWarnings) run
// on every edit, and the was-and-now numbers per 100 g are worked out the way the app works them out.
// It plays through the sample labels by itself; the moment a visitor touches a number, or picks a label, it is theirs.
// Nothing is saved anywhere: this is only a demonstration. No camera, no upload, no third party.

import { per100FromServing, per100Text } from '../data/labels.js';
import { h } from '../dom.js';
import { labelWarnings } from '../label-parse.js';
import { NUTRIENTS, formatAmount } from '../nutrients.js';
import { EXAMPLES, builtInOf, readExample } from './label-demo-data.js';
import { wait } from './typewriter.js';

const $ = (selector) => document.querySelector(selector);
const reduceMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const MAIN = ['servingGrams', 'calories', 'protein', 'carbs', 'fat'];
const MAIN_NAME = { servingGrams: 'the serving size', calories: 'the calories', protein: 'the protein', carbs: 'the carbs', fat: 'the fat' };
/** Which line of a printed label holds which number. */
const ROW_KEY = {
  'Total Fat': 'fat', 'Total Carbohydrate': 'carbs', Protein: 'protein', Sodium: 'sodium', 'Vitamin D': 'vitD',
  Calcium: 'calcium', Iron: 'iron', Potassium: 'potassium', 'Vitamin B6': 'b6', 'Vitamin B12': 'b12',
};
const HOLD_MS = 4200; // how long a finished label stays before the next one

const numberOrNull = (input) => (input.value.trim() === '' || !Number.isFinite(Number(input.value)) ? null : Number(input.value));
const text = (n) => (Number.isFinite(n) ? String(n) : '');

/** The printed label, as a set of page parts (a white sheet, whatever the page's colors are, like paper). */
function sheetNodes({ label }) {
  const rows = [];
  let vitamins = false;
  for (const r of label.rows) {
    if (r.kind === 'thin' && !vitamins) { vitamins = true; rows.push(h('hr', { class: 'ld-rule thick' })); }
    rows.push(h('p', { class: `ld-row ${r.kind}`, 'data-key': ROW_KEY[r.name] },
      h('span', {}, h('b', { text: r.name }), ` ${r.amount}`),
      r.dv ? h('b', { text: r.dv }) : null));
  }
  return [
    h('p', { class: 'ld-nf-title', text: 'Nutrition Facts' }),
    h('p', { class: 'ld-nf-small', text: label.container }),
    h('hr', { class: 'ld-rule heavy' }),
    h('p', { class: 'ld-nf-serving', 'data-key': 'servingGrams' }, h('b', { text: 'Serving size' }), h('b', { text: label.serving })),
    h('hr', { class: 'ld-rule heavy' }),
    h('p', { class: 'ld-nf-small', text: 'Amount per serving' }),
    h('p', { class: 'ld-nf-cal', 'data-key': 'calories' }, h('b', { text: 'Calories' }), h('b', { class: 'big', text: String(label.calories) })),
    h('hr', { class: 'ld-rule medium' }),
    h('p', { class: 'ld-nf-dv', text: '% Daily Value*' }),
    ...rows,
  ];
}

const sheetLabel = (ex) => `A sample nutrition label for ${ex.name.toLowerCase()}: ${ex.label.calories} calories per ${ex.label.serving}.`;
const hintText = (ex) => `${ex.note} Edit any number to see the checks react.`;
/** "Was, per 100 g" and "Label, per 100 g" for a food whose boxes hold `now`. */
const compareNodes = (ex, now) => [
  h('p', { class: 'field-hint', text: `Was, per 100 g: ${per100Text(builtInOf(ex))}` }),
  h('p', { class: 'macro-summary', text: `Label, per 100 g: ${per100Text(per100FromServing(now, now.servingGrams))}` }),
];
const microNodes = (micros) => NUTRIENTS.filter((n) => Number.isFinite(micros[n.key])).map((n, i) => h('li', { style: { '--i': String(i) } },
  n.label, h('b', { text: formatAmount(n.key, micros[n.key]) })));

export async function initLabelDemo({ seen = Promise.resolve() } = {}) {
  const root = $('#label-demo');
  if (!root) return;
  const form = $('#ld-review');
  const sheet = $('#ld-sheet');
  const frame = sheet.parentElement;
  const status = $('#ld-status');
  const nameEl = $('#ld-name');
  const fromEl = $('#ld-from');
  const hint = $('#ld-hint');
  const microsEl = $('#ld-micros');
  const microTitle = $('#ld-micro-title');
  const checks = $('#ld-checks');
  const compare = $('#ld-compare');
  const notes = compare.parentElement;
  const saveButton = $('#ld-save');
  const saved = $('#ld-saved');
  const warn = $('#ld-warn');
  const warnOk = $('#ld-warn-ok');
  const replay = $('#ld-replay');
  const buttons = [...$('#ld-buttons').querySelectorAll('.try-btn')];
  const field = Object.fromEntries(MAIN.map((key) => {
    const label = form.querySelector(`[data-field="${key}"]`);
    return [key, { input: label.querySelector('input'), note: label.querySelector('[data-note]') }];
  }));

  let example = EXAMPLES[0]; // the label on show
  let reading = readExample(example);
  let playing = false; // a label is part-way through being read
  let warned = false; // the first-use warning has been shown
  let engaged = false; // the visitor has touched the demo
  let acknowledged = false; // the checks were shown and Save pressed once
  let run = null; // AbortController of the play-through under way

  /* ------------------------------------------------------------ painting */

  const setStatus = (value) => { status.textContent = value; };
  const paintNote = (key, value, ok = false) => { field[key].note.textContent = value; field[key].note.classList.toggle('ok', ok); };
  const say = (value, tone = '') => { saved.textContent = value; saved.className = `ld-saved ${tone}`.trim(); };
  const doubts = () => [...MAIN.filter((key) => !Number.isFinite(reading[key]) || reading.guessed.includes(key)), ...reading.guessed.filter((k) => !MAIN.includes(k))];
  const count = () => MAIN.filter((key) => Number.isFinite(reading[key])).length + Object.keys(reading.micros).length;

  function noteFor(key) {
    const said = key === 'servingGrams' && reading.servingText ? `The label says: ${reading.servingText}` : '';
    if (!Number.isFinite(reading[key])) return 'Not read. Type it from the label.';
    if (reading.guessed.includes(key)) return said ? `Check this one. ${said}` : 'Check this one.';
    return said;
  }

  /** Starts a label: the food's name, its note, and an empty form. */
  function begin(ex) {
    example = ex;
    reading = readExample(ex);
    for (const b of buttons) b.setAttribute('aria-pressed', String(b.textContent.trim() === ex.button));
    nameEl.textContent = ex.name;
    fromEl.textContent = ' · everyday food';
    hint.textContent = hintText(ex);
    for (const key of MAIN) {
      field[key].input.value = '';
      field[key].input.classList.remove('is-flagged', 'read-in');
      paintNote(key, '');
    }
    microsEl.replaceChildren();
    microTitle.textContent = 'Vitamins & minerals';
    checks.replaceChildren();
    compare.replaceChildren();
    say('');
    acknowledged = false;
    sheet.replaceChildren();
    sheet.setAttribute('aria-label', 'A sample nutrition label');
  }

  const showSheet = (ex) => { sheet.replaceChildren(...sheetNodes(ex)); sheet.setAttribute('aria-label', sheetLabel(ex)); };

  function putField(key, flash) {
    const { input } = field[key];
    input.value = text(reading[key]);
    if (flash && Number.isFinite(reading[key])) { input.classList.remove('read-in'); void input.offsetWidth; input.classList.add('read-in'); }
  }

  function putMicros() {
    const n = Object.keys(reading.micros).length;
    microsEl.replaceChildren(...microNodes(reading.micros));
    microTitle.textContent = n ? `Vitamins & minerals · ${n} read` : 'Vitamins & minerals · none found';
  }

  /** Marks what the reader was unsure of (in the form and on the label), as the app does. */
  function markDoubts() {
    for (const key of MAIN) {
      const unsure = !Number.isFinite(reading[key]) || reading.guessed.includes(key);
      field[key].input.classList.toggle('is-flagged', unsure);
      paintNote(key, noteFor(key));
    }
    for (const key of doubts()) sheet.querySelector(`[data-key="${key}"]`)?.classList.add('ld-doubt');
  }

  const readStatus = () => {
    const k = doubts().length;
    return `Read ${count()} numbers from the photo. ${k ? `${k} marked to double-check.` : 'Check them against the label.'}`;
  };

  const readNow = () => ({
    servingGrams: numberOrNull(field.servingGrams.input), calories: numberOrNull(field.calories.input), protein: numberOrNull(field.protein.input),
    carbs: numberOrNull(field.carbs.input), fat: numberOrNull(field.fat.input), micros: reading.micros,
  });

  /** The live checks and the was-and-now numbers, from what is in the boxes now. */
  function repaint() {
    const now = readNow();
    const problems = labelWarnings(now);
    checks.replaceChildren(...problems.map((p) => h('li', { text: p })));
    compare.replaceChildren();
    const ready = [now.calories, now.protein, now.carbs, now.fat].every((n) => n !== null) && now.servingGrams >= 1 && now.servingGrams <= 5000;
    if (ready) compare.append(...compareNodes(example, now));
    return { problems, now };
  }

  /** The finished read of a label, all at once (no motion): what an interrupted or reduced-motion visit shows. */
  function settle(ex) {
    begin(ex);
    showSheet(ex);
    frame.classList.remove('scanning');
    for (const key of MAIN) putField(key, false);
    putMicros();
    markDoubts();
    repaint();
    setStatus(readStatus());
  }

  /** Checking a marked number against the label: the mark goes, as it does in the app once it is edited. */
  function confirm(key) {
    field[key]?.input.classList.remove('is-flagged');
    if (field[key]) paintNote(key, 'Checked against the label.', true);
    sheet.querySelector(`[data-key="${key}"]`)?.classList.remove('ld-doubt');
  }

  /** Save, with the same rules as the app: nothing missing, a sensible serving, and a second press once notes were shown. */
  function save() {
    const { problems, now } = repaint();
    const missing = [['serving size', now.servingGrams], ['calories', now.calories], ['protein', now.protein], ['carbs', now.carbs], ['fat', now.fat]].find(([, n]) => n === null);
    if (missing) { say(`Enter the ${missing[0]} (type 0 if the label says 0).`, 'err'); return false; }
    if (now.servingGrams < 1 || now.servingGrams > 5000) { say('The serving size must be between 1 g and 5000 g.', 'err'); return false; }
    if (problems.length && !acknowledged) {
      acknowledged = true;
      say('Please look at the notes above. If the numbers are right as they are, press Save again.', 'err');
      return false;
    }
    const was = Math.round(builtInOf(example).calories);
    const now100 = Math.round(per100FromServing(now, now.servingGrams).calories);
    say(`${example.name} would now be ${now100} kcal per 100 g, was ${was}. (Demo: nothing is saved.)`, 'ok');
    return true;
  }

  const pressed = async (button, signal) => {
    button.classList.add('pressed');
    await wait(260, signal);
    button.classList.remove('pressed');
  };

  /* ---------------------------------------------------------- playing a label */

  /**
   * One label, start to finish: pick the food, "take" the photo, read it, fill in the form, mark what is doubtful.
   * With `finish`, it then checks the marked numbers and saves, as a careful person would. A visitor's pick stops
   * after the reading, so the numbers are theirs to edit. Every pause ends the moment `signal` aborts.
   */
  async function play(ex, signal, { fast = false, finish = false } = {}) {
    const step = async (ms) => { await wait(fast ? Math.round(ms / 3) : ms, signal); return !signal.aborted; };
    playing = true;
    begin(ex);
    setStatus(`Updating ${ex.name}. Next: a photo of its label.`);
    if (!(await step(800))) return;
    showSheet(ex);
    setStatus('Photo taken.');
    if (!(await step(700))) return;
    frame.classList.add('scanning');
    setStatus('Reading the label on this device…');
    if (!(await step(1800))) return;
    frame.classList.remove('scanning');
    for (const key of MAIN) {
      putField(key, true);
      if (!(await step(260))) return;
    }
    putMicros();
    if (!(await step(260 + 90 * Object.keys(reading.micros).length))) return;
    markDoubts();
    repaint();
    setStatus(readStatus());
    if (!finish) { playing = false; return; }

    if (!(await step(2200))) return;
    for (const key of doubts()) {
      setStatus(`Checking ${MAIN_NAME[key] ?? 'a number'} against the label…`);
      if (!(await step(1500))) return;
      confirm(key);
    }
    if (doubts().length && !(await step(600))) return;
    setStatus('Saving…');
    await pressed(saveButton, signal);
    if (signal.aborted) return;
    save();
    setStatus(`Done: the numbers on the label now replace ${ex.name}'s.`);
    playing = false;
  }

  function closeWarning() {
    if (warn.hidden) return;
    warn.hidden = true;
    warned = true;
  }

  /** Ends the play-through under way; a label caught half-read is shown finished, so nothing is left half-filled. */
  function abortRun({ finishReading = true } = {}) {
    if (run) { run.abort(); run = null; }
    frame.classList.remove('scanning');
    closeWarning();
    if (playing) {
      playing = false;
      if (finishReading) settle(example);
    }
  }

  async function autoplay() {
    abortRun({ finishReading: false });
    replay.hidden = true;
    const controller = new AbortController();
    run = controller;
    const { signal } = controller;
    if (!warned) {
      // The first time the feature is used, the app asks for a confirmation. Here it is pressed for you.
      warn.hidden = false;
      await wait(3000, signal);
      if (signal.aborted) return;
      await pressed(warnOk, signal);
      if (signal.aborted) return;
      closeWarning();
      await wait(350, signal);
    }
    for (let i = 0; !signal.aborted; i += 1) {
      await play(EXAMPLES[i % EXAMPLES.length], signal, { finish: true });
      if (signal.aborted) return;
      await wait(HOLD_MS, signal);
    }
  }

  /** The visitor touched the demo: it stops playing by itself. */
  function takeOver() {
    engaged = true;
    if (!run) return;
    abortRun();
    replay.hidden = false;
  }

  /* ----------------------------------------------------------- the visitor's turn */

  for (const key of MAIN) {
    const { input } = field[key];
    input.addEventListener('input', () => {
      acknowledged = false;
      say('');
      input.classList.remove('is-flagged');
      paintNote(key, '');
      sheet.querySelector(`[data-key="${key}"]`)?.classList.remove('ld-doubt');
      repaint();
    });
    input.addEventListener('pointerdown', takeOver);
  }
  form.addEventListener('focusin', takeOver);
  saveButton.addEventListener('pointerdown', takeOver);
  warnOk.addEventListener('pointerdown', takeOver);
  warnOk.addEventListener('click', closeWarning);
  form.addEventListener('submit', (event) => { event.preventDefault(); takeOver(); save(); });

  // The four buttons are in the page itself (so the card is its full size from the first paint); their wording is
  // the EXAMPLES list, which a test keeps in step with the page.
  for (const button of buttons) {
    button.addEventListener('click', () => {
      const ex = EXAMPLES.find((e) => e.button === button.textContent.trim());
      if (!ex) return;
      engaged = true;
      abortRun({ finishReading: false });
      if (reduceMotion()) { settle(ex); return; }
      replay.hidden = false;
      const controller = new AbortController();
      run = controller;
      play(ex, controller.signal, { fast: true }).then(() => { if (run === controller) run = null; });
    });
  }
  replay.addEventListener('click', () => { engaged = true; autoplay(); });

  /* -------------------------------------------------------------- room for the tallest */

  /** Keeps room for the tallest of the sample labels, so the card (and the page around it) never changes height as they change. */
  function reserve(el, nodesFor, box = el) {
    const before = [...el.childNodes];
    box.style.removeProperty('min-height');
    let tallest = 0;
    for (const ex of EXAMPLES) {
      el.replaceChildren(...nodesFor(ex));
      tallest = Math.max(tallest, box.offsetHeight);
    }
    el.replaceChildren(...before);
    box.style.setProperty('min-height', `${tallest}px`);
  }
  const reserveAll = () => {
    reserve(sheet, sheetNodes);
    reserve(hint, (ex) => [hintText(ex)]);
    reserve(microsEl, (ex) => microNodes(readExample(ex).micros));
    // The notes box: the was-and-now numbers (the checks that a visitor's edit brings are allowed to grow it).
    const checkNotes = [...checks.childNodes];
    checks.replaceChildren();
    reserve(compare, (ex) => { const r = readExample(ex); return compareNodes(ex, r); }, notes);
    checks.replaceChildren(...checkNotes);
  };
  settle(example);
  reserveAll();
  let reservedFor = root.clientWidth;
  new ResizeObserver(() => {
    if (Math.abs(root.clientWidth - reservedFor) < 2) return;
    reservedFor = root.clientWidth;
    reserveAll();
  }).observe(root);

  if (reduceMotion()) {
    replay.hidden = true;
  } else {
    seen.then(() => { if (!engaged && !run) autoplay(); });
  }
}
