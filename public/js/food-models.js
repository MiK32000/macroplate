import * as THREE from 'three';
import { CATEGORY_META, PRESETS } from './foods.js';
import {
  TAU, ball, breadSliceMaker, cyl, dome, lighten, mulberry32, part, seedFrom, shade, std, tint,
} from './food-kit.js';
import { PRESET_MODELS } from './food-presets.js';

// Procedural food models. Every food is built from primitive shapes (no model files to
// download), tinted by the food's color, and normalised to a footprint radius of ~1.
//
// Two kinds of model:
//   - the built-in everyday foods each have their own (food-presets.js), drawn with the amount that is
//     actually on the plate: 1 tbsp of butter is 1/8 of a stick, 2 slices of bread are 2 slices, a cup is
//     a cup. The food's model id is stored in its `variant`.
//   - everything else (restaurant dishes, USDA foods, foods you add yourself) uses its category's model,
//     below. Foods saved before the everyday models existed keep drawing this way.

/* ------------------------------------------------------------- food models
   Each builder returns a Group resting on y = 0. Sizes only need to be roughly
   right: buildFood() re-centres and normalises every model to a unit radius. */

function meat({ rnd, color }) {
  const g = new THREE.Group();
  const geo = ball(32);
  for (let i = 0; i < 3; i++) {
    g.add(part(geo, std(tint(color, rnd), 0.5),
      [(i - 1) * 0.42, 0.17 + i * 0.05, (rnd() - 0.5) * 0.14],
      [0, (rnd() - 0.5) * 0.3, -0.14],
      [0.78, 0.17, 0.55]));
  }
  const herb = std(0x3f8f3a, 0.6);
  for (let i = 0; i < 3; i++) {
    g.add(part(ball(8), herb, [(rnd() - 0.5) * 0.25, 0.43 + rnd() * 0.04, (rnd() - 0.5) * 0.2], [0, 0, 0], [0.07, 0.05, 0.07]));
  }
  return g;
}

function fish({ color }) {
  const g = new THREE.Group();
  const geo = ball(32);
  g.add(part(geo, std(color, 0.45), [0, 0.2, 0], [0, 0, 0], [0.95, 0.2, 0.5]));
  g.add(part(geo, std(lighten(color, 0.12), 0.4), [-0.05, 0.3, 0.02], [0, 0.1, 0], [0.72, 0.12, 0.36]));
  g.add(part(new THREE.ConeGeometry(0.3, 0.55, 8), std(shade(color, 0.92), 0.5),
    [1.1, 0.14, 0], [0, 0, -Math.PI / 2], [0.5, 1, 1]));
  const stripe = std(0xfff1e6, 0.5);
  for (let k = 0; k < 4; k++) {
    const x = -0.45 + k * 0.27;
    const top = 0.3 + 0.12 * Math.sqrt(Math.max(0, 1 - ((x + 0.05) / 0.72) ** 2));
    g.add(part(ball(8), stripe, [x, top - 0.01, 0.02], [0, 0, 0], [0.03, 0.025, 0.3]));
  }
  return g;
}

function egg({ rnd }) {
  const g = new THREE.Group();
  const white = std(0xfffdf6, 0.28);
  const geo = ball(24);
  g.add(part(geo, white, [0, 0.07, 0], [0, 0, 0], [0.78, 0.1, 0.72]));
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * TAU + rnd() * 0.4;
    g.add(part(geo, white, [Math.cos(a) * 0.45, 0.06, Math.sin(a) * 0.42], [0, 0, 0],
      [0.42 + rnd() * 0.14, 0.085, 0.4 + rnd() * 0.14]));
  }
  g.add(part(ball(24), std(0xffb300, 0.22), [0.04, 0.12, 0.02], [0, 0, 0], [0.3, 0.22, 0.3]));
  return g;
}

