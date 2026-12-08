import { isComplete, mergeReadings, parseLabelText } from './label-parse.js';

// Reads a photo of a nutrition label, on this device. The text reader (tesseract.js) is served by this
// site (/vendor/tesseract) and runs in a worker in the browser, so the photo is never uploaded anywhere.
// It is loaded only when someone scans a label: the first time it also fetches its English data (about
// 3 MB) and its WebAssembly core (about 4 MB), which the browser then keeps.

const BASE = '/vendor/tesseract';
const MAX_BYTES = 30 * 1024 * 1024;
// Pixels along the longer side the picture is scaled to, for each reading (print that is too large or too small reads worse).
const PASSES = [2200, 1600, 2600];

let reader = null; // the worker, once started
let starting = null;
let report = () => {};

/** Plain words for what the reader is doing, from its own progress messages. */
function describe({ status, progress }) {
  const pct = Number.isFinite(progress) ? ` ${Math.round(progress * 100)}%` : '';
  if (/core/.test(status)) return `Loading the label reader…${pct}`;
  if (/language|traineddata/.test(status)) return `Loading the reader’s English data…${pct}`;
  if (/recogniz/.test(status)) return `Reading the label…${pct}`;
  return 'Getting ready…';
}

async function start() {
  const { default: Tesseract } = await import(`${BASE}/dist/tesseract.esm.min.js`);
  const worker = await Tesseract.createWorker('eng', 1, {
    workerPath: `${BASE}/dist/worker.min.js`,
    corePath: `${BASE}/core`,
    langPath: `${BASE}/lang`,
    workerBlobURL: false, // a worker made from a blob: would be refused by the page's security policy
    gzip: true,
    logger: (message) => report(describe(message)),
  });
  // A label is a few columns of short lines: keep the spaces between a name and its number.
  await worker.setParameters({ preserve_interword_spaces: '1', tessedit_pageseg_mode: '4' });
  return worker;
}

/** Turns the photo into a grayscale picture of a sensible size with its contrast stretched, so print stands out. */
export async function prepareImage(file, longSide = PASSES[0]) {
  if (!(file instanceof Blob) || !file.type.startsWith('image/')) throw new Error('That file is not a picture.');
  if (file.size > MAX_BYTES) throw new Error('That picture is too large. Try a smaller one.');
  let bitmap;
  try {
    bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  } catch {
    throw new Error('This browser could not open that picture. Try a JPEG or PNG.');
  }
  const long = Math.max(bitmap.width, bitmap.height);
  const scale = longSide / long;
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  const ctx = canvas.getContext('2d', { willReadFrequently: true });
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, canvas.width, canvas.height);
  ctx.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();

  const image = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const px = image.data;
  const histogram = new Uint32Array(256);
  for (let i = 0; i < px.length; i += 4) {
    const y = Math.round(0.299 * px[i] + 0.587 * px[i + 1] + 0.114 * px[i + 2]);
    px[i] = y;
    histogram[y] += 1;
  }
  // Stretch between the 1st and 99th percentile of brightness.
  const total = canvas.width * canvas.height;
  let low = 0;
  let high = 255;
  for (let sum = 0; low < 255 && (sum += histogram[low]) < total * 0.01;) low += 1;
  for (let sum = 0; high > 0 && (sum += histogram[high]) < total * 0.01;) high -= 1;
  const span = Math.max(40, high - low);
  for (let i = 0; i < px.length; i += 4) {
    const v = Math.max(0, Math.min(255, Math.round(((px[i] - low) * 255) / span)));
    px[i] = v;
    px[i + 1] = v;
    px[i + 2] = v;
    px[i + 3] = 255;
  }
  ctx.putImageData(image, 0, 0);
  return canvas;
}

/** A small color copy of the photo, to show next to the numbers so they can be checked against it. */
export async function previewImage(file, width = 720) {
  const bitmap = await createImageBitmap(file, { imageOrientation: 'from-image' });
  const scale = Math.min(1, width / bitmap.width);
  const canvas = document.createElement('canvas');
  canvas.width = Math.max(1, Math.round(bitmap.width * scale));
  canvas.height = Math.max(1, Math.round(bitmap.height * scale));
  canvas.getContext('2d').drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  bitmap.close?.();
  return canvas;
}

/**
 * Reads a photo of a label. A text reader is touchy about how big the print is, so the photo is read at up to three
 * sizes and the readings are combined (stopping early when the first one already gave everything, clearly).
 * `onStatus(text)` gets short progress messages. Resolves with `{ values, text }`: `values` is what
 * `parseLabelText` returns (per serving, as the label shows it), `text` is everything the reader saw.
 */
export async function readLabelPhoto(file, onStatus = () => {}) {
  report = onStatus;
  onStatus('Opening the picture…');
  let canvas = await prepareImage(file, PASSES[0]);
  starting ??= start().then((worker) => { reader = worker; return worker; }, (err) => { starting = null; throw err; });
  let worker;
  try {
    worker = await starting;
  } catch (err) {
    console.error('The label reader would not start', err);
    throw new Error('The label reader could not start on this device. You can type the numbers instead.');
  }
  const readings = [];
  const texts = [];
  let values = null;
  for (let pass = 0; pass < PASSES.length; pass += 1) {
    if (pass > 0) {
      onStatus(`Looking again to be sure… (${pass + 1} of ${PASSES.length})`);
      canvas = await prepareImage(file, PASSES[pass]);
    } else {
      onStatus('Reading the label…');
    }
    const { data } = await worker.recognize(canvas);
    texts.push(data.text ?? '');
    readings.push(parseLabelText(data.text ?? ''));
    values = mergeReadings(readings);
    if (isComplete(values)) break;
  }
  return { values, text: texts.join('\n\n--\n\n') };
}
/** Frees the reader's memory (it is started again, from the browser's saved copy, next time). */
export async function closeReader() {
  const worker = reader;
  reader = null;
  starting = null;
  report = () => {};
  try { await worker?.terminate(); } catch { /* already gone */ }
}
