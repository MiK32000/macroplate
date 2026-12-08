// The arithmetic behind the 3D look picker (model-carousel.js): a ring of items you turn left and right.
// Pure functions, so they can be tested without a screen.
//
// An item's place is its offset `d` from the middle of the ring: 0 is the one in front, 1 the next one on the
// right, -1 the next one on the left. The ring is a circle seen from the front, so the items beside the middle
// curve away from the viewer and shrink, and the ones further round fade to nothing.

/** `i` brought into 0..n-1, so stepping left from the first item lands on the last one. */
export const wrap = (i, n) => ((Math.round(i) % n) + n) % n;

/** How far item `i` is from the ring's position `pos`, going the short way round: a number in (-n/2, n/2]. */
export function offsetOf(i, pos, n) {
  let d = (((i - pos) % n) + n) % n;
  if (d > n / 2) d -= n;
  return d;
}

/** Where the items sit, and how many each side are shown. */
export const RING = { step: 0.5, radius: 5.4, shown: 3 };

/**
 * Where an item at offset `d` is drawn: x across, z towards (0) or away from (negative) the viewer, a scale,
 * and whether it is drawn at all. The middle item is a little larger than the rest.
 */
export function slotAt(d, { step = RING.step, radius = RING.radius, shown = RING.shown } = {}) {
  const phi = d * step;
  const a = Math.abs(d);
  let scale = 1.14 - 0.22 * Math.min(a, 2);
  if (a > shown - 1) scale *= Math.max(0, shown - a);
  return {
    x: radius * Math.sin(phi), z: radius * (Math.cos(phi) - 1), scale, visible: scale > 0.02,
  };
}

/**
 * Where a drag or flick comes to rest: the whole item nearest to `pos` once `velocity` (items a second, the way
 * the ring was moving when the finger left it) has carried it a little further. A hard flick goes several items.
 */
export function settleTarget(pos, velocity = 0, { carry = 0.07, most = 7 } = {}) {
  const extra = Math.max(-most, Math.min(most, velocity * carry));
  return Math.round(pos + extra);
}

/** The position after dragging `dx` pixels from `startPos`: the ring follows the finger, so dragging right shows the item on the left. */
export const dragTo = (startPos, dx, pxPerItem) => startPos - dx / pxPerItem;

/** Which group (`{ start }` entries, in order) holds item `index`. */
export function groupAt(groups, index) {
  let found = groups[0];
  for (const g of groups) if (g.start <= index) found = g;
  return found;
}