/** A heap of small grains (rice, beans): a solid dome plus instanced grains on its surface. */
function moundOf({ rnd, color, count, size, radius, height }) {
  const g = new THREE.Group();
  g.add(part(dome(32), std(shade(color, 0.92), 0.85), [0, 0, 0], [0, 0, 0],
    [radius * 0.97, height * 0.93, radius * 0.97]));

  const grains = new THREE.InstancedMesh(ball(8), std(0xffffff, 0.55), count);
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const e = new THREE.Euler();
  const p = new THREE.Vector3();
  const s = new THREE.Vector3();
  for (let i = 0; i < count; i++) {
    const r = Math.sqrt(rnd()) * radius * 0.98;
    const a = rnd() * TAU;
    const y = Math.max(size[1], height * Math.sqrt(Math.max(0, 1 - (r / radius) ** 2)) - rnd() * size[1] * 0.8);
    const j = 0.9 + rnd() * 0.2;
    p.set(Math.cos(a) * r, y, Math.sin(a) * r);
    q.setFromEuler(e.set(rnd() * Math.PI, rnd() * TAU, rnd() * Math.PI));
    s.set(size[0] * j, size[1] * j, size[2] * j);
    m.compose(p, q, s);
    grains.setMatrixAt(i, m);
    grains.setColorAt(i, tint(color, rnd, 0.02, 0.05, 0.1));
  }
  grains.instanceMatrix.needsUpdate = true;
  if (grains.instanceColor) grains.instanceColor.needsUpdate = true;
  grains.receiveShadow = true;
  g.add(grains);
  return g;
}

const rice = ({ rnd, color }) =>
  moundOf({ rnd, color, count: 260, size: [0.15, 0.065, 0.065], radius: 0.95, height: 0.6 });
const legume = ({ rnd, color }) =>
  moundOf({ rnd, color, count: 90, size: [0.17, 0.11, 0.11], radius: 0.85, height: 0.45 });

function pasta({ rnd, color }) {
  const g = new THREE.Group();
  for (let i = 0; i < 5; i++) {
    g.add(part(new THREE.TorusGeometry(0.82 - i * 0.12, 0.13, 12, 48), std(tint(color, rnd, 0.03, 0.08, 0.08), 0.5),
      [(rnd() - 0.5) * 0.08, 0.13 + i * 0.1, (rnd() - 0.5) * 0.08],
      [Math.PI / 2 + (rnd() - 0.5) * 0.2, 0, (rnd() - 0.5) * 0.2]));
  }
  g.add(part(ball(24), std(0xc0392b, 0.35), [0, 0.62, 0], [0, 0, 0], [0.42, 0.2, 0.42]));
  g.add(part(ball(12), std(0x2e7d32, 0.5), [0.1, 0.8, 0.02], [0.3, 0.5, 0.4], [0.17, 0.02, 0.1]));
  return g;
}

function bread({ color }) {
  const makeSlice = breadSliceMaker(color);
  const g = new THREE.Group();
  const slice = (y, yaw, dx) => {
    const s = makeSlice();
    s.position.set(dx, y, 0);
    s.rotation.y = yaw;
    return s;
  };
  g.add(slice(0.04, 0, 0));
  g.add(slice(0.27, 0.55, 0.1));
  return g;
}

function veggie({ rnd, color }) {
  const g = new THREE.Group();
  const stalk = std(0x9ccc65, 0.6);
  const bump = new THREE.IcosahedronGeometry(1, 1);
  const crowns = [0, 1, 2].map(() => std(tint(color, rnd, 0.03, 0.1, 0.12), 0.7, { flatShading: true }));
  for (const [x, z, sc] of [[-0.52, 0.08, 1], [0.5, -0.22, 0.9], [0.06, 0.52, 0.8]]) {
    const f = new THREE.Group();
    f.add(part(new THREE.CylinderGeometry(0.11, 0.17, 0.55, 12), stalk, [0, 0.275, 0]));
    f.add(part(bump, crowns[0], [0, 0.86, 0], [0, 0, 0], [0.3, 0.26, 0.3]));
    for (let j = 0; j < 8; j++) {
      const a = (j / 8) * TAU + rnd() * 0.3;
      f.add(part(bump, crowns[j % 3], [Math.cos(a) * 0.34, 0.68 + rnd() * 0.08, Math.sin(a) * 0.34],
        [rnd(), rnd(), rnd()], [0.24, 0.22, 0.24]));
    }
    f.position.set(x, 0, z);
    f.scale.setScalar(sc);
    f.rotation.y = rnd() * TAU;
    g.add(f);
  }
  return g;
}

