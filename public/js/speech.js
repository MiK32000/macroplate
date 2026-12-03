// Voice input through the browser's built-in speech recognition (Chrome, Edge, Safari).
// The browser turns speech into text with its own speech service; the app only ever receives
// the text. No audio is recorded or stored by MacroPlate. Firefox has no speech recognition,
// so the voice screen also works by typing (phone keyboards have a dictation key too).

// Looked up when used (not at page load), so it always reflects what the browser offers right now.
const getRecognition = () => (typeof window !== 'undefined' ? window.SpeechRecognition || window.webkitSpeechRecognition : null);

export const speechSupported = () => Boolean(getRecognition());

const MESSAGES = {
  'not-allowed': 'The microphone is blocked. Allow it in your browser\'s site settings, or type instead.',
  'service-not-allowed': 'Speech recognition is turned off for this browser. Type instead.',
  'no-speech': 'I did not hear anything. Tap the mic and try again.',
  'audio-capture': 'No microphone was found. Type instead.',
  network: 'The browser\'s speech service could not be reached. Type instead.',
  unsupported: 'This browser cannot do voice input. Type below, or use the microphone key on your keyboard.',
};

/** A friendly sentence for a recognition error code, or '' when nothing should be shown. */
export function describeSpeechError(code) {
  if (code === 'aborted') return '';
  return MESSAGES[code] ?? 'Voice input stopped unexpectedly. You can type instead.';
}

/**
 * @param {{ onText(full: string): void, onState(state: 'listening'|'idle'): void, onError(code: string): void }} handlers
 */
export function createRecognizer({ onText, onState, onError }) {
  let recognition = null;
  let finalText = '';
  let listening = false;

  return {
    get listening() { return listening; },

    /** Starts listening; `existing` is text already in the box, which new speech is added to. */
    start(existing = '') {
      const Recognition = getRecognition();
      if (!Recognition) { onError('unsupported'); return; }
      finalText = existing.trim() ? `${existing.trim()} ` : '';
      recognition = new Recognition();
      recognition.lang = navigator.language || 'en-US';
      recognition.continuous = true;
      recognition.interimResults = true;
      recognition.maxAlternatives = 1;
      recognition.onstart = () => { listening = true; onState('listening'); };
      recognition.onresult = (event) => {
        let interim = '';
        for (let i = event.resultIndex; i < event.results.length; i += 1) {
          const result = event.results[i];
          if (result.isFinal) finalText += `${result[0].transcript.trim()} `;
          else interim += result[0].transcript;
        }
        onText((finalText + interim).trim());
      };
      recognition.onerror = (event) => onError(event.error);
      recognition.onend = () => { listening = false; onState('idle'); };
      try {
        recognition.start();
      } catch (err) {
        onError(err?.name === 'NotAllowedError' ? 'not-allowed' : 'unknown');
      }
    },

    stop() { try { recognition?.stop(); } catch { /* already stopped */ } },

    abort() {
      try { recognition?.abort(); } catch { /* already stopped */ }
      listening = false;
    },
  };
}
