// A flat, top-down drawing of a plate (SVG), laid out exactly like the 3D one. The home page uses it
// where a whole WebGL scene would be too much: the small screens in the tour, and as the picture
// when a device cannot draw the 3D plate.

import { svg } from '../dom.js';
import { CATEGORY_META } from '../foods.js';
import { layoutSlots } from '../plate-layout.js';

const SIZE = 100;
const C = SIZE / 2;
const SCALE = 17; // layoutSlots works in plate units (the plate is ~2.7 across); this turns them into SVG units

const colorOf = (item) => item.color || CATEGORY_META[item.category]?.color || '#c9b79c';

/** `items`: plate items (category, color). Returns an <svg> element. */
export function flatPlate(items, { className = 'flat-plate', label } = {}) {
  const root = svg('svg', {
    class: className, viewBox: `0 0 ${SIZE} ${SIZE}`,
    ...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': 'true' }),
  },
  svg('ellipse', { class: 'fp-shadow', cx: C, cy: C + 40, rx: 38, ry: 4.5 }),
  svg('circle', { class: 'fp-dish', cx: C, cy: C, r: 46 }),
  svg('circle', { class: 'fp-rim', cx: C, cy: C, r: 39, fill: 'none', 'stroke-width': 1.8 }),
  svg('circle', { class: 'fp-well', cx: C, cy: C, r: 33 }));

  const slots = layoutSlots(items.length);
  items.forEach((item, i) => {
    const slot = slots[i];
    const r = Math.max(5, slot.r * SCALE * 0.62);
    const x = C + slot.x * SCALE;
    const y = C + slot.z * SCALE;
    const color = colorOf(item);
    root.append(svg('g', { class: 'fp-food', 'data-i': i },
      svg('circle', { cx: x, cy: y, r, fill: color }),
      svg('circle', { cx: x - r * 0.3, cy: y - r * 0.32, r: r * 0.28, fill: '#fff', opacity: 0.3 })));
  });
  return root;
}