function salad({ rnd, color }) {
  const g = new THREE.Group();
  const leaf = ball(14);
  for (let i = 0; i < 16; i++) {
    const a = rnd() * TAU;
    const r = Math.sqrt(rnd()) * 0.75;
    const y = 0.07 + (1 - r / 0.75) * 0.3 * rnd() + rnd() * 0.08;
    g.add(part(leaf, std(tint(color, rnd, 0.06, 0.15, 0.2), 0.6, { side: THREE.DoubleSide }),
      [Math.cos(a) * r, y, Math.sin(a) * r],
      [(rnd() - 0.5) * 0.7, rnd() * TAU, (rnd() - 0.5) * 0.7],
      [0.42 + rnd() * 0.2, 0.045, 0.28 + rnd() * 0.14]));
  }
  const tomato = std(0xe53935, 0.3);
  const cuke = std(0x9ccc65, 0.5);
  for (let i = 0; i < 3; i++) {
    const a = rnd() * TAU;
    const r = 0.15 + rnd() * 0.45;
    g.add(part(ball(14), tomato, [Math.cos(a) * r, 0.28 + rnd() * 0.08, Math.sin(a) * r], [0, 0, 0], [0.15, 0.15, 0.15]));
  }
  for (let i = 0; i < 3; i++) {
    const a = rnd() * TAU;
    const r = rnd() * 0.45;
    g.add(part(new THREE.CylinderGeometry(0.17, 0.17, 0.035, 20), cuke,
      [Math.cos(a) * r, 0.34 + rnd() * 0.06, Math.sin(a) * r], [(rnd() - 0.5) * 0.5, 0, (rnd() - 0.5) * 0.5]));
  }
  return g;
}

function root({ rnd, color, variant }) {
  const g = new THREE.Group();
  if (variant === 'lump') {
    const geo = new THREE.IcosahedronGeometry(0.5, 2);
    for (let i = 0; i < 2; i++) {
      g.add(part(geo, std(tint(color, rnd, 0.03, 0.08, 0.08), 0.85),
        [(i - 0.5) * 0.9, 0.32, (rnd() - 0.5) * 0.3],
        [rnd(), rnd() * TAU, rnd()],
        [0.85 + rnd() * 0.15, 0.62, 0.62 + rnd() * 0.1]));
    }
  } else {
    const geo = new THREE.CapsuleGeometry(0.15, 1.0, 6, 14);
    for (let i = 0; i < 4; i++) {
      g.add(part(geo, std(tint(color, rnd, 0.03, 0.08, 0.08), 0.6),
        [(rnd() - 0.5) * 0.2, 0.15, -0.45 + i * 0.3],
        [0, (rnd() - 0.5) * 0.25, Math.PI / 2]));
    }
  }
  return g;
}

function fruit({ rnd, color, variant }) {
  const g = new THREE.Group();
  if (variant === 'banana') {
    const arc = Math.PI * 0.7;
    const skin = std(tint(color, rnd, 0.02, 0.05, 0.05), 0.5);
    g.add(part(new THREE.TorusGeometry(0.9, 0.17, 14, 40, arc), skin, [0, 0.17, 0], [Math.PI / 2, 0, 0]));
    const tip = std(0x5b3a1a, 0.7);
    g.add(part(ball(12), tip, [0.9, 0.17, 0], [0, 0, 0], [0.1, 0.1, 0.1]));
    g.add(part(ball(12), tip, [0.9 * Math.cos(arc), 0.17, 0.9 * Math.sin(arc)], [0, 0, 0], [0.1, 0.1, 0.1]));
  } else if (variant === 'berries') {
    const geo = ball(16);
    for (let i = 0; i < 20; i++) {
      const r = Math.sqrt(rnd()) * 0.65;
      const a = rnd() * TAU;
      g.add(part(geo, std(tint(color, rnd, 0.03, 0.1, 0.1), 0.45),
        [Math.cos(a) * r, 0.16 + (1 - r / 0.65) * 0.22 + rnd() * 0.05, Math.sin(a) * r], [0, 0, 0], [0.16, 0.16, 0.16]));
    }
  } else {
    const citrus = variant === 'citrus';
    g.add(part(ball(32), std(tint(color, rnd, 0.02, 0.05, 0.05), citrus ? 0.8 : 0.3), [0, 0.56, 0], [0, 0, 0], [0.62, 0.56, 0.62]));
    if (citrus) {
      g.add(part(ball(10), std(0x6b8e23, 0.6), [0, 1.1, 0], [0, 0, 0], [0.07, 0.04, 0.07]));
    } else {
      g.add(part(new THREE.CylinderGeometry(0.025, 0.03, 0.22, 8), std(0x5b3a1a, 0.7), [0, 1.08, 0]));
      g.add(part(ball(12), std(0x43a047, 0.5), [0.14, 1.1, 0], [0, 0, 0.45], [0.2, 0.03, 0.1]));
    }
  }
  return g;
}

