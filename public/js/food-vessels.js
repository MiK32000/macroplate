import * as THREE from 'three';
import { UNITS } from './foods.js';
import {
  TAU, ball, capDepth, cupsToVolume, cyl, dome, instanced, lighten, measure, part, pieceList, shade, std, tint,
} from './food-kit.js';

// Foods that come in a dish, a glass or a mug: the container is always drawn at one fixed size for the
// usual serving, and the amount shows as how full it is (so 1/2 cup is half the depth of 1 cup).
// Sizes are in inches.

const cupsOf = (id, grams) => measure(UNITS[id], grams).cup ?? grams / 240;

/* ------------------------------------------------------------------- bowls */

/** Volume of a bowl of radius R filled to depth `h`: a spherical cap. */
const capacity = (R, h) => (Math.PI * h * h * (3 * R - h)) / 3;

/**
 * A round ceramic bowl: a sphere of radius R cut off at `depth` x R. Returns the group and the numbers
 * the food inside needs: where the inside bottom is, and the radius of the food's surface at a given level.
 */
function ceramicBowl(R, { depth = 0.8, color = 0xf4efe4, stripe = null } = {}) {
  const wall = 0.13;
  const Ro = R + wall;
  const theta = Math.acos(1 - depth); // angle (from the bottom) where the rim is
  const foot = 0.42 * R;
  const thetaFoot = Math.asin(foot / Ro);
  const cy = 0.1 + Ro * Math.cos(thetaFoot); // sphere centre height so the foot ring stands 0.1 off the table
  const pts = [new THREE.Vector2(0, 0.02), new THREE.Vector2(foot, 0), new THREE.Vector2(foot * 1.03, 0.1)];
  for (let i = 0; i <= 14; i++) {
    const t = thetaFoot + ((theta - thetaFoot) * i) / 14;
    pts.push(new THREE.Vector2(Ro * Math.sin(t), cy - Ro * Math.cos(t)));
  }
  pts.push(new THREE.Vector2(R * Math.sin(theta), cy - R * Math.cos(theta) + 0.01));
  for (let i = 14; i >= 0; i--) {
    const t = (theta * i) / 14;
    pts.push(new THREE.Vector2(R * Math.sin(t), cy - R * Math.cos(t)));
  }
  const g = new THREE.Group();
  g.add(part(new THREE.LatheGeometry(pts, 56), std(color, 0.3, { side: THREE.DoubleSide })));
  const innerBottom = cy - R;
  const rimY = cy - R * Math.cos(theta);
  if (stripe) {
    const r = Ro * Math.sin(theta * 0.8);
    g.add(part(new THREE.TorusGeometry(r, 0.03, 8, 56), std(stripe, 0.5), [0, cy - Ro * Math.cos(theta * 0.8), 0], [Math.PI / 2, 0, 0]));
  }
  return {
    group: g, R, innerBottom, rimY, depth: depth * R,
    /** Radius of the food's surface when it is `h` deep. */
    radiusAt: (h) => Math.sqrt(Math.max(0.01, 2 * R * h - h * h)),
  };
}

/** The radius a bowl needs so `cups` of food fill it about 60% (and bigger still if there is too much for it). */
const bowlRadius = (cups) => Math.cbrt((cupsToVolume(cups) / 0.62) / (capacity(1, 0.8) || 1));

/** Spots on a heap: [{ x, y, z, r }] spread over a disc of radius a, lying on a dome `heap` high. */
function heapSpots(rnd, count, a, y0, heap) {
  return Array.from({ length: count }, () => {
    const r = Math.sqrt(rnd()) * a * 0.97;
    const th = rnd() * TAU;
    return { x: Math.cos(th) * r, z: Math.sin(th) * r, y: y0 + heap * Math.sqrt(Math.max(0, 1 - (r / a) ** 2)), r };
  });
}

