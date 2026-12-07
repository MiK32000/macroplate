import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import { appleDevice, dictationTips } from '../public/js/dictation.js';

const UA = {
  iphoneSafari: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  iphoneChrome: 'Mozilla/5.0 (iPhone; CPU iPhone OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) CriOS/126.0.0.0 Mobile/15E148 Safari/604.1',
  ipad: 'Mozilla/5.0 (iPad; CPU OS 17_4 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Mobile/15E148 Safari/604.1',
  ipadDesktopSite: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  macSafari: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/17.4 Safari/605.1.15',
  macChrome: 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  windows: 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Safari/537.36',
  android: 'Mozilla/5.0 (Linux; Android 14; Pixel 8) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/126.0.0.0 Mobile Safari/537.36',
};

describe('which devices get the dictation tip', () => {
  test('iPhone, iPad and Mac, in any browser', () => {
    assert.equal(appleDevice({ userAgent: UA.iphoneSafari, maxTouchPoints: 5 }), 'iphone');
    assert.equal(appleDevice({ userAgent: UA.iphoneChrome, maxTouchPoints: 5 }), 'iphone');
    assert.equal(appleDevice({ userAgent: UA.ipad, maxTouchPoints: 5 }), 'ipad');
    assert.equal(appleDevice({ userAgent: UA.macSafari, maxTouchPoints: 0 }), 'mac');
    assert.equal(appleDevice({ userAgent: UA.macChrome }), 'mac');
  });

  test('an iPad asking for the desktop site says "Macintosh" but has a touch screen', () => {
    assert.equal(appleDevice({ userAgent: UA.ipadDesktopSite, maxTouchPoints: 5 }), 'ipad');
  });

  test('Windows, Android and unknown devices do not', () => {
    assert.equal(appleDevice({ userAgent: UA.windows }), null);
    assert.equal(appleDevice({ userAgent: UA.android, maxTouchPoints: 5 }), null);
    assert.equal(appleDevice({}), null);
    assert.equal(appleDevice(), null);
  });
});

describe('the directions', () => {
  test('Mac: the dictation key, with where to turn it on', () => {
    const tips = dictationTips('mac');
    assert.match(tips.title, /Mac/);
    assert.match(tips.steps.join(' '), /F5/);
    assert.match(tips.steps.join(' '), /Fn/);
    assert.match(tips.setup, /System Settings > Keyboard > Dictation/);
  });

  test('iPhone and iPad: the keyboard microphone, with where to turn it on', () => {
    const phone = dictationTips('iphone');
    const pad = dictationTips('ipad');
    assert.match(phone.title, /iPhone/);
    assert.match(pad.title, /iPad/);
    assert.match(phone.steps.join(' '), /microphone on the keyboard/);
    assert.match(phone.setup, /Settings > General > Keyboard > Enable Dictation/);
    assert.equal(phone.steps.length, 3);
  });

  test('other devices get no tip', () => {
    assert.equal(dictationTips(null), null);
    assert.equal(dictationTips('android'), null);
  });
});