function dairy({ rnd, color }) {
  const wedgeAngle = Math.PI * 0.42;
  const shape = new THREE.Shape();
  shape.moveTo(0, 0);
  shape.absarc(0, 0, 1.4, 0, wedgeAngle, false);
  shape.lineTo(0, 0);
  const geo = new THREE.ExtrudeGeometry(shape, {
    depth: 0.55, bevelEnabled: true, bevelThickness: 0.03, bevelSize: 0.03, bevelSegments: 2, curveSegments: 24,
  });
  geo.rotateX(-Math.PI / 2); // extrusion becomes height; shape y becomes -z

  const g = new THREE.Group();
  g.add(part(geo, std(color, 0.4), [0, 0.03, 0]));
  const hole = std(shade(color, 0.7), 0.6);
  for (let i = 0; i < 4; i++) {
    const r = 0.5 + rnd() * 0.7;
    const a = 0.2 + rnd() * (wedgeAngle - 0.4);
    g.add(part(ball(10), hole, [Math.cos(a) * r, 0.61, -Math.sin(a) * r], [0, 0, 0], [0.09, 0.015, 0.09]));
  }
  return g;
}

function sweet({ rnd, color }) {
  const g = new THREE.Group();
  g.add(part(new THREE.TorusGeometry(0.62, 0.3, 24, 48), std(0xd9a066, 0.6), [0, 0.3, 0], [Math.PI / 2, 0, 0]));
  g.add(part(new THREE.TorusGeometry(0.62, 0.31, 24, 48), std(color, 0.3), [0, 0.5, 0], [Math.PI / 2, 0, 0], [1, 1, 0.5]));
  const colors = [0xffffff, 0xffeb3b, 0x4fc3f7, 0x81c784, 0xff7043];
  const bit = new THREE.BoxGeometry(0.1, 0.025, 0.025);
  for (let i = 0; i < 18; i++) {
    const a = rnd() * TAU;
    const d = (rnd() - 0.5) * 0.4;
    const r = 0.62 + d;
    const y = 0.5 + 0.155 * Math.sqrt(Math.max(0, 1 - (d / 0.31) ** 2)) + 0.012;
    g.add(part(bit, std(colors[Math.floor(rnd() * colors.length)], 0.5), [Math.cos(a) * r, y, Math.sin(a) * r], [0, rnd() * TAU, 0]));
  }
  return g;
}

function other({ color }) {
  const g = new THREE.Group();
  g.add(part(dome(40), std(color, 0.7), [0, 0, 0], [0, 0, 0], [0.95, 0.55, 0.95]));
  g.add(part(ball(16), std(lighten(color, 0.12), 0.6), [0, 0.52, 0], [0, 0, 0], [0.3, 0.12, 0.3]));
  return g;
}

/* ------------------------------------------------- restaurant-style dishes */

