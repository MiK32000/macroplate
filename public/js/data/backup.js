import { MAX_CUSTOM_FOODS, cleanCustomFoods } from './custom-foods.js';
import { cleanLabels } from './labels.js';
import { normalizeFoodRecord, normalizeMealRecord, text } from './records.js';
import { isObject, parseSettings } from './settings.js';

// Moving a person's data from one device to another WITHOUT it passing through the server:
// the sending device writes an encrypted backup file; the receiving device opens it.
// The file travels however the person likes (AirDrop, the share sheet, a USB stick, e-mail to
// themselves); it is encrypted with a passphrase only they know, so it is unreadable on the way.
//
// Encryption: AES-256-GCM (authenticated, so a wrong passphrase or any tampering is detected),
// with the key derived from the passphrase by PBKDF2-SHA256 (600,000 rounds, random salt).

export const BACKUP_FORMAT = 'macroplate-backup';
export const BACKUP_VERSION = 1;
export const MIN_PASSPHRASE = 8;

const ITERATIONS = 600_000;
const MIN_ITERATIONS = 100_000;
const MAX_ITERATIONS = 2_000_000;
const MAX_FILE_CHARS = 60_000_000;
const MAX_FOODS = 200_000;
const MAX_MEALS = 50_000;

export class BackupError extends Error {}

const encoder = new TextEncoder();
const decoder = new TextDecoder();

function toBase64(bytes) {
  let binary = '';
  for (let i = 0; i < bytes.length; i += 0x8000) binary += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(binary);
}

function fromBase64(value, label) {
  try {
    return Uint8Array.from(atob(value), (c) => c.charCodeAt(0));
  } catch {
    throw new BackupError(`The backup file is damaged (${label}).`);
  }
}

async function deriveKey(passphrase, salt, iterations, cryptoImpl) {
  const material = await cryptoImpl.subtle.importKey('raw', encoder.encode(passphrase.normalize('NFKC')), 'PBKDF2', false, ['deriveKey']);
  return cryptoImpl.subtle.deriveKey(
    { name: 'PBKDF2', hash: 'SHA-256', salt, iterations },
    material,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt'],
  );
}

/** The unencrypted header is bound to the ciphertext, so it cannot be altered without detection. */
const associatedData = (iterations) => encoder.encode(`${BACKUP_FORMAT}|${BACKUP_VERSION}|PBKDF2-SHA256|${iterations}`);

export const backupFileName = (date = new Date()) => {
  const pad = (n) => String(n).padStart(2, '0');
  return `macroplate-backup-${date.getFullYear()}-${pad(date.getMonth() + 1)}-${pad(date.getDate())}.json`;
};

/** Everything this device holds for the account, as plain data. */
export async function snapshotFrom(store) {
  const [foods, meals, settings, profile, labels, customFoods] = await Promise.all([
    store.allFoods(), store.allMeals(), store.getMeta('settings'), store.getMeta('profile'), store.getMeta('labels'), store.getMeta('customFoods'),
  ]);
  return {
    exportedAt: Date.now(), foods, meals, settings: settings ?? null, profile: profile ?? null, labels: cleanLabels(labels), customFoods: cleanCustomFoods(customFoods),
  };
}

/** Encrypts a snapshot with the passphrase and returns the text of the backup file. */
export async function createBackup(snapshot, passphrase, { crypto: cryptoImpl = globalThis.crypto } = {}) {
  if (typeof passphrase !== 'string' || passphrase.length < MIN_PASSPHRASE) {
    throw new BackupError(`Use a passphrase of at least ${MIN_PASSPHRASE} characters.`);
  }
  if (!cryptoImpl?.subtle) throw new BackupError('Encryption is not available on this page. Open the app over https:// (or localhost).');

  const salt = cryptoImpl.getRandomValues(new Uint8Array(16));
  const iv = cryptoImpl.getRandomValues(new Uint8Array(12));
  const key = await deriveKey(passphrase, salt, ITERATIONS, cryptoImpl);
  const plaintext = encoder.encode(JSON.stringify(snapshot));
  const ciphertext = await cryptoImpl.subtle.encrypt(
    { name: 'AES-GCM', iv, additionalData: associatedData(ITERATIONS) }, key, plaintext,
  );
  return JSON.stringify({
    format: BACKUP_FORMAT,
    version: BACKUP_VERSION,
    createdAt: Date.now(),
    kdf: { name: 'PBKDF2-SHA256', iterations: ITERATIONS, salt: toBase64(salt) },
    cipher: { name: 'AES-256-GCM', iv: toBase64(iv) },
    data: toBase64(new Uint8Array(ciphertext)),
  });
}

