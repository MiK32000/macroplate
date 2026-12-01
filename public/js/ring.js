import { svg } from './dom.js';

/**
 * A circular progress bar. The ring fills clockwise from the top as `value` approaches
 * `limit`; anything above the limit is drawn as a second, red lap on top of the full ring.
 */
export function ring({ value, limit, size = 44, stroke = 5, label, decorative = false }) {
  const c = size / 2;
  const r = (size - stroke) / 2;
  const circ = 2 * Math.PI * r;
  const frac = limit > 0 ? value / limit : 0;
  const filled = Math.min(frac, 1);
  const over = Math.min(Math.max(frac - 1, 0), 1);
  const arc = (cls, amount, width) => svg('circle', {
    class: cls, cx: c, cy: c, r, fill: 'none', 'stroke-width': width, 'stroke-linecap': 'round',
    'stroke-dasharray': `${amount * circ} ${circ}`, transform: `rotate(-90 ${c} ${c})`,
  });
  return svg('svg', {
    class: 'ring', viewBox: `0 0 ${size} ${size}`, width: size, height: size,
    ...(decorative ? { 'aria-hidden': 'true' } : { role: 'img', 'aria-label': label }),
  },
  svg('circle', { class: 'ring-track', cx: c, cy: c, r, fill: 'none', 'stroke-width': stroke }),
  filled > 0.004 && arc('ring-fill', filled, stroke),
  over > 0.004 && arc('ring-over', over, stroke));
}