/** Bun, patty, cheese, tomato, lettuce, sesame bun: `color` is the bun. */
function burger({ rnd, color }) {
  const g = new THREE.Group();
  const bun = std(tint(color, rnd, 0.02, 0.05, 0.05), 0.55);
  g.add(part(cyl(0.88, 0.8, 0.22, 40), bun, [0, 0.11, 0]));                         // bottom bun
  g.add(part(cyl(0.93, 0.91, 0.2, 40), std(0x4a2a1c, 0.85), [0, 0.32, 0]));         // patty
  g.add(part(new THREE.BoxGeometry(1.5, 0.04, 1.5), std(0xffc72c, 0.4),              // cheese, corners overhanging
    [0, 0.44, 0], [0, Math.PI / 4 + 0.12, 0]));
  g.add(part(cyl(0.72, 0.72, 0.07, 32), std(0xe0392d, 0.35), [0.1, 0.51, 0.04]));    // tomato
  const leaf = std(0x6bbf4a, 0.55, { side: THREE.DoubleSide });
  g.add(part(cyl(0.8, 0.8, 0.04, 32), leaf, [0, 0.56, 0]));
  for (let i = 0; i < 14; i++) {                                                     // ruffled lettuce edge
    const a = (i / 14) * TAU + rnd() * 0.2;
    g.add(part(ball(10), leaf, [Math.cos(a) * 0.86, 0.58 + (rnd() - 0.5) * 0.04, Math.sin(a) * 0.86],
      [rnd() * 0.5, -a, rnd() * 0.5], [0.3, 0.05, 0.22]));
  }
  g.add(part(dome(40), bun, [0, 0.62, 0], [0, 0, 0], [0.95, 0.66, 0.95]));          // top bun
  const seed = std(0xfff1c9, 0.5);
  for (let i = 0; i < 26; i++) {                                                     // sesame seeds
    const t = 0.12 + rnd() * 1.0;
    const p = rnd() * TAU;
    g.add(part(ball(6), seed,
      [Math.sin(t) * Math.cos(p) * 0.955, 0.62 + Math.cos(t) * 0.665, Math.sin(t) * Math.sin(p) * 0.955],
      [0, -p, t * Math.cos(p) * 0.6], [0.07, 0.035, 0.045]));
  }
  return g;
}

/** A sub or sandwich on a long roll; `variant: 'hotdog'` swaps the filling for a sausage and mustard. */
function sandwich({ rnd, color, variant }) {
  const g = new THREE.Group();
  const crust = std(tint(color, rnd, 0.02, 0.05, 0.05), 0.6);
  const roll = new THREE.CapsuleGeometry(0.3, 1.35, 8, 20);
  const half = (y, tilt, sy) => part(roll, crust, [0, y, 0], [tilt, 0, Math.PI / 2], [sy, 1, 1.06]);

  if (variant === 'hotdog') {
    g.add(half(0.14, 0, 0.5));
    for (const side of [-1, 1]) {
      g.add(part(roll, crust, [0, 0.3, side * 0.24], [side * 0.28, 0, Math.PI / 2], [0.5, 1, 0.5]));
    }
    g.add(part(new THREE.CapsuleGeometry(0.2, 1.65, 8, 18), std(0xb5502f, 0.45), [0, 0.38, 0], [0, 0, Math.PI / 2]));
    const mustard = std(0xf4c20d, 0.4);
    for (let i = 0; i < 16; i++) {
      g.add(part(ball(8), mustard, [-0.78 + i * 0.104, 0.6, i % 2 ? 0.07 : -0.07], [0, 0, 0], [0.065, 0.04, 0.065]));
    }
    return g;
  }

  g.add(half(0.15, 0, 0.55));
  g.add(half(0.56, -0.14, 0.55));
  const leaf = std(0x6bbf4a, 0.55, { side: THREE.DoubleSide });
  const ham = std(0xe9a2a2, 0.55);
  const cheese = std(0xffc72c, 0.4);
  const tomato = std(0xe0392d, 0.35);
  for (let i = 0; i < 9; i++) {
    g.add(part(ball(10), leaf, [-0.82 + i * 0.205, 0.37 + rnd() * 0.05, 0.12 + (rnd() - 0.5) * 0.12],
      [rnd() * 0.4, 0, rnd() * 0.4], [0.24, 0.05, 0.2]));
  }
  for (let i = 0; i < 4; i++) {
    g.add(part(cyl(0.2, 0.2, 0.04, 20), tomato, [-0.6 + i * 0.4, 0.38, 0.02], [0.15, 0, (rnd() - 0.5) * 0.4]));
  }
  for (let i = 0; i < 3; i++) {
    g.add(part(ball(12), ham, [-0.55 + i * 0.55, 0.33, -0.04], [0, rnd(), 0.1], [0.4, 0.04, 0.26]));
  }
  g.add(part(new THREE.BoxGeometry(1.5, 0.025, 0.3), cheese, [0, 0.31, 0.1], [0.12, 0, 0]));
  return g;
}