const KINDS = {
  rice: { heap: 0.3, base: 0.92, density: 70, min: 220, max: 700 },
  oats: { heap: 0.22, base: 1, density: 40, min: 120, max: 420 },
  cereal: { heap: 0.34, base: 0.7, density: 8, min: 70, max: 220 },
  beans: { heap: 0.26, base: 0.55, density: 55, min: 120, max: 330 },
  berries: { heap: 0.32, base: 0.6, density: 16, min: 60, max: 260 },
  cottage: { heap: 0.28, base: 0.9, density: 14, min: 70, max: 230 },
  yogurt: { heap: 0.09, base: 1, density: 0, min: 0, max: 0 },
};

/** The food inside a bowl, up to the level that `cups` fills, with a little heap on top. */
function bowlOf(kind, { rnd, color, grams, ref, id }) {
  const cups = cupsOf(id, grams);
  const refCups = cupsOf(id, ref);
  const vol = cupsToVolume(cups);
  let R = bowlRadius(refCups);
  const roomy = capacity(R, 0.8 * R) * 0.94;
  if (vol > roomy) R *= Math.cbrt(vol / roomy);
  const bowl = ceramicBowl(R, { stripe: 0xb9533a });
  const h = Math.min(capDepth(R, vol), 0.8 * R * 0.97);
  const a = bowl.radiusAt(h);
  const y0 = bowl.innerBottom + h;
  const k = KINDS[kind];
  const heap = k.heap * a;
  const g = new THREE.Group();
  g.add(bowl.group);

  const base = std(shade(color, k.base), kind === 'yogurt' ? 0.28 : 0.85);
  g.add(part(dome(40), base, [0, y0 - 0.01, 0], [0, 0, 0], [a, heap, a]));
  const count = Math.round(Math.min(k.max, Math.max(k.min, a * a * k.density)));
  const spots = k.density ? heapSpots(rnd, count, a, y0 - 0.01, heap) : [];

  if (kind === 'rice') {
    g.add(instanced(ball(6), std(0xffffff, 0.55), count, (i, o) => {
      const s = spots[i];
      o.pos.set(s.x, s.y + 0.02, s.z);
      o.rot.set(rnd() * Math.PI, rnd() * TAU, rnd() * Math.PI);
      const j = 0.9 + rnd() * 0.25;
      o.scl.set(0.17 * j, 0.07 * j, 0.07 * j);
      o.color.copy(tint(color, rnd, 0.02, 0.05, 0.1));
    }));
  } else if (kind === 'oats') {
    g.add(instanced(ball(6), std(0xffffff, 0.9), count, (i, o) => {
      const s = spots[i];
      o.pos.set(s.x, s.y + 0.02, s.z);
      o.rot.set(rnd() * 0.6, rnd() * TAU, rnd() * 0.6);
      const j = 0.8 + rnd() * 0.5;
      o.scl.set(0.2 * j, 0.09 * j, 0.15 * j);
      o.color.copy(tint(color, rnd, 0.03, 0.12, 0.16));
    }));
  } else if (kind === 'cereal') {
    g.add(instanced(ball(6), std(0xffffff, 0.6), count, (i, o) => {
      const s = spots[i];
      o.pos.set(s.x, s.y + 0.03 + rnd() * 0.12, s.z);
      o.rot.set((rnd() - 0.5) * 1.3, rnd() * TAU, (rnd() - 0.5) * 1.3);
      const j = 0.8 + rnd() * 0.5;
      o.scl.set(0.46 * j, 0.045, 0.36 * j);
      o.color.copy(tint(color, rnd, 0.03, 0.1, 0.16));
    }));
  } else if (kind === 'beans') {
    g.add(instanced(ball(8), std(0xffffff, 0.22), count, (i, o) => {
      const s = spots[i];
      o.pos.set(s.x, s.y + 0.05, s.z);
      o.rot.set(rnd() * Math.PI, rnd() * TAU, rnd() * Math.PI);
      const j = 0.9 + rnd() * 0.25;
      o.scl.set(0.18 * j, 0.115 * j, 0.115 * j);
      o.color.copy(tint(color, rnd, 0.02, 0.05, 0.1));
    }));
  } else if (kind === 'berries') {
    g.add(instanced(ball(10), std(0xffffff, 0.38), count, (i, o) => {
      const s = spots[i];
      o.pos.set(s.x, s.y + 0.1, s.z);
      const j = 0.85 + rnd() * 0.3;
      o.scl.set(0.2 * j, 0.19 * j, 0.2 * j);
      o.color.copy(tint(color, rnd, 0.03, 0.1, 0.1));
    }));
    g.add(instanced(ball(5), std(0x16162b, 0.6), count, (i, o) => { // the little crown on each berry
      const s = spots[i];
      o.pos.set(s.x * 0.995, s.y + 0.27, s.z * 0.995);
      o.scl.set(0.07, 0.03, 0.07);
    }));
  } else if (kind === 'cottage') {
    g.add(instanced(ball(8), std(0xffffff, 0.8), count, (i, o) => {
      const s = spots[i];
      o.pos.set(s.x, s.y + 0.03, s.z);
      o.rot.set(rnd() * 3, rnd() * TAU, rnd() * 3);
      const j = 0.8 + rnd() * 0.55;
      o.scl.set(0.3 * j, 0.24 * j, 0.28 * j);
      o.color.copy(tint(color, rnd, 0.02, 0.05, 0.08));
    }));
  } else if (kind === 'yogurt') {
    const peak = std(lighten(color, 0.05), 0.28);
    g.add(part(new THREE.ConeGeometry(a * 0.22, a * 0.4, 20), peak, [a * 0.04, y0 + heap + a * 0.12, 0], [0.12, 0, 0.1]));
    g.add(part(new THREE.TorusGeometry(a * 0.5, a * 0.04, 8, 36), peak, [0, y0 + heap * 0.8, 0], [Math.PI / 2, 0, 0]));
  }
  return g;
}

