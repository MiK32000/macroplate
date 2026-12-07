// Types text into an <input> one character at a time, like someone dictating or typing.
// Setting `.value` from a script does not fire "input", so the page can tell its own typing
// from a visitor's.

/** Resolves after `ms`, or as soon as `signal` aborts (it never rejects). */
export function wait(ms, signal) {
  return new Promise((resolve) => {
    if (signal?.aborted) return resolve();
    const done = () => { clearTimeout(timer); signal?.removeEventListener('abort', done); resolve(); };
    const timer = setTimeout(done, ms);
    signal?.addEventListener('abort', done, { once: true });
  });
}

/**
 * Types `text` at roughly `cps` characters a second; with `instant`, writes it all at once.
 * `onChar(typedSoFar)` is called after every character.
 */
export async function typeInto(input, text, { cps = 24, instant = false, signal, onChar } = {}) {
  if (instant) { input.value = text; onChar?.(text); return; }
  const delay = 1000 / cps;
  for (let i = input.value.length + 1; i <= text.length; i += 1) {
    if (signal?.aborted) return;
    input.value = text.slice(0, i);
    onChar?.(input.value);
    // A little uneven, so it feels like a person: a longer beat after a comma or a space.
    await wait(delay * (/[ ,]/.test(text[i - 1]) ? 1.8 : 1), signal);
  }
}

/** Deletes what is in `input` quickly. */
export async function eraseFrom(input, { cps = 90, instant = false, signal } = {}) {
  if (instant) { input.value = ''; return; }
  const step = Math.max(1, Math.ceil(input.value.length / 14));
  while (input.value.length && !signal?.aborted) {
    input.value = input.value.slice(0, Math.max(0, input.value.length - step));
    await wait((1000 / cps) * step, signal);
  }
}