/** A burrito / wrap / taco, cut in half and stood up in foil so the filling shows. `color` is the tortilla. */
function wrap({ rnd, color }) {
  const g = new THREE.Group();
  const skin = std(tint(color, rnd, 0.02, 0.05, 0.05), 0.75);
  const foil = std(0xd6d9de, 0.35, { metalness: 0.3 });
  const filling = [0xf4eddc, 0x4a2c20, 0x6bbf4a, 0xe0392d, 0x8a4a2c, 0xffc72c];
  [[-0.36, 0.95, 0.06], [0.36, 0.8, -0.08]].forEach(([x, h, lean], k) => {
    const half = new THREE.Group();
    half.add(part(cyl(0.32, 0.32, h, 32), skin, [0, h / 2, 0]));
    half.add(part(cyl(0.345, 0.345, h * 0.5, 32), foil, [0, h * 0.25, 0]));                // foil around the lower half
    half.add(part(cyl(0.345, 0.38, 0.06, 32), foil, [0, h * 0.5 + 0.02, 0]));               // foil lip
    half.add(part(cyl(0.255, 0.255, 0.02, 28), std(0xf4eddc, 0.8), [0, h + 0.005, 0]));     // cut face
    for (let i = 0; i < 7; i++) {                                                          // the filling
      const a = (i / 7) * TAU + rnd() * 0.6 + k;
      const r = 0.05 + rnd() * 0.15;
      half.add(part(ball(10), std(filling[(i + k) % filling.length], 0.6),
        [Math.cos(a) * r, h + 0.02, Math.sin(a) * r], [0, 0, 0], [0.1, 0.045, 0.1]));
    }
    half.position.x = x;
    half.rotation.z = lean;
    g.add(half);
  });
  return g;
}

/** A pizza slice with crust. `color` is the cheese; `variant: 'plain'` has basil instead of pepperoni. */
function pizza({ rnd, color, variant }) {
  const angle = Math.PI * 0.3;
  const wedge = (radius, inset) => {
    const s = new THREE.Shape();
    s.moveTo(inset * 0.6, 0);
    s.absarc(0, 0, radius, inset, angle - inset, false);
    s.lineTo(inset * 0.6, 0);
    return s;
  };
  const dough = new THREE.ExtrudeGeometry(wedge(1.5, 0), { depth: 0.1, bevelEnabled: false, curveSegments: 28 });
  const topping = new THREE.ExtrudeGeometry(wedge(1.4, 0.03), { depth: 0.05, bevelEnabled: false, curveSegments: 28 });
  dough.rotateX(-Math.PI / 2);
  topping.rotateX(-Math.PI / 2);

  const g = new THREE.Group();
  g.add(part(dough, std(0xe3b36a, 0.8)));
  g.add(part(topping, std(color, 0.35), [0, 0.1, 0]));
  g.add(part(new THREE.TorusGeometry(1.46, 0.12, 10, 32, angle), std(0xc98b3f, 0.75), [0, 0.1, 0], [-Math.PI / 2, 0, 0]));
  const place = (radius, a, y) => [Math.cos(a) * radius, y, -Math.sin(a) * radius];
  if (variant === 'plain') {
    const basil = std(0x2f8f3a, 0.55);
    for (let i = 0; i < 4; i++) {
      g.add(part(ball(10), basil, place(0.45 + i * 0.25, angle * (0.3 + rnd() * 0.4), 0.17), [0, rnd() * TAU, 0], [0.13, 0.015, 0.08]));
    }
  } else {
    const pep = std(0xa8272b, 0.45);
    for (let i = 0; i < 4; i++) {
      g.add(part(cyl(0.17, 0.17, 0.04, 20), std(tint(new THREE.Color(0xa8272b), rnd, 0.02, 0.1, 0.1), 0.45),
        place(0.5 + i * 0.24, angle * (0.3 + rnd() * 0.4), 0.17)));
    }
    g.add(part(ball(8), pep, place(1.2, angle * 0.5, 0.17), [0, 0, 0], [0.04, 0.02, 0.04]));
  }
  return g;
}