/* ------------------------------------------------------------------ salad */

function saladBowl({ rnd, color, grams }) {
  const R = 2.7;
  const bowl = ceramicBowl(R, { depth: 0.8, color: 0xf4efe4, stripe: 0x2e7d5b });
  const g = new THREE.Group();
  g.add(bowl.group);
  // The greens are a pile that sits down inside the bowl. Its level rises with the weight, and every leaf
  // is kept within the bowl's walls at its own height, so nothing hangs over the edge.
  const leaves = Math.round(Math.min(46, Math.max(6, grams / 4.5)));
  const level = Math.min(0.8 * R - 0.55, 0.5 + 0.025 * leaves);
  const hump = 0.3 + 0.008 * leaves;
  const y0 = bowl.innerBottom + level;
  const reach = Math.max(0.7, bowl.radiusAt(level) - 0.62); // leaf centres stay this far in from the wall
  g.add(part(dome(32), std(shade(color, 0.55), 0.8), [0, y0 - 0.12, 0], [0, 0, 0], [reach + 0.2, hump + 0.12, reach + 0.2]));
  const top = (r) => y0 + hump * Math.sqrt(Math.max(0, 1 - (r / reach) ** 2));
  const leaf = ball(14);
  for (let i = 0; i < leaves; i++) {
    const r = Math.sqrt(rnd()) * reach;
    const a = rnd() * TAU;
    g.add(part(leaf, std(tint(color, rnd, 0.06, 0.15, 0.2), 0.6, { side: THREE.DoubleSide }),
      [Math.cos(a) * r, top(r) + rnd() * 0.1, Math.sin(a) * r], [(rnd() - 0.5) * 0.7, rnd() * TAU, (rnd() - 0.5) * 0.7],
      [0.42 + rnd() * 0.18, 0.05, 0.28 + rnd() * 0.12]));
  }
  const extras = Math.max(2, Math.round(leaves / 7));
  const tomato = std(0xe53935, 0.28);
  const cuke = std(0x9ccc65, 0.5);
  const carrot = std(0xf08a24, 0.5);
  const spot = (limit) => {
    const r = Math.sqrt(rnd()) * reach * limit;
    const a = rnd() * TAU;
    return [Math.cos(a) * r, top(r), Math.sin(a) * r];
  };
  for (let i = 0; i < extras; i++) {
    const [x, y, z] = spot(0.75);
    g.add(part(ball(14), tomato, [x, y + 0.13, z], [0, 0, 0], [0.18, 0.18, 0.18]));
  }
  for (let i = 0; i < extras; i++) {
    const [x, y, z] = spot(0.8);
    g.add(part(cyl(0.2, 0.2, 0.04, 20), cuke, [x, y + 0.1, z], [(rnd() - 0.5) * 0.6, 0, (rnd() - 0.5) * 0.6]));
  }
  for (let i = 0; i < extras * 2; i++) {
    const [x, y, z] = spot(0.8);
    g.add(part(new THREE.BoxGeometry(0.34, 0.035, 0.05), carrot, [x, y + 0.08, z], [0, rnd() * TAU, 0]));
  }
  return g;
}
/* ---------------------------------------------------------------- ice cream */

