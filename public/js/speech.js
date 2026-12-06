// Voice input through the browser's built-in speech recognition (Chrome, Edge, Safari).
// The browser turns speech into text with its own speech service; the app only ever receives
// the text. No audio is recorded or stored by MacroPlate. Firefox has no speech recognition,
// so the voice screen also works by typing (phone keyboards have a dictation key too).
//
// Safari (Mac, iPhone, iPad) uses Apple's speech engine, which behaves differently from Chrome's:
//   - it listens for one phrase at a time (continuous listening is unreliable there, so we ask for
//     one phrase and the mic is tapped again to add more),
//   - its results can repeat everything said so far, so the text is rebuilt from all of them
//     instead of being added up piece by piece,
//   - it only works if Dictation / Siri is on and the site may use the microphone, and it needs a
//     secure (https) page. Each of those has its own message below, so a failure explains itself.

/** What the browser offers right now (looked up when used, not at page load). */
function browserEnv() {
  if (typeof window === 'undefined') return {};
  return {
    Recognition: window.SpeechRecognition || window.webkitSpeechRecognition || null,
    userAgent: navigator.userAgent,
    language: navigator.language,
    secure: window.isSecureContext,
  };
}

/** True for Safari on Mac, iPhone and iPad (Apple's speech engine). Chrome, Edge and Opera also say "AppleWebKit", so they are excluded. */
export function isAppleSpeech(env = browserEnv()) {
  const ua = env.userAgent ?? '';
  return /AppleWebKit/i.test(ua) && !/Chrome|Chromium|CriOS|FxiOS|Edg|OPR|Android/i.test(ua);
}

export const speechSupported = (env = browserEnv()) => Boolean(env.Recognition);

const TYPE_INSTEAD = 'You can type below, or use the microphone key on your keyboard.';

const MESSAGES = {
  'not-allowed': 'The microphone is blocked. Allow it in your browser\'s site settings, or type instead.',
  'service-not-allowed': 'Speech recognition is turned off for this browser. Type instead.',
  'no-speech': 'I did not hear anything. Tap the mic and try again.',
  'audio-capture': 'No microphone was found. Type instead.',
  network: 'The browser\'s speech service could not be reached. Type instead.',
  unsupported: 'This browser cannot do voice input. Type below, or use the microphone key on your keyboard.',
  insecure: 'Voice input only works on a secure (https) page. Type below, or use the microphone key on your keyboard.',
};

const SAFARI_MESSAGES = {
  'not-allowed': `Safari did not allow the microphone or speech recognition. Allow this site to use the microphone (Safari Settings > Websites > Microphone), `
    + `and on iPhone or iPad allow Speech Recognition for Safari (Settings > Privacy & Security). ${TYPE_INSTEAD}`,
  'service-not-allowed': `Safari needs Dictation (and Siri) turned on to turn speech into text: Mac System Settings > Keyboard > Dictation, `
    + `iPhone or iPad Settings > General > Keyboard > Enable Dictation. ${TYPE_INSTEAD}`,
  'audio-capture': `Safari could not use the microphone. Check that another app is not using it. ${TYPE_INSTEAD}`,
  unsupported: `This version of Safari has no speech recognition (it needs Safari 14.1 or iOS 14.5, and it does not work in an app saved to the home screen). ${TYPE_INSTEAD}`,
};

/** A friendly sentence for a recognition error code, or '' when nothing should be shown. */
export function describeSpeechError(code, env = browserEnv()) {
  if (code === 'aborted') return '';
  const apple = isAppleSpeech(env) ? SAFARI_MESSAGES[code] : null;
  return apple ?? MESSAGES[code] ?? `Voice input stopped unexpectedly${code ? ` (${code})` : ''}. You can type instead.`;
}

/** What to say while the mic is idle. */
export function idleStatus(env = browserEnv()) {
  if (!speechSupported(env)) return 'Voice input is not available here. Type below, or use your keyboard\'s microphone key.';
  return isAppleSpeech(env)
    ? 'Tap the microphone and say a sentence, or type below. Tap it again to add more.'
    : 'Tap the microphone and speak, or type below.';
}

/**
 * The whole text so far: what was in the box, then everything the recognizer has heard, in order.
 * Rebuilt from every result each time so a recognizer that repeats earlier results (Safari) cannot double the text.
 * `results` is a SpeechRecognitionResultList (or anything array-like of arrays of { transcript }).
 */
export function assembleTranscript(base, results) {
  const parts = [String(base ?? '').trim()];
  for (let i = 0; i < (results?.length ?? 0); i += 1) parts.push(String(results[i]?.[0]?.transcript ?? '').trim());
  return parts.filter(Boolean).join(' ');
}

/**
 * @param {{ onText(full: string): void, onState(state: 'listening'|'idle'): void, onError(code: string): void }} handlers
 * @param {() => object} [getEnv] where the browser's speech object comes from (replaced in tests)
 */
export function createRecognizer({ onText, onState, onError }, getEnv = browserEnv) {
  let recognition = null;
  let listening = false;
  let stopRequested = false; // the person stopped it, so ending without words is not a problem

  return {
    get listening() { return listening; },

    /** Starts listening; `existing` is text already in the box, which new speech is added to. */
    start(existing = '') {
      const env = getEnv();
      if (!env.Recognition) { onError('unsupported'); return; }
      if (env.secure === false) { onError('insecure'); return; }
      try { recognition?.abort(); } catch { /* nothing running */ }

      const base = String(existing).trim();
      let heard = false;
      let failed = false;
      const mine = new env.Recognition();
      recognition = mine;
      mine.lang = env.language || 'en-US';
      mine.continuous = !isAppleSpeech(env);
      mine.interimResults = true;
      mine.maxAlternatives = 1;
      // An old recognizer that is still winding down must not touch the screen once a new one has started.
      const current = () => recognition === mine;
      mine.onstart = () => { if (!current()) return; listening = true; onState('listening'); };
      mine.onresult = (event) => {
        if (!current()) return;
        heard = true;
        onText(assembleTranscript(base, event.results));
      };
      mine.onerror = (event) => { if (!current()) return; failed = true; onError(event.error); };
      mine.onend = () => {
        if (!current()) return;
        listening = false;
        onState('idle');
        // Some browsers end quietly when they were not allowed to listen: say so instead of doing nothing.
        if (!heard && !failed && !stopRequested) onError('no-speech');
      };
      stopRequested = false;
      try {
        mine.start();
      } catch (err) {
        failed = true;
        onError(err?.name === 'NotAllowedError' ? 'not-allowed' : err?.name === 'InvalidStateError' ? 'aborted' : 'unknown');
      }
    },

    stop() { stopRequested = true; try { recognition?.stop(); } catch { /* already stopped */ } },

    abort() {
      stopRequested = true;
      try { recognition?.abort(); } catch { /* already stopped */ }
      listening = false;
    },
  };
}
