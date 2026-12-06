import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  assembleTranscript, createRecognizer, describeSpeechError, idleStatus, isAppleSpeech, speechSupported,
} from '../public/js/speech.js';

const SAFARI_MAC = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15';
const SAFARI_IPHONE = 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1';
const CHROME = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36';
const EDGE = `${CHROME} Edg/126.0.0.0`;
const CHROME_ANDROID = 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36';
const FIREFOX = 'Mozilla/5.0 (Windows NT 10.0; Win64; x64; rv:127.0) Gecko/20100101 Firefox/127.0';

/** A stand-in for the browser's recognizer that the test drives by hand. */
function fakeRecognition() {
  const made = [];
  class Fake {
    constructor() { made.push(this); this.started = false; }
    start() { this.started = true; this.onstart?.(); }
    stop() { this.stopped = true; }
    abort() { this.aborted = true; }
  }
  return { Fake, made };
}
const result = (transcript, isFinal = true) => Object.assign([{ transcript }], { isFinal });

function harness(userAgent, extra = {}) {
  const { Fake, made } = fakeRecognition();
  const log = { text: [], states: [], errors: [] };
  const env = { Recognition: Fake, userAgent, language: 'en-US', secure: true, ...extra };
  const recognizer = createRecognizer({
    onText: (t) => log.text.push(t), onState: (s) => log.states.push(s), onError: (e) => log.errors.push(e),
  }, () => env);
  return { recognizer, made, log, env };
}

describe('which browsers use Apple\'s speech engine', () => {
  test('Safari on Mac, iPhone and iPad does; Chrome, Edge, Android and Firefox do not', () => {
    assert.equal(isAppleSpeech({ userAgent: SAFARI_MAC }), true);
    assert.equal(isAppleSpeech({ userAgent: SAFARI_IPHONE }), true);
    assert.equal(isAppleSpeech({ userAgent: CHROME }), false);
    assert.equal(isAppleSpeech({ userAgent: EDGE }), false);
    assert.equal(isAppleSpeech({ userAgent: CHROME_ANDROID }), false);
    assert.equal(isAppleSpeech({ userAgent: FIREFOX }), false);
    assert.equal(isAppleSpeech({}), false);
  });

  test('support means the browser offers a recognizer', () => {
    assert.equal(speechSupported({ Recognition: class {} }), true);
    assert.equal(speechSupported({ Recognition: null }), false);
    assert.equal(speechSupported({}), false);
  });
});

describe('putting the transcript together', () => {
  test('words come after what was already in the box, in order', () => {
    assert.equal(assembleTranscript('two eggs', [result('and toast'), result(' for breakfast', false)]), 'two eggs and toast for breakfast');
    assert.equal(assembleTranscript('', [result('hello')]), 'hello');
    assert.equal(assembleTranscript('  typed  ', []), 'typed');
    assert.equal(assembleTranscript(undefined, undefined), '');
  });

  test('a recognizer that sends the whole sentence again each time does not double the text', () => {
    // Safari sends one result whose text grows; rebuilding from the list each time gives the sentence once.
    const steps = ['I had', 'I had two eggs', 'I had two eggs and toast'];
    const shown = steps.map((t) => assembleTranscript('', [result(t, false)]));
    assert.deepEqual(shown, steps);
  });
});