function iceCream({ rnd, color, grams }) {
  const bowl = ceramicBowl(1.9, { depth: 0.6, color: 0xeef3f6 });
  const g = new THREE.Group();
  g.add(bowl.group);
  const scoops = pieceList(grams / 66, 4);
  const mat = std(color, 0.55);
  const spots = std(0x6b4a2b, 0.7);
  const place = (n) => {
    if (n === 1) return [[0, 0, 0]];
    if (n === 2) return [[-0.95, 0, 0.1], [0.95, 0, -0.1]];
    const ring = Array.from({ length: 3 }, (_, i) => [Math.cos((i / 3) * TAU + 0.4) * 1.0, 0, Math.sin((i / 3) * TAU + 0.4) * 1.0]);
    return n === 3 ? ring : [...ring, [0, 0.95, 0]];
  };
  const spotsAt = place(scoops.length);
  scoops.forEach((amount, i) => {
    const r = 1.05 * Math.cbrt(amount);
    const [x, up, z] = spotsAt[i];
    const y = bowl.rimY - 0.15 + r * 0.62 + up;
    const scoop = new THREE.Group();
    scoop.add(part(ball(28), mat, [0, 0, 0], [0, 0, 0], [r, r * 0.88, r]));
    scoop.add(part(new THREE.TorusGeometry(r * 0.86, r * 0.16, 10, 28), mat, [0, -r * 0.48, 0], [Math.PI / 2, 0, 0], [1, 1, 0.8]));
    for (let k = 0; k < 9; k++) {
      const a = rnd() * TAU;
      const t = 0.15 + rnd() * 0.9;
      scoop.add(part(ball(5), spots, [Math.cos(a) * Math.sin(t) * r, Math.cos(t) * r * 0.88, Math.sin(a) * Math.sin(t) * r], [0, 0, 0], [0.04, 0.025, 0.04]));
    }
    scoop.position.set(x, y, z);
    g.add(scoop);
  });
  return g;
}

/* ------------------------------------------------------------------ glasses */

