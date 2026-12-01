import * as THREE from 'three';
import { CATEGORY_META } from './foods.js';

// Procedural food models. Every food is built from primitive shapes (no model files to
// download), tinted by the food's color, and normalised to a footprint radius of ~1.

const TAU = Math.PI * 2;

/* ------------------------------------------------------------------ helpers */

function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function seedFrom(text) {
  let h = 2166136261;
  for (const ch of text) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

const std = (color, roughness = 0.65, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });

function part(geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(...pos);
  mesh.rotation.set(...rot);
  mesh.scale.set(...scl);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

const tint = (c, rnd, h = 0.02, s = 0.06, l = 0.06) =>
  c.clone().offsetHSL((rnd() - 0.5) * h, (rnd() - 0.5) * s, (rnd() - 0.5) * l);
const shade = (c, k) => c.clone().multiplyScalar(k);
const lighten = (c, t) => c.clone().lerp(new THREE.Color(0xffffff), t);
const ball = (seg = 24) => new THREE.SphereGeometry(1, seg, Math.max(8, Math.round(seg * 0.6)));
const dome = (seg = 32) => new THREE.SphereGeometry(1, seg, 16, 0, TAU, 0, Math.PI / 2);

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
  const shape = new THREE.Shape();
  shape.moveTo(-0.62, -0.75);
  shape.lineTo(0.62, -0.75);
  shape.lineTo(0.62, 0.05);
  shape.bezierCurveTo(0.98, 0.1, 0.98, 0.88, 0.4, 0.88);
  shape.lineTo(-0.4, 0.88);
  shape.bezierCurveTo(-0.98, 0.88, -0.98, 0.1, -0.62, 0.05);
  shape.lineTo(-0.62, -0.75);

  const bevel = { bevelEnabled: true, bevelThickness: 0.04, bevelSize: 0.04, bevelSegments: 3, curveSegments: 16 };
  const crustGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.14, ...bevel });
  const crumbGeo = new THREE.ExtrudeGeometry(shape, { depth: 0.17, ...bevel });
  crustGeo.rotateX(-Math.PI / 2);
  crumbGeo.rotateX(-Math.PI / 2);
  const crustMat = std(shade(color, 0.85), 0.7);
  const crumbMat = std(lighten(color, 0.62), 0.9);

  const g = new THREE.Group();
  const slice = (y, yaw, dx) => {
    const s = new THREE.Group();
    s.add(part(crustGeo, crustMat));
    // Crumb is the same outline, shrunk toward the slice centre so a crust border shows.
    s.add(part(crumbGeo, crumbMat, [0, 0, -0.009], [0, 0, 0], [0.86, 1, 0.86]));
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

const BUILDERS = { meat, fish, egg, rice, pasta, bread, veggie, salad, root, fruit, dairy, legume, sweet, other };

/** Builds one food model, centred on the origin, resting on y = 0, with a footprint radius of ~1. */
export function buildFood(item) {
  const meta = CATEGORY_META[item.category] ?? CATEGORY_META.other;
  const rnd = mulberry32(seedFrom(`${item.seed}|${item.name}`));
  const color = new THREE.Color(item.color || meta.color);
  const model = (BUILDERS[item.category] ?? other)({ rnd, color, variant: item.variant });

  const wrapper = new THREE.Group();
  wrapper.add(model);
  wrapper.updateMatrixWorld(true);
  const box = new THREE.Box3().setFromObject(wrapper);
  const size = box.getSize(new THREE.Vector3());
  const center = box.getCenter(new THREE.Vector3());
  model.position.set(-center.x, -box.min.y, -center.z);
  const radius = 0.5 * (0.6 * Math.max(size.x, size.z) + 0.4 * Math.hypot(size.x, size.z));
  wrapper.scale.setScalar(1 / radius);
  wrapper.rotation.y = rnd() * TAU;
  return wrapper;
}

