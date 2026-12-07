// Quick looks: ready-made combinations of the four appearance choices (theme, accent, background, plate).
// Settings offers them as one-tap presets, and the home page's "make it yours" demo cycles through them.
// Each uses only choices the Settings screen offers (appearance.js), so what the home page shows is what a
// signed-in user can really pick. Plain module: no browser APIs.

export const LOOKS = [
  { name: 'Meadow',   theme: 'light', accent: 'green',  background: 'meadow',  plate: 'classic' },
  { name: 'Midnight', theme: 'dark',  accent: 'blue',   background: 'ocean',   plate: 'slate' },
  { name: 'Sunrise',  theme: 'light', accent: 'orange', background: 'sunrise', plate: 'blush' },
  { name: 'Orchid',   theme: 'dark',  accent: 'purple', background: 'soft',    plate: 'sky' },
  { name: 'Blush',    theme: 'light', accent: 'pink',   background: 'plain',   plate: 'sage' },
];

const CHOICES = ['theme', 'accent', 'background', 'plate'];

/** The next look after `index`, wrapping around. */
export const nextLook = (index) => (index + 1) % LOOKS.length;

/** Just the four choices of a look, ready to save as settings. */
export const lookChoices = (look) => Object.fromEntries(CHOICES.map((key) => [key, look[key]]));

/** True when `settings` (or another look) has exactly this look's four choices. */
export const isLook = (look, settings) => CHOICES.every((key) => look[key] === settings?.[key]);