/** A white bowl of soup. `color` is the broth; `variant: 'noodle'` floats noodles in it. */
function soup({ rnd, color, variant }) {
  const g = new THREE.Group();
  const profile = [
    [0, 0], [0.34, 0], [0.4, 0.03], [0.62, 0.17], [0.85, 0.4], [0.97, 0.62], [1.0, 0.66], [0.96, 0.67],
    [0.93, 0.62], [0.8, 0.4], [0.58, 0.2], [0.34, 0.08], [0, 0.06],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(part(new THREE.LatheGeometry(profile, 48), std(0xf4efe4, 0.35, { side: THREE.DoubleSide })));
  g.add(part(new THREE.TorusGeometry(0.95, 0.024, 8, 48), std(0xb9533a, 0.5), [0, 0.58, 0], [Math.PI / 2, 0, 0]));   // bowl stripe
  g.add(part(cyl(0.86, 0.86, 0.02, 40), std(color, 0.25), [0, 0.5, 0]));                                          // broth
  g.add(part(cyl(0.5, 0.5, 0.005, 32), std(lighten(color, 0.12), 0.25), [0, 0.512, 0]));

  const carrot = std(0xf08a24, 0.5);
  const potato = std(0xf0dd9a, 0.6);
  const pea = std(0x5fae3f, 0.5);
  const spot = (reach) => {
    const a = rnd() * TAU;
    const r = Math.sqrt(rnd()) * reach;
    return [Math.cos(a) * r, 0.53, Math.sin(a) * r];
  };
  if (variant === 'noodle') {
    const noodle = std(0xf1d58a, 0.5);
    for (let i = 0; i < 9; i++) {
      g.add(part(new THREE.TorusGeometry(0.13 + rnd() * 0.07, 0.03, 6, 14, Math.PI * (1.2 + rnd() * 0.7)), noodle,
        spot(0.6), [Math.PI / 2 + (rnd() - 0.5) * 0.3, 0, rnd() * TAU]));
    }
  }
  const cube = new THREE.BoxGeometry(0.1, 0.1, 0.1);
  for (let i = 0; i < 7; i++) g.add(part(cube, carrot, spot(0.65), [rnd(), rnd() * TAU, rnd()]));
  for (let i = 0; i < 5; i++) g.add(part(cube, potato, spot(0.65), [rnd(), rnd() * TAU, rnd()], [1.3, 1.3, 1.3]));
  for (let i = 0; i < 9; i++) g.add(part(ball(8), pea, spot(0.7), [0, 0, 0], [0.05, 0.05, 0.05]));
  return g;
}

/** A cup with a lid. Cold drinks are a clear cup of colored liquid with a straw; `variant: 'hot'` is a paper cup with a sleeve. */
function drink({ rnd, color, variant }) {
  const g = new THREE.Group();
  const lid = std(variant === 'hot' ? 0x3d3d40 : 0xf2f2f2, 0.5);
  if (variant === 'hot') {
    g.add(part(cyl(0.58, 0.42, 1.05, 40), std(0xf8f5ee, 0.8), [0, 0.525, 0]));
    g.add(part(cyl(0.535, 0.475, 0.42, 40), std(color, 0.85), [0, 0.5, 0]));       // sleeve
    g.add(part(cyl(0.63, 0.6, 0.09, 40), lid, [0, 1.08, 0]));
    g.add(part(cyl(0.5, 0.56, 0.1, 40), lid, [0, 1.17, 0]));
    g.add(part(cyl(0.07, 0.07, 0.025, 12), std(0x1c1c1e, 0.6), [0.28, 1.225, 0]));   // sip hole
    return g;
  }
  const glass = std(0xffffff, 0.15, { transparent: true, opacity: 0.3, depthWrite: false });
  g.add(part(cyl(0.58, 0.45, 1.0, 40), glass, [0, 0.5, 0]));
  g.add(part(cyl(0.55, 0.43, 0.78, 40), std(color, 0.25), [0, 0.43, 0]));            // the drink
  const ice = std(0xeaf6ff, 0.2, { transparent: true, opacity: 0.55 });
  for (let i = 0; i < 4; i++) {
    g.add(part(new THREE.BoxGeometry(0.2, 0.2, 0.2), ice, [(rnd() - 0.5) * 0.5, 0.78 + rnd() * 0.04, (rnd() - 0.5) * 0.5], [rnd(), rnd(), rnd()]));
  }
  g.add(part(cyl(0.62, 0.6, 0.07, 40), lid, [0, 1.03, 0]));
  g.add(part(dome(36), std(0xf2f2f2, 0.2, { transparent: true, opacity: 0.5, depthWrite: false }), [0, 1.06, 0], [0, 0, 0], [0.55, 0.2, 0.55]));
  g.add(part(cyl(0.04, 0.04, 1.3, 10), std(0xe53935, 0.45), [0.12, 1.2, 0], [0, 0, -0.16]));  // straw
  return g;
}

const BUILDERS = {
  meat, fish, egg, rice, pasta, bread, veggie, salad, root, fruit, dairy, legume, sweet,
  burger, sandwich, wrap, pizza, soup, drink, other,
};

const SERVING = Object.fromEntries(PRESETS.map((p) => [p.id, p.serving]));

/** True when the food has its own everyday model, which draws the amount itself (so the plate need not shrink it). */
export const hasAmountModel = (item) => Object.hasOwn(PRESET_MODELS, item.variant ?? '');

/** Footprint radius of a model, measured the way the plate lays foods out. */
function footprint(wrapper, { tall = false } = {}) {
  wrapper.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(wrapper);
  const size = box.getSize(new THREE.Vector3());
  const flat = 0.5 * (0.6 * Math.max(size.x, size.z) + 0.4 * Math.hypot(size.x, size.z));
  // The everyday models count height too, so a tall glass or can does not tower over the plate.
  return { box, radius: tall ? Math.max(flat, 0.5 * size.y) : flat };
}

const dispose = (root) => root.traverse((o) => {
  o.geometry?.dispose();
  for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) m.dispose();
});

