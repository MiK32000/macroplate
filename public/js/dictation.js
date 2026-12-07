// Directions for the dictation built into iPhones, iPads and Macs. It works in every app and browser
// there, including Safari, and is steadier than the page's own microphone button, so on those
// devices the voice screen recommends it first. Plain module (no browser APIs), so it is easy to test.

/** 'iphone' | 'ipad' | 'mac' for Apple devices, otherwise null. An iPad that asks for desktop sites says "Macintosh", but has a touch screen. */
export function appleDevice({ userAgent = '', maxTouchPoints = 0 } = {}) {
  if (/iPhone|iPod/.test(userAgent)) return 'iphone';
  if (/iPad/.test(userAgent)) return 'ipad';
  if (/Macintosh|Mac OS X/.test(userAgent)) return maxTouchPoints > 1 ? 'ipad' : 'mac';
  return null;
}

const TOUCH_STEPS = [
  'Tap the text box below, so the keyboard opens.',
  'Tap the microphone on the keyboard and say what you ate or want to plan.',
  'Tap the microphone again (or Done) when you are finished, then tap Review.',
];

/**
 * The tip card for a device: { title, steps, setup }. `setup` is for when the keyboard has no microphone.
 * Returns null for anything that is not an Apple device.
 */
export function dictationTips(device) {
  if (device === 'mac') {
    return {
      title: 'On a Mac, dictation is the easiest way',
      steps: [
        'Click the text box below.',
        'Press the microphone key (F5), or press the Fn / Globe key twice, and say what you ate or want to plan.',
        'Press the same key again when you are finished, then click Review.',
      ],
      setup: 'Nothing happens? Turn Dictation on in System Settings > Keyboard > Dictation, and check the shortcut shown there.',
    };
  }
  if (device === 'iphone' || device === 'ipad') {
    return {
      title: `On ${device === 'ipad' ? 'an iPad' : 'an iPhone'}, your keyboard's microphone is the easiest way`,
      steps: TOUCH_STEPS,
      setup: 'No microphone on the keyboard? Turn on Dictation in Settings > General > Keyboard > Enable Dictation.',
    };
  }
  return null;
}
