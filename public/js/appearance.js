// Choices offered on the settings page. Accent colors and backgrounds are styled in
// styles.css (via data-accent / data-bg on <html>); plate colors are used by the 3D scene.

export const THEMES = [
  { id: 'auto', label: 'Auto' },
  { id: 'light', label: 'Light' },
  { id: 'dark', label: 'Dark' },
];

export const ACCENTS = [
  { id: 'green', label: 'Green' },
  { id: 'blue', label: 'Blue' },
  { id: 'orange', label: 'Orange' },
  { id: 'purple', label: 'Purple' },
  { id: 'pink', label: 'Pink' },
];

export const PLATE_STYLES = {
  classic: { label: 'Classic', plate: '#fbfaf6', rim: '#2e7d5b' },
  slate:   { label: 'Slate',   plate: '#3b4452', rim: '#e9c46a' },
  sky:     { label: 'Sky',     plate: '#eaf3fb', rim: '#3d86c6' },
  blush:   { label: 'Blush',   plate: '#fbeeee', rim: '#d9577a' },
  sage:    { label: 'Sage',    plate: '#eef3e8', rim: '#7a9a5a' },
};

export const BACKGROUNDS = [
  { id: 'soft', label: 'Soft' },
  { id: 'sunrise', label: 'Sunrise' },
  { id: 'ocean', label: 'Ocean' },
  { id: 'meadow', label: 'Meadow' },
  { id: 'plain', label: 'Plain' },
];
