import {
  BackupError, MIN_PASSPHRASE, applySnapshot, backupFileName, createBackup, readBackup, sanitizeSnapshot, snapshotFrom,
} from './data/backup.js';
import { local } from './data/local.js';
import { clear, h } from './dom.js';
import { plural, toast } from './format.js';
import { emit } from './state.js';
import { field } from './ui.js';

// Moving your data to another device without it ever going through the server:
//   Send    - make an encrypted file on this device
//   Receive - open such a file on the other device and merge it in (or replace what is there)
// The file travels however you like (share sheet, AirDrop, USB stick, e-mail to yourself).

const $ = (selector) => document.querySelector(selector);
const dialog = $('#transfer');
const canEncrypt = () => Boolean(globalThis.crypto?.subtle);
const sizeLabel = (bytes) => (bytes < 1024 * 1024 ? `${Math.max(1, Math.round(bytes / 1024))} KB` : `${(bytes / 1048576).toFixed(1)} MB`);
const dateLabel = (ms) => new Date(ms).toLocaleDateString([], { year: 'numeric', month: 'short', day: 'numeric' });
const entries = (n) => `${n} ${n === 1 ? 'entry' : 'entries'}`;

function passphraseField(label, autocomplete) {
  const input = h('input', {
    class: 'input', type: 'password', autocomplete, minlength: String(MIN_PASSPHRASE), 'aria-label': label,
  });
  return { input, el: field(label, input) };
}

/* ------------------------------------------------------------------- send */

function sendPanel() {
  const pass = passphraseField('Choose a passphrase', 'new-password');
  const again = passphraseField('Type it again', 'new-password');
  const error = h('p', { class: 'form-error', role: 'alert' });
  const result = h('div', { class: 'transfer-result', hidden: true });
  const create = h('button', { type: 'button', class: 'btn btn-primary btn-block', text: 'Create backup file' });

  const markBackedUp = async () => {
    await local.store.setMeta('lastBackupAt', Date.now());
    emit('backup-made');
  };

  function showResult(file, snapshot) {
    clear(result).append(
      h('p', { class: 'transfer-ok' }, h('strong', { text: 'Ready: ' }),
        `${snapshot.foods.length} food ${snapshot.foods.length === 1 ? 'entry' : 'entries'} and ${plural(snapshot.meals.length, 'planned meal')} (${sizeLabel(file.size)}), encrypted.`),
      h('p', { class: 'hint', text: 'Now move this file to your other device, then open Settings > Your data > Receive there.' }));
    const buttons = h('div', { class: 'row-buttons' });
    if (navigator.canShare?.({ files: [file] })) {
      buttons.append(h('button', {
        type: 'button', class: 'btn btn-secondary', text: 'Share…',
        onclick: async () => {
          try {
            await navigator.share({ files: [file], title: 'MacroPlate backup' });
            await markBackedUp();
          } catch (err) {
            if (err?.name !== 'AbortError') toast('Sharing did not work here. Use Download instead.', true);
          }
        },
      }));
    }
    buttons.append(h('button', {
      type: 'button', class: 'btn btn-secondary', text: 'Download file',
      onclick: async () => {
        const url = URL.createObjectURL(file);
        const link = h('a', { href: url, download: file.name });
        document.body.append(link);
        link.click();
        link.remove();
        setTimeout(() => URL.revokeObjectURL(url), 60_000);
        await markBackedUp();
      },
    }));
    result.append(buttons);
    result.hidden = false;
  }

  create.addEventListener('click', async () => {
    error.textContent = '';
    result.hidden = true;
    if (pass.input.value !== again.input.value) { error.textContent = 'The two passphrases do not match.'; return; }
    create.disabled = true;
    create.textContent = 'Encrypting…';
    try {
      const snapshot = await snapshotFrom(local.store);
      const text = await createBackup(snapshot, pass.input.value);
      showResult(new File([text], backupFileName(), { type: 'application/json' }), snapshot);
    } catch (err) {
      error.textContent = err instanceof BackupError ? err.message : 'Could not create the backup file.';
    } finally {
      create.disabled = false;
      create.textContent = 'Create backup file';
    }
  });

  return h('div', { class: 'transfer-panel' },
    h('p', { class: 'hint', text: 'Makes one encrypted file with your meals, plans and settings. Nothing is uploaded: it only leaves this device when you move the file yourself.' }),
    !canEncrypt() && h('p', { class: 'form-error', text: 'Encryption needs a secure page (https:// or localhost), so backups cannot be made here.' }),
    pass.el, again.el,
    h('p', { class: 'field-hint', text: `At least ${MIN_PASSPHRASE} characters. You will need it on the other device, and it cannot be recovered if you forget it.` }),
    error, create, result);
}

/* ---------------------------------------------------------------- receive */

