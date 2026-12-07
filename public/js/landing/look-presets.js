// The looks the home page's "make it yours" demo cycles through. Each uses only choices the app's
// own settings offer (appearance.js), so the preview shows what a signed-in user can really pick.
// Plain module: no browser APIs.

export const LOOKS = [
  { name: 'Meadow',   theme: 'light', accent: 'green',  background: 'meadow',  plate: 'classic' },
  { name: 'Midnight', theme: 'dark',  accent: 'blue',   background: 'ocean',   plate: 'slate' },
  { name: 'Sunrise',  theme: 'light', accent: 'orange', background: 'sunrise', plate: 'blush' },
  { name: 'Orchid',   theme: 'dark',  accent: 'purple', background: 'soft',    plate: 'sky' },
  { name: 'Blush',    theme: 'light', accent: 'pink',   background: 'plain',   plate: 'sage' },
];

/** The next look after `index`, wrapping around. */
export const nextLook = (index) => (index + 1) % LOOKS.length;