// Flat foods look lost on a plate at the same footprint as a bowl, so they are drawn a little larger.
const FLAT_BOOST = { tortilla: 1.3, cheddar: 1.1, bacon: 1.1, bread: 1.1 };

const refRadius = new Map(); // model id -> footprint radius at the usual serving, so amounts compare with each other

/**
 * Builds one food model, centred on the origin, resting on y = 0.
 * A category model is normalised to a footprint radius of ~1. An everyday food keeps its true proportions:
 * its usual serving has radius ~1, and more or less food is drawn bigger or smaller, within limits
 * (a count, fill level or number of sticks always shows the exact amount).
 */
export function buildFood(item) {
  const meta = CATEGORY_META[item.category] ?? CATEGORY_META.other;
  const seedText = `${item.seed}|${item.name}`;
  const rnd = mulberry32(seedFrom(seedText));
  const color = new THREE.Color(item.color || meta.color);

  const wrapper = new THREE.Group();
  let scale;
  if (hasAmountModel(item)) {
    const id = item.variant;
    const build = (grams) => PRESET_MODELS[id]({ rnd: mulberry32(seedFrom(seedText)), color, grams, ref: SERVING[id], id });
    if (!refRadius.has(id)) {
      const reference = new THREE.Group();
      reference.add(build(SERVING[id]));
      refRadius.set(id, footprint(reference, { tall: true }).radius);
      dispose(reference);
    }
    const grams = Number.isFinite(item.grams) && item.grams > 0 ? item.grams : SERVING[id];
    wrapper.add(build(grams));
    const { radius } = footprint(wrapper, { tall: true });
    const boost = FLAT_BOOST[id] ?? 1;
    scale = 1 / refRadius.get(id);
    const relative = radius * scale; // 1 = the usual serving
    if (relative > 1.35) scale *= 1.35 / relative;
    else if (relative < 0.6) scale *= 0.6 / relative;
    scale *= boost;
  } else {
    wrapper.add((BUILDERS[item.category] ?? other)({ rnd, color, variant: item.variant }));
    scale = 1 / footprint(wrapper).radius;
  }

  const model = wrapper.children[0];
  const { box } = footprint(wrapper);
  const center = box.getCenter(new THREE.Vector3());
  model.position.set(-center.x, -box.min.y, -center.z);
  wrapper.scale.setScalar(scale);
  wrapper.rotation.y = rnd() * TAU;
  return wrapper;
}