/** Opens a backup file's text with the passphrase. Returns the (still unchecked) snapshot. */
export async function readBackup(fileText, passphrase, { crypto: cryptoImpl = globalThis.crypto } = {}) {
  if (typeof fileText !== 'string' || fileText.length > MAX_FILE_CHARS) throw new BackupError('That file is too large to be a MacroPlate backup.');
  let file;
  try {
    file = JSON.parse(fileText);
  } catch {
    throw new BackupError('That is not a MacroPlate backup file.');
  }
  if (!isObject(file) || file.format !== BACKUP_FORMAT) throw new BackupError('That is not a MacroPlate backup file.');
  if (file.version !== BACKUP_VERSION) {
    throw new BackupError(file.version > BACKUP_VERSION
      ? 'This backup was made by a newer version of MacroPlate. Update the app and try again.'
      : 'This backup is from a version of MacroPlate that is no longer supported.');
  }
  const { kdf, cipher } = file;
  if (!isObject(kdf) || kdf.name !== 'PBKDF2-SHA256' || !Number.isInteger(kdf.iterations)
    || kdf.iterations < MIN_ITERATIONS || kdf.iterations > MAX_ITERATIONS
    || !isObject(cipher) || cipher.name !== 'AES-256-GCM' || typeof file.data !== 'string') {
    throw new BackupError('The backup file is damaged.');
  }
  const salt = fromBase64(kdf.salt, 'salt');
  const iv = fromBase64(cipher.iv, 'iv');
  if (salt.length !== 16 || iv.length !== 12) throw new BackupError('The backup file is damaged.');
  if (typeof passphrase !== 'string' || !passphrase) throw new BackupError('Enter the passphrase you chose when you made the backup.');
  if (!cryptoImpl?.subtle) throw new BackupError('Encryption is not available on this page. Open the app over https:// (or localhost).');

  const key = await deriveKey(passphrase, salt, kdf.iterations, cryptoImpl);
  let plaintext;
  try {
    plaintext = await cryptoImpl.subtle.decrypt(
      { name: 'AES-GCM', iv, additionalData: associatedData(kdf.iterations) }, key, fromBase64(file.data, 'data'),
    );
  } catch {
    throw new BackupError('Wrong passphrase, or the file was changed or damaged.');
  }
  try {
    return JSON.parse(decoder.decode(plaintext));
  } catch {
    throw new BackupError('The backup file is damaged.');
  }
}

/**
 * Checks everything in a snapshot from outside (a backup file is untrusted input) and returns only
 * valid, de-duplicated records. Records that fail the checks are counted in `skipped`, not imported.
 */
export function sanitizeSnapshot(raw) {
  if (!isObject(raw)) throw new BackupError('The backup is empty or damaged.');
  const rawFoods = Array.isArray(raw.foods) ? raw.foods : [];
  const rawMeals = Array.isArray(raw.meals) ? raw.meals : [];
  if (rawFoods.length > MAX_FOODS || rawMeals.length > MAX_MEALS) throw new BackupError('That backup is larger than this app accepts.');

  let skipped = 0;
  const collect = (list, normalize) => {
    const seen = new Set();
    const out = [];
    for (const item of list) {
      try {
        const record = normalize(item);
        if (!seen.has(record.id)) { seen.add(record.id); out.push(record); }
      } catch {
        skipped += 1;
      }
    }
    return out;
  };
  const foods = collect(rawFoods, normalizeFoodRecord);
  const meals = collect(rawMeals, normalizeMealRecord);

  let settings = null;
  if (isObject(raw.settings)) {
    try { settings = parseSettings(raw.settings); } catch { /* unreadable settings are simply not imported */ }
  }
  let profile = null;
  if (isObject(raw.profile) && typeof raw.profile.displayName === 'string') {
    try { profile = { displayName: text(raw.profile.displayName, 'Name', { max: 40 }) }; } catch { /* ignore */ }
  }
  // Numbers copied from nutrition labels (older backups have none).
  const labels = cleanLabels(raw.labels);
  // The foods the person added themselves and kept (older backups have none).
  const customFoods = cleanCustomFoods(raw.customFoods);
  return {
    exportedAt: Number.isFinite(raw.exportedAt) ? raw.exportedAt : null, foods, meals, settings, profile, labels, customFoods, skipped,
  };
}

/**
 * Puts a checked snapshot on this device. `replace`: everything here is swapped for the backup.
 * Otherwise records are merged in by id (so importing the same backup twice adds nothing), and
 * settings / name from the backup are used only where this device has none yet.
 */
export async function applySnapshot(store, clean, { replace = false } = {}) {
  const counts = replace ? await store.replaceAll(clean) : await store.addAll(clean);
  if (clean.settings && (replace || (await store.getMeta('settings')) === undefined)) await store.setMeta('settings', clean.settings);
  if (clean.profile?.displayName && (replace || !(await store.getMeta('profile'))?.displayName)) {
    await store.setMeta('profile', { displayName: clean.profile.displayName });
  }
  // Label numbers: swapped for the backup's, or merged in without replacing any this device already has.
  if (clean.labels && (replace || Object.keys(clean.labels).length)) {
    const have = replace ? {} : cleanLabels(await store.getMeta('labels'));
    await store.setMeta('labels', { ...clean.labels, ...have });
  }
  // The person's own foods: swapped for the backup's, or merged in (this device's own copy of a food wins, and a food
  // already here under the same name is not added twice), within the limit.
  if (clean.customFoods && (replace || Object.keys(clean.customFoods).length)) {
    const have = replace ? {} : cleanCustomFoods(await store.getMeta('customFoods'));
    const key = (food) => food.name.trim().toLowerCase();
    const names = new Set(Object.values(have).map(key));
    const merged = { ...have };
    for (const [id, food] of Object.entries(clean.customFoods)) {
      if (Object.hasOwn(merged, id) || names.has(key(food))) continue;
      if (Object.keys(merged).length >= MAX_CUSTOM_FOODS) break;
      merged[id] = food;
      names.add(key(food));
    }
    await store.setMeta('customFoods', merged);
  }
  return counts;
}