describe('listening', () => {
  test('Safari is asked for one phrase at a time; Chrome listens continuously', () => {
    const safari = harness(SAFARI_MAC);
    safari.recognizer.start('');
    assert.equal(safari.made[0].continuous, false);
    assert.equal(safari.made[0].interimResults, true);
    const chrome = harness(CHROME);
    chrome.recognizer.start('');
    assert.equal(chrome.made[0].continuous, true);
  });

  test('speech arrives as text added to what was typed, and the state follows', () => {
    const { recognizer, made, log } = harness(SAFARI_IPHONE);
    recognizer.start('plan');
    assert.equal(recognizer.listening, true);
    assert.deepEqual(log.states, ['listening']);
    made[0].onresult({ results: [result('lunch tomorrow', false)] });
    made[0].onresult({ results: [result('lunch tomorrow at noon', true)] });
    assert.deepEqual(log.text, ['plan lunch tomorrow', 'plan lunch tomorrow at noon']);
    made[0].onend();
    assert.equal(recognizer.listening, false);
    assert.deepEqual(log.states, ['listening', 'idle']);
    assert.deepEqual(log.errors, []);
  });

  test('ending with nothing heard says so, but stopping it yourself does not', () => {
    const quiet = harness(SAFARI_MAC);
    quiet.recognizer.start('');
    quiet.made[0].onend();
    assert.deepEqual(quiet.log.errors, ['no-speech']);

    const stopped = harness(SAFARI_MAC);
    stopped.recognizer.start('');
    stopped.recognizer.stop();
    stopped.made[0].onend();
    assert.deepEqual(stopped.log.errors, []);
  });

  test('an error is reported once (no extra "nothing heard" after it)', () => {
    const { recognizer, made, log } = harness(SAFARI_MAC);
    recognizer.start('');
    made[0].onerror({ error: 'service-not-allowed' });
    made[0].onend();
    assert.deepEqual(log.errors, ['service-not-allowed']);
  });

  test('starting again replaces the old recognizer, and the old one can no longer change the screen', () => {
    const { recognizer, made, log } = harness(SAFARI_MAC);
    recognizer.start('');
    recognizer.start('typed');
    assert.equal(made.length, 2);
    assert.equal(made[0].aborted, true);
    made[0].onresult({ results: [result('stale')] });
    made[0].onend();
    assert.deepEqual(log.text, []);
    made[1].onresult({ results: [result('fresh')] });
    assert.deepEqual(log.text, ['typed fresh']);
  });

  test('no recognizer, or an insecure page, is explained instead of failing silently', () => {
    const none = harness(FIREFOX, { Recognition: null });
    none.recognizer.start('');
    assert.deepEqual(none.log.errors, ['unsupported']);
    const insecure = harness(SAFARI_IPHONE, { secure: false });
    insecure.recognizer.start('');
    assert.deepEqual(insecure.log.errors, ['insecure']);
    assert.equal(insecure.made.length, 0);
  });

  test('a start that throws is reported (blocked microphone)', () => {
    const { recognizer, log } = harness(SAFARI_MAC, {
      Recognition: class { start() { const e = new Error('no'); e.name = 'NotAllowedError'; throw e; } },
    });
    recognizer.start('');
    assert.deepEqual(log.errors, ['not-allowed']);
  });
});

describe('messages', () => {
  const safari = { userAgent: SAFARI_MAC };
  const chrome = { userAgent: CHROME };

  test('Safari problems point at Dictation, Siri and the site\'s microphone setting', () => {
    assert.match(describeSpeechError('service-not-allowed', safari), /Dictation/);
    assert.match(describeSpeechError('not-allowed', safari), /Microphone/);
    assert.match(describeSpeechError('not-allowed', safari), /Speech Recognition/);
    assert.match(describeSpeechError('unsupported', safari), /Safari 14\.1/);
    assert.match(describeSpeechError('service-not-allowed', safari), /keyboard/);
  });

  test('other browsers keep the general messages', () => {
    assert.match(describeSpeechError('not-allowed', chrome), /site settings/);
    assert.match(describeSpeechError('no-speech', safari), /did not hear/);
    assert.match(describeSpeechError('insecure', safari), /https/);
  });

  test('an unknown code is shown so it can be reported, and "aborted" is silent', () => {
    assert.match(describeSpeechError('language-not-supported', safari), /\(language-not-supported\)/);
    assert.equal(describeSpeechError('aborted', safari), '');
  });

  test('the idle line tells Safari people they can tap again for more', () => {
    assert.match(idleStatus({ Recognition: class {}, userAgent: SAFARI_MAC }), /again to add more/);
    assert.doesNotMatch(idleStatus({ Recognition: class {}, userAgent: CHROME }), /again to add more/);
    assert.match(idleStatus({ Recognition: null, userAgent: FIREFOX }), /not available/);
  });
});