function receivePanel() {
  const file = h('input', { class: 'input', type: 'file', accept: '.json,application/json', 'aria-label': 'Backup file' });
  const pass = passphraseField('Passphrase', 'current-password');
  const error = h('p', { class: 'form-error', role: 'alert' });
  const open = h('button', { type: 'button', class: 'btn btn-primary btn-block', text: 'Open file' });
  const preview = h('div', { class: 'transfer-result', hidden: true });

  function showPreview(clean) {
    let replace = false;
    const times = clean.foods.map((f) => f.eatenAt);
    const when = times.length ? ` from ${dateLabel(Math.min(...times))} to ${dateLabel(Math.max(...times))}` : '';
    const mergeBtn = h('button', { type: 'button', class: 'seg', text: 'Add to what is here', 'aria-pressed': 'true' });
    const replaceBtn = h('button', { type: 'button', class: 'seg', text: 'Replace what is here', 'aria-pressed': 'false' });
    const confirmRow = h('label', { class: 'toggle-row', hidden: true },
      h('span', { class: 'toggle-text' }, h('span', { class: 'toggle-label', text: 'Replace everything on this device' }),
        h('span', { class: 'field-hint', text: 'Meals and plans that are only on this device will be deleted.' })),
      h('input', { type: 'checkbox', class: 'switch', 'aria-label': 'Confirm replacing everything on this device' }));
    const confirmBox = confirmRow.querySelector('input');
    const go = h('button', { type: 'button', class: 'btn btn-primary btn-block', text: 'Import' });
    const importError = h('p', { class: 'form-error', role: 'alert' });

    const choose = (isReplace) => {
      replace = isReplace;
      mergeBtn.setAttribute('aria-pressed', String(!isReplace));
      replaceBtn.setAttribute('aria-pressed', String(isReplace));
      confirmRow.hidden = !isReplace;
      confirmBox.checked = false;
    };
    mergeBtn.addEventListener('click', () => choose(false));
    replaceBtn.addEventListener('click', () => choose(true));

    go.addEventListener('click', async () => {
      importError.textContent = '';
      if (replace && !confirmBox.checked) { importError.textContent = 'Tick the box to confirm replacing everything.'; return; }
      go.disabled = true;
      try {
        const counts = await applySnapshot(local.store, clean, { replace });
        dialog.close();
        toast(replace
          ? `Replaced with ${counts.foodsAdded} food entries and ${plural(counts.mealsAdded, 'planned meal')}.`
          : `Added ${counts.foodsAdded} new food entries and ${plural(counts.mealsAdded, 'new planned meal')}.`);
        emit('data-imported');
      } catch {
        importError.textContent = 'Could not save the imported data on this device.';
      } finally {
        go.disabled = false;
      }
    });

    // (Node.append would print a missing optional line as the text "null", so build the list first.)
    clear(preview).append(...[
      h('p', { class: 'transfer-ok' }, h('strong', { text: 'Backup opened: ' }),
        `${clean.foods.length} food entries and ${plural(clean.meals.length, 'planned meal')}${when}.`
        + `${clean.settings ? ' Includes your settings.' : ''}${clean.exportedAt ? ` Made ${dateLabel(clean.exportedAt)}.` : ''}`),
      clean.skipped ? h('p', { class: 'hint', text: `${entries(clean.skipped)} in the file could not be read and will be skipped.` }) : null,
      h('div', { class: 'segmented', role: 'group', 'aria-label': 'How to import' }, mergeBtn, replaceBtn),
      h('p', { class: 'field-hint', text: 'Adding is safe: anything already here stays, and importing the same file twice adds nothing twice.' }),
      confirmRow, importError, go,
    ].filter(Boolean));
    preview.hidden = false;
  }

  open.addEventListener('click', async () => {
    error.textContent = '';
    preview.hidden = true;
    const chosen = file.files?.[0];
    if (!chosen) { error.textContent = 'Choose the backup file first.'; return; }
    if (chosen.size > 60_000_000) { error.textContent = 'That file is too large to be a MacroPlate backup.'; return; }
    open.disabled = true;
    open.textContent = 'Opening…';
    try {
      showPreview(sanitizeSnapshot(await readBackup(await chosen.text(), pass.input.value)));
    } catch (err) {
      error.textContent = err instanceof BackupError ? err.message : 'Could not read that file.';
    } finally {
      open.disabled = false;
      open.textContent = 'Open file';
    }
  });

  return h('div', { class: 'transfer-panel' },
    h('p', { class: 'hint', text: 'Choose the backup file you made on your other device and enter the passphrase you picked there.' }),
    !canEncrypt() && h('p', { class: 'form-error', text: 'Opening backups needs a secure page (https:// or localhost).' }),
    field('Backup file', file), pass.el, error, open, preview);
}

/* ----------------------------------------------------------------- dialog */

function render(mode) {
  const send = h('button', { type: 'button', class: 'seg', text: 'Send', 'aria-pressed': String(mode === 'send') });
  const receive = h('button', { type: 'button', class: 'seg', text: 'Receive', 'aria-pressed': String(mode === 'receive') });
  send.addEventListener('click', () => render('send'));
  receive.addEventListener('click', () => render('receive'));
  clear($('#transfer-body')).append(
    h('div', { class: 'segmented', role: 'group', 'aria-label': 'Send or receive' }, send, receive),
    mode === 'send' ? sendPanel() : receivePanel());
}

export function openTransfer(mode = 'send') {
  render(mode);
  dialog.showModal();
}

export function initTransfer() {
  $('#transfer-close').addEventListener('click', () => dialog.close());
  dialog.addEventListener('click', (event) => { if (event.target === dialog) dialog.close(); });
  dialog.addEventListener('close', () => clear($('#transfer-body'))); // never leave a passphrase in the page
}