/** A tall tumbler, `capacity` cups, drawn as a see-through shell with the drink filled to `fill` (0..1). */
function tumbler({ capacity: cups, fill, liquid, rough = 0.2, ice = 0, foam = false, straw = null }) {
  const k = Math.cbrt(cups / 1.3);
  const H = 4.6 * k;
  const rt = 1.3 * k;
  const rb = 1.02 * k;
  const floor = 0.3;
  const g = new THREE.Group();
  const glass = std(0xffffff, 0.08, { transparent: true, opacity: 0.26, depthWrite: false, side: THREE.DoubleSide });
  const shell = [
    [0, 0], [rb, 0], [rb + 0.02, 0.05], [rt, H], [rt - 0.07, H], [rb - 0.05, floor], [0, floor],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(part(new THREE.LatheGeometry(shell, 48), glass));
  const level = floor + fill * (H - floor - 0.25);
  const rAt = (y) => rb - 0.06 + ((rt - rb) * (y - floor)) / (H - floor);
  const liquidMesh = part(cyl(rAt(level), rb - 0.06, level - floor, 40), std(liquid, rough), [0, floor + (level - floor) / 2, 0]);
  g.add(liquidMesh);
  g.add(part(cyl(rAt(level) * 1.0, rAt(level), 0.02, 40), std(lighten(liquid, 0.22), rough * 0.7), [0, level + 0.01, 0]));
  if (foam) {
    g.add(part(cyl(rAt(level + 0.25), rAt(level), 0.26, 40), std(0xf6efe4, 0.8), [0, level + 0.13, 0]));
  }
  const cube = new THREE.BoxGeometry(0.62 * k, 0.62 * k, 0.62 * k);
  const iceMat = std(0xeaf6ff, 0.12, { transparent: true, opacity: 0.55 });
  for (let i = 0; i < ice; i++) {
    const a = (i / Math.max(1, ice)) * TAU + 0.5;
    g.add(part(cube, iceMat, [Math.cos(a) * 0.4 * k, level - 0.12 + (i % 2) * 0.1, Math.sin(a) * 0.4 * k], [0.3 + i, 0.5 * i, 0.2]));
  }
  if (straw) {
    g.add(part(cyl(0.05, 0.05, H * 1.08, 10), std(straw, 0.45), [0.28 * k, H * 0.56, 0], [0, 0, -0.1]));
  }
  g.userData = { H, rt, rb, level };
  return g;
}

const milk = ({ rnd, color, grams, id }) => {
  const cups = cupsOf(id, grams);
  const g = new THREE.Group();
  const cap = Math.max(1.3, cups / 0.85);
  g.add(tumbler({ capacity: cap, fill: Math.min(0.97, cups / cap), liquid: color, rough: 0.3 }));
  return g;
};

function orangeJuice({ rnd, color, grams, id }) {
  const cups = cupsOf(id, grams);
  const g = new THREE.Group();
  const cap = Math.max(1.3, cups / 0.85);
  const glass = tumbler({ capacity: cap, fill: Math.min(0.97, cups / cap), liquid: color, rough: 0.25, straw: 0xf5f5f5 });
  g.add(glass);
  const { H, rt } = glass.userData;
  // An orange wheel hooked over the rim.
  const wheel = new THREE.Group();
  const r = 0.85 * Math.cbrt(cap / 1.3);
  wheel.add(part(cyl(r, r, 0.12, 36), std(0xfb8c00, 0.5), [0, 0, 0], [Math.PI / 2, 0, 0]));
  wheel.add(part(cyl(r * 0.88, r * 0.88, 0.14, 36), std(0xffb84d, 0.45), [0, 0, 0], [Math.PI / 2, 0, 0]));
  for (let i = 0; i < 8; i++) {
    const a = (i / 8) * Math.PI;
    wheel.add(part(new THREE.BoxGeometry(r * 1.76, 0.15, 0.04), std(0xfff3d6, 0.5), [0, 0, 0], [0, 0, a]));
  }
  wheel.position.set(rt * 0.98, H, 0);
  g.add(wheel);
  return g;
}

function cola({ rnd, color, grams }) {
  const g = new THREE.Group();
  const cans = grams >= 0.75 * 355 ? Math.min(4, Math.max(1, Math.round(grams / 355))) : 0;
  const can = () => {
    const c = new THREE.Group();
    const red = std(0xc62828, 0.3, { metalness: 0.25 });
    const silver = std(0xd7dade, 0.25, { metalness: 0.7 });
    c.add(part(cyl(1.02, 1.02, 4.4, 36), red, [0, 2.4, 0]));
    c.add(part(cyl(1.0, 1.02, 0.35, 36), silver, [0, 0.175, 0]));
    c.add(part(cyl(0.88, 1.02, 0.3, 36), silver, [0, 4.75, 0]));
    c.add(part(cyl(0.88, 0.88, 0.04, 36), silver, [0, 4.92, 0]));
    c.add(part(new THREE.TorusGeometry(1.03, 0.07, 6, 36), std(0xffffff, 0.4), [0, 2.4, 0], [Math.PI / 2, 0, 0], [1, 1, 3]));
    c.add(part(new THREE.BoxGeometry(0.5, 0.03, 0.26), silver, [0.05, 4.95, 0]));
    return c;
  };
  for (let i = 0; i < cans; i++) {
    const c = can();
    c.position.set(i * 2.25 - ((cans - 1) * 2.25) / 2, 0, -0.3);
    g.add(c);
  }
  const fill = cans ? 0.72 : Math.min(0.8, (grams / 355) * 0.8);
  const glass = tumbler({ capacity: 1.8, fill, liquid: color, rough: 0.12, ice: 3, foam: true, straw: 0xe53935 });
  glass.position.set(cans ? cans * 1.2 + 1.3 : 0, 0, 0.9);
  g.add(glass);
  return g;
}

function coffee({ rnd, color, grams, id }) {
  const cups = cupsOf(id, grams);
  const g = new THREE.Group();
  const mugs = Math.min(3, Math.max(1, Math.ceil(cups / 1.15)));
  const each = cups / mugs;
  const ceramic = std(0xf7f3ea, 0.28, { side: THREE.DoubleSide });
  const coffeeColor = shade(new THREE.Color(color), 0.55);
  for (let m = 0; m < mugs; m++) {
    const mug = new THREE.Group();
    const R = 1.32;
    const H = 3.1;
    const pts = [[0, 0], [R * 0.92, 0], [R, 0.12], [R * 1.04, H], [R * 1.04 - 0.1, H], [R - 0.12, 0.3], [0, 0.3]].map(([x, y]) => new THREE.Vector2(x, y));
    mug.add(part(new THREE.LatheGeometry(pts, 44), ceramic));
    const level = 0.3 + Math.min(0.9, each / 1.2) * (H - 0.5);
    mug.add(part(cyl(R * 0.97, R * 0.9, level - 0.28, 40), std(coffeeColor, 0.2), [0, 0.28 + (level - 0.28) / 2, 0]));
    mug.add(part(new THREE.TorusGeometry(0.78, 0.15, 10, 24, Math.PI * 1.25), ceramic, [R * 1.0, H * 0.52, 0], [0, 0, -Math.PI * 0.62]));
    const steam = std(0xffffff, 0.9, { transparent: true, opacity: 0.2, depthWrite: false });
    for (let s = 0; s < 3; s++) {
      mug.add(part(ball(12), steam, [Math.sin(s * 1.7) * 0.25, H + 0.55 + s * 0.55, Math.cos(s * 1.3) * 0.2], [0, 0, 0], [0.22 - s * 0.03, 0.32, 0.22 - s * 0.03]));
    }
    mug.position.set(m * 3.0 - ((mugs - 1) * 3.0) / 2, 0, 0);
    g.add(mug);
  }
  return g;
}

export const VESSEL_MODELS = {
  rice: (ctx) => bowlOf('rice', ctx),
  oats: (ctx) => bowlOf('oats', ctx),
  cereal: (ctx) => bowlOf('cereal', ctx),
  beans: (ctx) => bowlOf('beans', ctx),
  berries: (ctx) => bowlOf('berries', ctx),
  cottage: (ctx) => bowlOf('cottage', ctx),
  yogurt: (ctx) => bowlOf('yogurt', ctx),
  salad: saladBowl,
  icecream: iceCream,
  milk,
  oj: orangeJuice,
  cola,
  coffee,
};
