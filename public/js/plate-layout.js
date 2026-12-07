// Where each food sits on the plate. A plain module (no 3D library), so the order can be tested.
//
// Coordinates are on the plate as the camera first sees it: x grows to the right, z towards the
// viewer. The angle atan2(x, z) is 0 at the front and grows to the right.

const TAU = Math.PI * 2;

/** Slot positions on the plate for n items. Items must stay inside the flat part of the well (radius ~2.05). */
export const USABLE = 2.05;

export function layoutSlots(n) {
  if (n === 0) return [];
  if (n === 1) return [{ x: 0, z: 0, r: 1.7 }];
  const ring = n <= 6 ? n : n - 1;
  const sin = Math.sin(Math.PI / ring);
  // Slots may overlap by ~5%: the models are irregular, so their circles are not fully filled.
  const R = USABLE / (1 + 1.05 * sin);
  const r = 1.05 * R * sin;
  const slots = [];
  // Food 1 sits at the back and the rest follow counter-clockwise as you look down at the plate, so
  // the next food (right arrow, swipe left) is the one to the right of the front: the plate turns
  // the same way the arrows point. (The other way round, "next" would arrive from the left.)
  for (let i = 0; i < ring; i++) {
    const a = -Math.PI / 2 - (i / ring) * TAU;
    slots.push({ x: Math.cos(a) * R, z: Math.sin(a) * R, r });
  }
  if (n > 6) slots.unshift({ x: 0, z: 0, r: Math.min(0.95, R - r) });
  return slots;
}
