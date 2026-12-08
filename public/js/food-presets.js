import * as THREE from 'three';
import { UNITS } from './foods.js';
import { VESSEL_MODELS } from './food-vessels.js';
import {
  TAU, ball, breadSliceMaker, cyl, deform, dome, instanced, lighten, measure, part, pieceList, shade, spiral, std, tint,
} from './food-kit.js';

// One 3D model for each of the built-in everyday foods, drawn with the amount that is actually on the plate.
// A model is a function ({ rnd, color, grams, ref, id }) -> Group, where `ref` is the usual serving in grams.
// The unit people count each food in decides what the amount shows as:
//   counted foods   the exact number of pieces (2 slices of bread, 3 strips of bacon, 12 strawberries)
//   spoon foods     a real tablespoon amount (butter is cut off a stick: 1 tbsp = 1/8 of it)
//   cup foods       how full a fixed-size bowl or glass is (see food-vessels.js)
//   weighed foods   the size of the cut, in proportion to its weight
// Sizes are in rough inches; the plate scales each food so the usual serving fits its place.

const pieces = (id, grams) => measure(UNITS[id], grams).piece;

/* --------------------------------------------------------- meat and fish */

function chicken({ rnd, color, grams }) {
  const k = Math.cbrt(grams / 142);
  const g = new THREE.Group();
  const inside = std(lighten(color, 0.2), 0.55);
  const seared = std(new THREE.Color(0x8c5524).lerp(color, 0.12), 0.5);
  // A plump breast: pale where it is cooked through, browned on top, tapering to one end.
  g.add(part(ball(40), inside, [0, 0.55 * k, 0], [0, 0, 0], [2.45 * k, 0.55 * k, 1.45 * k]));
  g.add(part(ball(30), inside, [2.15 * k, 0.36 * k, 0.1 * k], [0, 0.2, 0], [1.5 * k, 0.36 * k, 0.8 * k]));
  g.add(part(ball(40), seared, [0, 0.68 * k, 0], [0, 0, 0], [2.4 * k, 0.5 * k, 1.38 * k]));
  g.add(part(ball(30), seared, [2.15 * k, 0.44 * k, 0.1 * k], [0, 0.2, 0], [1.45 * k, 0.3 * k, 0.74 * k]));
  g.add(part(ball(30), std(new THREE.Color(0x7a4a1f).lerp(color, 0.1), 0.5), [-0.2 * k, 0.45 * k, -1.2 * k], [0, 0.25, 0], [1.9 * k, 0.4 * k, 0.6 * k]));
  const mark = std(0x24120a, 0.6);
  for (let j = 0; j < 5; j++) {
    const x = (-1.3 + j * 0.65) * k;
    const reach = Math.sqrt(Math.max(0.05, 1 - (x / (2.4 * k)) ** 2));
    const top = 0.68 * k + 0.5 * k * reach * 0.985;
    g.add(part(new THREE.BoxGeometry(0.12 * k, 0.05 * k, 1.3 * k * reach), mark, [x, top, 0], [0, 0.55, 0]));
  }
  const herb = std(0x3f8f3a, 0.6);
  for (let i = 0; i < 4; i++) g.add(part(ball(8), herb, [(rnd() - 0.5) * 2.0 * k, 1.1 * k, (rnd() - 0.5) * 0.8 * k], [0, 0, 0], [0.09 * k, 0.04 * k, 0.07 * k]));
  return g;
}
function steak({ color, grams }) {
  const k = Math.cbrt(grams / 170);
  const w = 5.4 * k;
  const d = 3.3 * k;
  const r = 0.95 * k;
  const s = new THREE.Shape();
  s.moveTo(-w / 2 + r, -d / 2);
  s.lineTo(w / 2 - r, -d / 2);
  s.absarc(w / 2 - r, -d / 2 + r, r, -Math.PI / 2, 0, false);
  s.lineTo(w / 2, d / 2 - r);
  s.absarc(w / 2 - r, d / 2 - r, r, 0, Math.PI / 2, false);
  s.lineTo(-w / 2 + r, d / 2);
  s.absarc(-w / 2 + r, d / 2 - r, r, Math.PI / 2, Math.PI, false);
  s.lineTo(-w / 2, -d / 2 + r);
  s.absarc(-w / 2 + r, -d / 2 + r, r, Math.PI, Math.PI * 1.5, false);
  const geo = new THREE.ExtrudeGeometry(s, {
    depth: 0.75 * k, bevelEnabled: true, bevelThickness: 0.3 * k, bevelSize: 0.3 * k, bevelSegments: 5, curveSegments: 14,
  });
  geo.rotateX(-Math.PI / 2);
  geo.translate(0, 0.3 * k, 0);
  const top = 1.05 * k + 0.3 * k;
  const g = new THREE.Group();
  g.add(part(geo, [std(shade(color, 0.66), 0.55), std(shade(color, 0.9), 0.6)]));
  // The strip of white fat down one edge.
  g.add(part(new THREE.BoxGeometry(w * 0.86, 0.95 * k, 0.34 * k), std(0xf0dcc4, 0.55), [0, 0.68 * k, -(d / 2 + 0.22 * k)]));
  const sear = std(0x2a140a, 0.7);
  for (let j = -2; j <= 2; j++) {
    for (const yaw of [0.62, -0.62]) {
      g.add(part(new THREE.BoxGeometry(0.1 * k, 0.03 * k, 2.1 * k), sear, [j * 0.9 * k + (yaw > 0 ? 0 : 0.45 * k), top + 0.01, 0], [0, yaw, 0]));
    }
  }
  return g;
}

function salmon({ color, grams }) {
  const k = Math.cbrt(grams / 142);
  const g = new THREE.Group();
  g.add(part(ball(36), std(0x8793a1, 0.3, { metalness: 0.25 }), [0, 0.13 * k, 0], [0, 0, 0], [2.75 * k, 0.15 * k, 1.05 * k]));
  g.add(part(ball(40), std(shade(color, 0.92), 0.4), [0, 0.42 * k, 0], [0, 0, 0], [2.7 * k, 0.46 * k, 1.0 * k]));
  g.add(part(ball(40), std(color, 0.34), [0.1 * k, 0.56 * k, 0.04 * k], [0, 0, 0], [2.35 * k, 0.34 * k, 0.8 * k]));
  g.add(part(ball(24), std(shade(color, 0.96), 0.4), [2.65 * k, 0.27 * k, 0], [0, 0, 0], [1.05 * k, 0.22 * k, 0.55 * k]));
  const fat = std(0xfff0e4, 0.5);
  for (let i = 0; i < 6; i++) {
    const x = (-1.6 + i * 0.62) * k;
    const reach = Math.sqrt(Math.max(0.04, 1 - ((x - 0.1 * k) / (2.35 * k)) ** 2));
    const y = 0.56 * k + 0.34 * k * reach * 0.93;
    g.add(part(ball(8), fat, [x, y, 0.04 * k], [0, 0.35, 0], [0.065 * k, 0.04 * k, 0.74 * k * reach]));
  }
  return g;
}

function shrimp({ rnd, color, grams }) {
  const n = Math.round(Math.min(18, Math.max(2, grams / 8)));
  const g = new THREE.Group();
  const shell = std(shade(color, 0.92), 0.4);
  const belly = std(lighten(color, 0.35), 0.45);
  const tail = std(0xd8582f, 0.45);
  for (let i = 0; i < n; i++) {
    const s = new THREE.Group();
    s.add(part(new THREE.TorusGeometry(0.62, 0.2, 10, 24, Math.PI * 1.45), shell, [0, 0.2, 0], [Math.PI / 2, 0, 0], [1, 1, 0.9]));
    s.add(part(new THREE.TorusGeometry(0.62, 0.075, 6, 24, Math.PI * 1.35), belly, [0, 0.1, 0], [Math.PI / 2, 0, 0], [0.92, 0.92, 1]));
    s.add(part(ball(10), shell, [0.62, 0.2, 0], [0, 0, 0], [0.22, 0.2, 0.18]));
    const end = Math.PI * 1.45;
    s.add(part(ball(10), tail, [Math.cos(end) * 0.62 - 0.1, 0.18, -Math.sin(end) * 0.62 - 0.12], [0, 0.5, 0], [0.3, 0.035, 0.17]));
    const [x, z] = spiral(i, 1.05);
    s.position.set(x, Math.floor(i / 8) * 0.3, z);
    s.rotation.y = rnd() * TAU;
    g.add(s);
  }
  return g;
}

function tuna({ rnd, color, grams }) {
  const g = new THREE.Group();
  const silver = std(0xc9ccd1, 0.32, { metalness: 0.6, side: THREE.DoubleSide });
  const R = 1.6;
  const H = 1.0;
  const pts = [[0, 0], [R, 0], [R + 0.05, 0.06], [R + 0.05, H], [R - 0.05, H], [R - 0.05, 0.1], [0, 0.1]].map(([x, y]) => new THREE.Vector2(x, y));
  g.add(part(new THREE.LatheGeometry(pts, 44), silver));
  const f = grams / 140; // a small can holds about 140 g
  const level = 0.1 + Math.min(1, f) * (H - 0.14);
  const heap = 0.25 + 0.5 * Math.max(0, f - 1) + 0.14 * Math.min(1, f);
  const a = R - 0.1;
  g.add(part(dome(36), std(shade(color, 0.8), 0.75), [0, level - 0.02, 0], [0, 0, 0], [a, heap, a]));
  const count = Math.round(40 + 70 * Math.min(2.5, f));
  g.add(instanced(ball(6), std(0xffffff, 0.7), count, (i, o) => {
    const r = Math.sqrt(rnd()) * a * 0.95;
    const t = rnd() * TAU;
    o.pos.set(Math.cos(t) * r, level - 0.02 + heap * Math.sqrt(Math.max(0, 1 - (r / a) ** 2)) + 0.03, Math.sin(t) * r);
    o.rot.set(rnd() * 2, rnd() * TAU, rnd() * 2);
    const j = 0.7 + rnd() * 0.7;
    o.scl.set(0.3 * j, 0.1 * j, 0.2 * j);
    o.color.copy(tint(color, rnd, 0.03, 0.1, 0.14));
  }));
  // The lid, peeled back.
  g.add(part(cyl(R * 0.98, R * 0.98, 0.04, 40), std(0x9aa1a9, 0.4, { metalness: 0.45 }), [0, 1.35, -R - 0.35], [1.05, 0, 0]));
  g.add(part(new THREE.TorusGeometry(0.28, 0.05, 6, 16), silver, [0, 1.3, -R * 0.35 - 0.15], [Math.PI / 2 - 0.4, 0, 0]));
  return g;
}

function tofu({ rnd, color, grams }) {
  const n = Math.round(Math.min(30, Math.max(1, grams / 16)));
  const g = new THREE.Group();
  const mat = std(shade(color, 0.8), 0.55);
  const cube = new THREE.BoxGeometry(0.92, 0.92, 0.92);
  const perLayer = Math.max(1, Math.min(9, Math.ceil(n / 2)));
  for (let i = 0; i < n; i++) {
    const layer = Math.floor(i / perLayer);
    const idx = i % perLayer;
    const [x, z] = spiral(idx, 1.0);
    const c = part(cube, mat, [x + (rnd() - 0.5) * 0.08, 0.46 + layer * 0.9, z + (rnd() - 0.5) * 0.08], [0, rnd() * 0.5, 0]);
    g.add(c);
  }
  return g;
}

/* ---------------------------------------------------------- counted foods */

function friedEgg(rnd, s) {
  const e = new THREE.Group();
  const white = std(0xfffdf6, 0.28);
  const geo = ball(24);
  e.add(part(geo, white, [0, 0.1 * s, 0], [0, 0, 0], [1.5 * s, 0.1 * s, 1.4 * s]));
  for (let i = 0; i < 7; i++) {
    const a = (i / 7) * TAU + rnd() * 0.4;
    e.add(part(geo, white, [Math.cos(a) * 0.95 * s, 0.09 * s, Math.sin(a) * 0.9 * s], [0, 0, 0],
      [(0.75 + rnd() * 0.25) * s, 0.09 * s, (0.7 + rnd() * 0.25) * s]));
  }
  e.add(part(ball(24), std(0xffb300, 0.2), [0.12 * s, 0.17 * s, 0.05 * s], [0, 0, 0], [0.55 * s, 0.42 * s, 0.55 * s]));
  return e;
}

function eggs({ rnd, grams }) {
  const g = new THREE.Group();
  pieceList(pieces('eggs', grams), 8).forEach((amount, i) => {
    const egg = friedEgg(rnd, Math.cbrt(amount));
    const [x, z] = spiral(i, 2.9);
    egg.position.set(x, 0, z);
    egg.rotation.y = rnd() * TAU;
    g.add(egg);
  });
  return g;
}

function baconStrip(rnd, color, length, phase) {
  const geo = new THREE.BoxGeometry(length, 0.12, 0.85, Math.max(10, Math.round(length * 5)), 1, 6);
  const pos = geo.attributes.position;
  const colors = new Float32Array(pos.count * 3);
  const lean = new THREE.Color(color);
  const fat = new THREE.Color(0xf1d3b4);
  const c = new THREE.Color();
  for (let i = 0; i < pos.count; i++) {
    const x = pos.getX(i);
    const z = pos.getZ(i);
    const band = Math.min(5, Math.max(0, Math.floor((z + 0.425) / (0.85 / 6))));
    const wobble = 0.5 + 0.5 * Math.sin(x * 2.2 + band * 1.7 + phase);
    c.copy(band === 1 || band === 4 ? fat : lean).lerp(band === 1 || band === 4 ? lean : fat, band === 2 || band === 3 ? wobble * 0.25 : wobble * 0.12);
    colors.set([c.r, c.g, c.b], i * 3);
    pos.setY(i, pos.getY(i) + 0.14 * Math.sin(x * 1.5 + phase) + 0.15);
    pos.setZ(i, z + 0.07 * Math.sin(x * 1.1 + phase * 2));
  }
  geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
  geo.computeVertexNormals();
  return part(geo, std(0xffffff, 0.45, { vertexColors: true }));
}

function bacon({ rnd, color, grams }) {
  const g = new THREE.Group();
  const list = pieceList(pieces('bacon', grams), 10);
  list.forEach((amount, i) => {
    const strip = baconStrip(rnd, color, 5.4 * Math.max(0.3, amount), i * 1.9);
    strip.position.set((rnd() - 0.5) * 0.4, 0, (i - (list.length - 1) / 2) * 1.0);
    strip.rotation.y = (rnd() - 0.5) * 0.08;
    g.add(strip);
  });
  return g;
}

function cheddar({ rnd, color, grams }) {
  const g = new THREE.Group();
  pieceList(pieces('cheddar', grams), 12).forEach((amount, i) => {
    const slice = part(new THREE.BoxGeometry(3, 0.13, 3), std(tint(color, rnd, 0.01, 0.04, 0.05), 0.35),
      [i * 0.12, 0.07 + i * 0.135, 0], [0, i * 0.32 + (rnd() - 0.5) * 0.1, 0], [1, 1, Math.max(0.25, amount)]);
    g.add(slice);
  });
  return g;
}

function breadSlices({ color, grams }) {
  const make = breadSliceMaker(color);
  const g = new THREE.Group();
  pieceList(pieces('bread', grams), 10).forEach((amount, i) => {
    const s = make();
    s.position.set(i * 0.08, 0.04 + i * 0.23, 0);
    s.rotation.y = i * 0.5;
    s.scale.x = Math.max(0.35, amount);
    g.add(s);
  });
  return g;
}

function tortilla({ rnd, color, grams }) {
  const g = new THREE.Group();
  const spots = std(0x8a5a2b, 0.85);
  pieceList(pieces('tortilla', grams), 8).forEach((amount, i) => {
    const t = new THREE.Group();
    t.add(part(cyl(1.4, 1.4, 0.06, 48), std(shade(tint(color, rnd, 0.02, 0.05, 0.05), 0.66), 0.85), [0, 0.03, 0]));
    for (let k = 0; k < 16; k++) {
      const r = Math.sqrt(rnd()) * 1.15;
      const a = rnd() * TAU;
      t.add(part(ball(7), spots, [Math.cos(a) * r, 0.065, Math.sin(a) * r], [0, 0, 0], [0.1 + rnd() * 0.12, 0.012, 0.08 + rnd() * 0.1]));
    }
    t.position.set(i * 0.18, i * 0.075, i * 0.08);
    t.rotation.y = rnd() * TAU;
    t.scale.set(Math.sqrt(amount), 1, Math.sqrt(amount));
    g.add(t);
  });
  return g;
}

function bagel({ rnd, color, grams }) {
  const g = new THREE.Group();
  pieceList(pieces('bagel', grams), 6).forEach((amount, i) => {
    const b = new THREE.Group();
    b.add(part(new THREE.TorusGeometry(0.78, 0.38, 24, 48), std(shade(color, 0.95), 0.6), [0, 0.3, 0], [Math.PI / 2, 0, 0], [1, 1, 0.8]));
    b.add(part(new THREE.TorusGeometry(0.78, 0.34, 24, 48), std(shade(color, 0.7), 0.5), [0, 0.38, 0], [Math.PI / 2, 0, 0], [1, 1, 0.55]));
    const [x, z] = spiral(i, 1.9);
    b.position.set(x, 0, z);
    b.rotation.y = rnd() * TAU;
    b.scale.setScalar(Math.cbrt(amount));
    g.add(b);
  });
  return g;
}

function donut({ rnd, color, grams }) {
  const g = new THREE.Group();
  pieceList(pieces('donut', grams), 6).forEach((amount, i) => {
    const d = new THREE.Group();
    d.add(part(new THREE.TorusGeometry(0.72, 0.34, 24, 48), std(0xd9a066, 0.6), [0, 0.34, 0], [Math.PI / 2, 0, 0]));
    d.add(part(new THREE.TorusGeometry(0.72, 0.355, 24, 48), std(color, 0.16), [0, 0.5, 0], [Math.PI / 2, 0, 0], [1, 1, 0.5]));
    const drip = std(color, 0.16);
    for (let k = 0; k < 9; k++) {
      const a = rnd() * TAU;
      const outer = rnd() > 0.45;
      const r = 0.72 + (outer ? 0.33 : -0.33);
      d.add(part(ball(8), drip, [Math.cos(a) * r, 0.42, Math.sin(a) * r], [0, 0, 0], [0.09, 0.14 + rnd() * 0.1, 0.09]));
    }
    const [x, z] = spiral(i, 2.1);
    d.position.set(x, 0, z);
    d.rotation.y = rnd() * TAU;
    d.scale.setScalar(Math.cbrt(amount));
    g.add(d);
  });
  return g;
}

function pizzaSlices({ rnd, color, grams }) {
  const g = new THREE.Group();
  const dough = std(0xe3b36a, 0.8);
  const cheese = std(color, 0.35);
  const crust = std(0xc98b3f, 0.75);
  const list = pieceList(pieces('pizza', grams), 8);
  list.forEach((amount, i) => {
    const angle = Math.PI * 0.3 * Math.max(0.35, amount);
    const wedge = (radius, inset) => {
      const s = new THREE.Shape();
      s.moveTo(inset * 0.6, 0);
      s.absarc(0, 0, radius, inset, angle - inset, false);
      s.lineTo(inset * 0.6, 0);
      return s;
    };
    const base = new THREE.ExtrudeGeometry(wedge(1.5, 0), { depth: 0.1, bevelEnabled: false, curveSegments: 28 });
    const top = new THREE.ExtrudeGeometry(wedge(1.4, 0.03), { depth: 0.05, bevelEnabled: false, curveSegments: 28 });
    base.rotateX(-Math.PI / 2);
    top.rotateX(-Math.PI / 2);
    const slice = new THREE.Group();
    slice.add(part(base, dough));
    slice.add(part(top, cheese, [0, 0.1, 0]));
    slice.add(part(new THREE.TorusGeometry(1.46, 0.12, 10, 32, angle), crust, [0, 0.1, 0], [-Math.PI / 2, 0, 0]));
    const pep = Math.max(2, Math.round(4 * amount));
    for (let k = 0; k < pep; k++) {
      const a = angle * (0.3 + rnd() * 0.4);
      const r = 0.5 + k * (0.8 / pep) * 1.2;
      slice.add(part(cyl(0.17, 0.17, 0.04, 20), std(tint(new THREE.Color(0xa8272b), rnd, 0.02, 0.1, 0.1), 0.45), [Math.cos(a) * r, 0.17, -Math.sin(a) * r]));
    }
    slice.rotation.y = -Math.PI / 2 - angle / 2;
    slice.position.set((i - (list.length - 1) / 2) * 1.5, 0, 0.7);
    g.add(slice);
  });
  return g;
}

/* ------------------------------------------------------------ produce */

function floret(rnd, color) {
  const f = new THREE.Group();
  const bump = new THREE.IcosahedronGeometry(1, 1);
  const crowns = [0, 1, 2].map(() => std(tint(color, rnd, 0.03, 0.1, 0.12), 0.7, { flatShading: true }));
  f.add(part(new THREE.CylinderGeometry(0.11, 0.17, 0.55, 12), std(0x9ccc65, 0.6), [0, 0.275, 0]));
  f.add(part(bump, crowns[0], [0, 0.86, 0], [0, 0, 0], [0.3, 0.26, 0.3]));
  for (let j = 0; j < 8; j++) {
    const a = (j / 8) * TAU + rnd() * 0.3;
    f.add(part(bump, crowns[j % 3], [Math.cos(a) * 0.34, 0.68 + rnd() * 0.08, Math.sin(a) * 0.34], [rnd(), rnd(), rnd()], [0.24, 0.22, 0.24]));
  }
  return f;
}

function broccoli({ rnd, color, grams }) {
  const cups = grams / (UNITS.broccoli.cup ?? 91);
  const n = Math.min(10, Math.max(1, Math.round(cups * 3)));
  const g = new THREE.Group();
  for (let i = 0; i < n; i++) {
    const f = floret(rnd, color);
    const [x, z] = spiral(i, 0.82);
    f.position.set(x, Math.floor(i / 7) * 0.15, z);
    f.scale.setScalar(0.75 + rnd() * 0.3);
    f.rotation.set((rnd() - 0.5) * 0.4, rnd() * TAU, (rnd() - 0.5) * 0.4);
    g.add(f);
  }
  return g;
}

function carrots({ rnd, color, grams }) {
  const g = new THREE.Group();
  const L = 5.6;
  const r0 = 0.5;
  const tip = 0.06;
  const rAt = (t) => r0 + (tip - r0) * t;
  const list = pieceList(pieces('carrots', grams), 8);
  list.forEach((amount, i) => {
    const frac = Math.min(1, amount);
    const len = L * frac;
    const c = new THREE.Group();
    const skin = std(tint(color, rnd, 0.02, 0.06, 0.06), 0.55);
    c.add(part(new THREE.CylinderGeometry(r0, rAt(frac), len, 18), skin, [0, 0, 0], [0, 0, 0]));
    c.add(part(cyl(rAt(frac) * 0.98, rAt(frac) * 0.98, 0.02, 18), std(lighten(color, 0.3), 0.6), [0, -len / 2 - 0.005, 0]));
    c.add(part(cyl(0.14, 0.2, 0.3, 10), std(0x4e8f3a, 0.6), [0, len / 2 + 0.14, 0]));
    for (let k = 1; k <= 5; k++) {
      const t = (k / 6) * frac;
      c.add(part(new THREE.TorusGeometry(rAt(t) * 1.003, 0.014, 6, 24), std(shade(color, 0.8), 0.7), [0, len / 2 - t * L, 0], [Math.PI / 2, 0, 0]));
    }
    c.rotation.z = -Math.PI / 2; // lies along x, crown towards +x
    const holder = new THREE.Group();
    holder.add(c);
    c.position.y = (r0 + rAt(frac)) / 2;
    holder.position.set((rnd() - 0.5) * 0.4, 0, (i - (list.length - 1) / 2) * 1.05);
    holder.rotation.y = (rnd() - 0.5) * 0.12;
    g.add(holder);
  });
  return g;
}

function lumpyPotato({ rnd, color, grams, id, skin, inside, length }) {
  const k = Math.cbrt(grams / (id === 'potato' ? 173 : 130));
  const g = new THREE.Group();
  const geo = deform(new THREE.SphereGeometry(1, 40, 28), (v) => {
    const taper = 1 - 0.38 * Math.abs(v.x) ** 2.2;
    v.y *= taper;
    v.z *= taper;
    const n = Math.sin(v.x * 5 + v.y * 4) * Math.cos(v.z * 5) * 0.04;
    v.multiplyScalar(1 + n);
  });
  const sy = id === 'potato' ? 0.84 : 0.66;
  g.add(part(geo, std(skin, 0.85), [0, sy * k, 0], [0, 0.2, 0], [length * k, sy * k, 0.95 * k * (id === 'potato' ? 1 : 0.9)]));
  // Split open along the top, showing the inside.
  const topY = sy * 2 * k * 0.93;
  g.add(part(ball(24), std(inside, 0.9), [0, topY, 0], [0, 0.2, 0], [length * 0.62 * k, 0.2 * k, 0.3 * k]));
  const fluff = std(lighten(inside, 0.2), 0.95);
  for (let i = 0; i < 7; i++) {
    g.add(part(ball(8), fluff, [(rnd() - 0.5) * length * 0.8 * k, topY + 0.1 * k, (rnd() - 0.5) * 0.28 * k], [0, 0, 0], [0.11 * k, 0.09 * k, 0.1 * k]));
  }
  const eye = std(shade(skin, 0.55), 0.9);
  for (let i = 0; i < 9; i++) {
    const a = rnd() * TAU;
    const x = (rnd() - 0.5) * length * 1.5 * k;
    g.add(part(ball(6), eye, [x, sy * k + Math.sin(a) * sy * k * 0.9, Math.cos(a) * 0.9 * k], [0, 0, 0], [0.06 * k, 0.04 * k, 0.06 * k]));
  }
  return g;
}

const potato = (ctx) => lumpyPotato({ ...ctx, skin: new THREE.Color(0x8a5c35), inside: new THREE.Color(0xfff2c8), length: 1.6 });
const sweetpot = (ctx) => lumpyPotato({ ...ctx, skin: ctx.color, inside: new THREE.Color(0xf59a3a), length: 2.0 });

function apples({ rnd, color, grams }) {
  const g = new THREE.Group();
  const yellow = new THREE.Color(0xe3cf5c);
  pieceList(pieces('apple', grams), 6).forEach((amount, i) => {
    const geo = deform(new THREE.SphereGeometry(1, 40, 30), (v) => {
      const r = Math.hypot(v.x, v.z);
      if (v.y > 0) v.y -= 0.24 * Math.exp(-(r * r) / 0.1);
      else v.y += 0.12 * Math.exp(-(r * r) / 0.16);
      const w = 1 + 0.07 * v.y;
      v.x *= w;
      v.z *= w;
    });
    const colors = new Float32Array(geo.attributes.position.count * 3);
    const c = new THREE.Color();
    for (let k = 0; k < geo.attributes.position.count; k++) {
      const y = geo.attributes.position.getY(k);
      const r = Math.hypot(geo.attributes.position.getX(k), geo.attributes.position.getZ(k));
      c.copy(color).lerp(yellow, Math.min(0.55, (y > 0.3 ? Math.exp(-(r * r) / 0.3) : 0) * 0.6 + Math.max(0, Math.sin(k * 12.9898) * 0.04)));
      colors.set([c.r, c.g, c.b], k * 3);
    }
    geo.setAttribute('color', new THREE.BufferAttribute(colors, 3));
    const a = new THREE.Group();
    a.add(part(geo, std(0xffffff, 0.3, { vertexColors: true }), [0, 0.9, 0], [0, 0, 0], [1.0, 0.9, 1.0]));
    a.add(part(cyl(0.035, 0.045, 0.34, 8), std(0x5b3a1a, 0.7), [0.02, 1.62, 0], [0, 0, 0.12]));
    a.add(part(ball(12), std(0x43a047, 0.5), [0.28, 1.68, 0], [0, 0, 0.5], [0.3, 0.035, 0.14]));
    const [x, z] = spiral(i, 2.2);
    a.position.set(x, 0, z);
    a.rotation.y = rnd() * TAU;
    a.scale.setScalar(Math.cbrt(amount));
    g.add(a);
  });
  return g;
}

const smooth = (a, b, x) => {
  const u = Math.min(1, Math.max(0, (x - a) / (b - a)));
  return u * u * (3 - 2 * u);
};

/**
 * A banana swept along an arc: a thin green-brown stalk at one end that swells into the neck, the long
 * five-ridged yellow body, a taper to a small dark blossom tip at the other end. `arc` is how far it curves.
 */
function bananaGeometry(arc, color) {
  const R = 1.9;
  const N = 56;
  const M = 20;
  const stalk = new THREE.Color(0x76803a);
  const cut = new THREE.Color(0xc9b66c);
  const tip = new THREE.Color(0x3b2a15);
  const yellow = new THREE.Color(color).lerp(new THREE.Color(0xe6b400), 0.3);
  const pos = [];
  const col = [];
  const idx = [];
  const c = new THREE.Color();
  const radius = (t) => 0.115 + 0.25 * smooth(0.13, 0.34, t) + 0.02 * Math.sin(Math.PI * t) - 0.2 * smooth(0.8, 0.96, t) - 0.06 * smooth(0.955, 1, t);
  for (let i = 0; i <= N; i++) {
    const t = i / N;
    const a = (t - 0.5) * arc;
    const rad = radius(t);
    const n = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    const centre = new THREE.Vector3(0, 0, -R).addScaledVector(n, R);
    centre.y = rad + 0.32 * (2 * t - 1) ** 2 * 0.5; // lies on its back, both ends lifted a little
    for (let j = 0; j < M; j++) {
      const phi = (j / M) * TAU;
      const rr = rad * (1 + 0.055 * Math.cos(5 * phi));
      const p = centre.clone().addScaledVector(n, rr * Math.cos(phi));
      p.y += rr * Math.sin(phi);
      pos.push(p.x, p.y, p.z);
      c.copy(stalk).lerp(yellow, smooth(0.1, 0.24, t)).lerp(tip, smooth(0.94, 0.975, t));
      c.multiplyScalar(0.94 + 0.06 * Math.cos(5 * phi));
      col.push(c.r, c.g, c.b);
    }
  }
  for (let i = 0; i < N; i++) {
    for (let j = 0; j < M; j++) {
      const a = i * M + j;
      const b = i * M + ((j + 1) % M);
      idx.push(a, a + M, b, b, a + M, b + M);
    }
  }
  // Flat ends: the cut stalk and the blossom tip.
  for (const [i, colour, flip] of [[0, cut, true], [N, tip, false]]) {
    const t = i / N;
    const a = (t - 0.5) * arc;
    const n = new THREE.Vector3(Math.sin(a), 0, Math.cos(a));
    const centre = new THREE.Vector3(0, 0, -R).addScaledVector(n, R);
    centre.y = radius(t) + 0.32 * (2 * t - 1) ** 2 * 0.5;
    const at = pos.length / 3;
    pos.push(centre.x, centre.y, centre.z);
    col.push(colour.r, colour.g, colour.b);
    for (let j = 0; j < M; j++) {
      const p = i * M + j;
      const q = i * M + ((j + 1) % M);
      idx.push(at, flip ? q : p, flip ? p : q);
    }
  }
  const geo = new THREE.BufferGeometry();
  geo.setAttribute('position', new THREE.Float32BufferAttribute(pos, 3));
  geo.setAttribute('color', new THREE.Float32BufferAttribute(col, 3));
  geo.setIndex(idx);
  geo.computeVertexNormals();
  return geo;
}

function bananas({ rnd, color, grams }) {
  const g = new THREE.Group();
  const list = pieceList(pieces('banana', grams), 6);
  list.forEach((amount, i) => {
    const arc = Math.max(0.6, Math.PI * 0.66 * amount);
    const b = part(bananaGeometry(arc, color), std(0xffffff, 0.45, { vertexColors: true }), [0, 0, (i - (list.length - 1) / 2) * 1.0], [0, (rnd() - 0.5) * 0.15, 0]);
    g.add(b);
  });
  return g;
}
function oranges({ rnd, color, grams }) {
  const g = new THREE.Group();
  const list = pieceList(pieces('orange', grams), 5);
  list.forEach((amount, i) => {
    const o = new THREE.Group();
    const geo = deform(new THREE.SphereGeometry(1, 36, 26), (v) => {
      const n = Math.sin(v.x * 17) * Math.sin(v.y * 19) * Math.sin(v.z * 15) * 0.014;
      v.multiplyScalar(1 + n);
    });
    o.add(part(geo, std(color, 0.78), [0, 0.95, 0], [0, 0, 0], [0.98, 0.93, 0.98]));
    o.add(part(ball(10), std(0x6b8e23, 0.6), [0, 1.86, 0], [0, 0, 0], [0.12, 0.05, 0.12]));
    o.add(part(ball(12), std(0x43a047, 0.5), [0.2, 1.84, 0.1], [0, 0.4, 0.3], [0.28, 0.03, 0.14]));
    const [x, z] = spiral(i, 2.2);
    o.position.set(x, 0, z);
    o.rotation.y = rnd() * TAU;
    o.scale.setScalar(Math.cbrt(amount));
    g.add(o);
  });
  // A half beside it, cut face up, so the segments show.
  const half = new THREE.Group();
  const pith = std(0xfff3d6, 0.6);
  half.add(part(new THREE.SphereGeometry(1, 32, 16, 0, TAU, Math.PI / 2, Math.PI / 2), std(color, 0.78), [0, 0.93, 0], [0, 0, 0], [0.98, 0.93, 0.98]));
  half.add(part(new THREE.TorusGeometry(0.94, 0.035, 8, 40), pith, [0, 0.935, 0], [Math.PI / 2, 0, 0]));
  half.add(part(cyl(0.92, 0.92, 0.02, 40), std(shade(color, 1.08), 0.3), [0, 0.93, 0]));
  for (let i = 0; i < 9; i++) half.add(part(new THREE.BoxGeometry(1.84, 0.012, 0.035), pith, [0, 0.945, 0], [0, (i / 9) * Math.PI, 0]));
  half.add(part(cyl(0.1, 0.1, 0.014, 14), pith, [0, 0.95, 0]));
  half.position.set(-2.15, 0, 0.5);
  half.rotation.y = 0.4;
  g.add(half);
  return g;
}

function avocado({ rnd, color, grams }) {
  const g = new THREE.Group();
  const skin = std(shade(color, 0.5), 0.55);
  const rind = std(0xa8c95a, 0.5);
  const flesh = std(0xe9e17e, 0.4);
  const pit = std(0x6b3f22, 0.3);
  const halfGeo = deform(new THREE.SphereGeometry(1, 32, 16, 0, TAU, Math.PI / 2, Math.PI / 2), (v) => {
    const t = 1 - 0.32 * ((v.z + 1) / 2);
    v.x *= t;
    v.y *= t;
  });
  const list = pieceList(pieces('avocado', grams), 3);
  list.forEach((amount, a) => {
    const s = Math.cbrt(amount);
    for (const side of [-1, 1]) {
      const half = new THREE.Group();
      half.add(part(halfGeo, skin, [0, 0.95, 0], [0, 0, 0], [0.98, 0.95, 1.5]));
      half.add(part(ball(32), rind, [0, 0.955, 0.06], [0, 0, 0], [0.93, 0.012, 1.42]));
      half.add(part(ball(32), flesh, [0, 0.962, 0.1], [0, 0, 0], [0.7, 0.012, 1.1]));
      if (side < 0) half.add(part(ball(24), pit, [0, 1.0, 0.25], [0, 0, 0], [0.5, 0.46, 0.5]));
      half.position.set(side * 1.12 * s, 0, a * 3.3);
      half.scale.setScalar(s);
      half.rotation.y = side * 0.05 + (rnd() - 0.5) * 0.1;
      g.add(half);
    }
  });
  g.position.z = -((list.length - 1) * 3.3) / 2;
  const holder = new THREE.Group();
  holder.add(g);
  return holder;
}

function strawberries({ rnd, color, grams }) {
  const n = Math.round(Math.min(30, Math.max(1, grams / 12)));
  const g = new THREE.Group();
  const prof = [[0, 0], [0.12, 0.05], [0.34, 0.28], [0.52, 0.7], [0.58, 0.98], [0.52, 1.22], [0.3, 1.4], [0, 1.44]].map(([x, y]) => new THREE.Vector2(x, y));
  const geo = new THREE.LatheGeometry(prof, 18);
  const seed = std(0xf6dc7a, 0.5);
  const leaf = std(0x2f7d32, 0.6);
  for (let i = 0; i < n; i++) {
    const b = new THREE.Group();
    b.add(part(geo, std(tint(color, rnd, 0.015, 0.08, 0.08), 0.35)));
    for (let k = 0; k < 12; k++) {
      const y = 0.18 + rnd() * 1.0;
      const t = y / 1.44;
      const r = 0.62 * Math.sin(Math.PI * Math.min(1, t * 0.95 + 0.04)) * 0.97 + 0.02;
      const a = rnd() * TAU;
      b.add(part(ball(4), seed, [Math.cos(a) * r, y, Math.sin(a) * r], [0, 0, 0], [0.022, 0.034, 0.022]));
    }
    for (let k = 0; k < 5; k++) {
      const a = (k / 5) * TAU;
      b.add(part(ball(6), leaf, [Math.cos(a) * 0.25, 1.4, Math.sin(a) * 0.25], [0.2, -a, 0.5], [0.26, 0.03, 0.1]));
    }
    b.add(part(cyl(0.03, 0.04, 0.2, 6), leaf, [0, 1.52, 0]));
    const [x, z] = spiral(i, 0.85);
    const layer = Math.floor(i / 8);
    b.position.set(x, 0.52 + layer * 0.4, z);
    b.rotation.set((rnd() - 0.5) * 2.4 + 1.2, rnd() * TAU, (rnd() - 0.5) * 1.2);
    b.scale.setScalar(0.8);
    g.add(b);
  }
  return g;
}

function grapes({ rnd, color, grams }) {
  const n = Math.round(Math.min(64, Math.max(3, grams / 5)));
  const g = new THREE.Group();
  const r = 0.36;
  const len = 1.6 * Math.cbrt(n) + 0.8;
  g.add(instanced(ball(16), std(0xffffff, 0.2), n, (i, o) => {
    const t = Math.pow(i / Math.max(1, n - 1), 0.85);
    const x = t * len;
    const ring = (0.95 * Math.pow(1 - t, 0.75) + 0.1) * Math.sqrt(Math.min(1, n / 20) + 0.4);
    const a = i * 2.4;
    o.pos.set(x, 0.62 + Math.sin(a) * ring, Math.cos(a) * ring);
    const j = 0.92 + rnd() * 0.16;
    o.scl.setScalar(r * j);
    o.color.copy(tint(color, rnd, 0.02, 0.06, 0.09));
  }));
  const stem = std(0x6b5a2a, 0.8);
  g.add(part(cyl(0.05, 0.07, 1.1, 8), stem, [-0.55, 0.68, 0], [0, 0, Math.PI / 2 + 0.1]));
  g.add(part(cyl(0.03, 0.04, 0.5, 6), stem, [-0.1, 1.05, 0.25], [0.5, 0, Math.PI / 2 - 0.5]));
  return g;
}

function almonds({ rnd, color, grams }) {
  const n = Math.round(Math.min(80, Math.max(4, grams / 1.2)));
  const geo = deform(new THREE.SphereGeometry(1, 12, 10), (v) => {
    const taper = 1 - 0.55 * Math.max(0, v.x);
    v.y *= taper;
    v.z *= taper;
  });
  const g = new THREE.Group();
  const rho = 0.55 + 0.34 * Math.sqrt(n);
  g.add(instanced(geo, std(0xffffff, 0.6), n, (i, o) => {
    const r = Math.sqrt(rnd()) * rho;
    const a = rnd() * TAU;
    const hump = (1 - r / rho) * 0.1 * Math.sqrt(n) * 0.6;
    o.pos.set(Math.cos(a) * r, 0.17 + hump + rnd() * 0.08, Math.sin(a) * r);
    o.rot.set((rnd() - 0.5) * 0.5, rnd() * TAU, (rnd() - 0.5) * 0.5);
    const j = 0.9 + rnd() * 0.2;
    o.scl.set(0.5 * j, 0.25 * j, 0.33 * j);
    o.color.copy(tint(shade(color, 0.85), rnd, 0.02, 0.1, 0.12));
  }));
  return g;
}

function chocolate({ rnd, color, grams }) {
  const g = new THREE.Group();
  const list = pieceList(grams / 10.5, 14);
  const mat = std(color, 0.35);
  const raised = std(shade(color, 1.12), 0.3);
  list.forEach((amount, i) => {
    const col = i % 2;
    const row = Math.floor(i / 2);
    const w = Math.max(0.3, amount);
    const sq = new THREE.Group();
    sq.add(part(new THREE.BoxGeometry(1.08 * w, 0.3, 1.08), mat, [0, 0.15, 0]));
    sq.add(part(new THREE.BoxGeometry(0.78 * w, 0.1, 0.78), raised, [0, 0.33, 0]));
    sq.position.set((col - 0.5) * 1.16 - (w < 1 ? (1 - w) * 0.54 : 0), 0, (row - (Math.ceil(list.length / 2) - 1) / 2) * 1.16);
    sq.rotation.y = (rnd() - 0.5) * 0.04;
    g.add(sq);
  });
  return g;
}

function fries({ rnd, color, grams }) {
  const n = Math.round(Math.min(90, Math.max(6, grams / 5)));
  const g = new THREE.Group();
  const rho = 0.7 + 0.2 * Math.sqrt(n);
  const stick = new THREE.BoxGeometry(0.28, 0.28, 1);
  g.add(instanced(stick, std(0xffffff, 0.6), n, (i, o) => {
    const r = Math.sqrt(rnd()) * rho;
    const a = rnd() * TAU;
    const hump = (1 - r / rho) * 0.12 * Math.sqrt(n);
    o.pos.set(Math.cos(a) * r, 0.2 + hump + rnd() * 0.3, Math.sin(a) * r);
    o.rot.set((rnd() - 0.5) * 0.6, rnd() * TAU, (rnd() - 0.5) * 0.6);
    o.scl.set(1, 1, 2.2 + rnd() * 1.2);
    o.color.copy(tint(shade(color, 0.86), rnd, 0.025, 0.1, 0.2));
  }));
  return g;
}

/* ---------------------------------------------------------- pasta nest */

function pasta({ rnd, color, grams }) {
  const k = Math.cbrt(grams / 210);
  const g = new THREE.Group();
  const rings = 6;
  for (let i = 0; i < rings; i++) {
    g.add(part(new THREE.TorusGeometry((0.9 - i * 0.1) * k, 0.14 * k, 12, 48), std(tint(color, rnd, 0.03, 0.08, 0.08), 0.5),
      [(rnd() - 0.5) * 0.08 * k, (0.14 + i * 0.12) * k, (rnd() - 0.5) * 0.08 * k],
      [Math.PI / 2 + (rnd() - 0.5) * 0.2, 0, (rnd() - 0.5) * 0.2]));
  }
  for (let i = 0; i < 5; i++) { // loose strands
    g.add(part(new THREE.TorusGeometry((0.3 + rnd() * 0.3) * k, 0.07 * k, 8, 20, Math.PI * (0.8 + rnd())), std(color, 0.5),
      [(rnd() - 0.5) * 0.6 * k, (0.1 + rnd() * 0.5) * k, (rnd() - 0.5) * 0.6 * k], [Math.PI / 2 + (rnd() - 0.5) * 0.8, rnd() * 2, rnd() * TAU]));
  }
  g.add(part(ball(24), std(0xc0392b, 0.35), [0, 0.78 * k, 0], [0, 0, 0], [0.5 * k, 0.24 * k, 0.5 * k]));
  g.add(part(ball(12), std(0x2e7d32, 0.5), [0.12 * k, 1.0 * k, 0.02 * k], [0.3, 0.5, 0.4], [0.2 * k, 0.025 * k, 0.12 * k]));
  return g;
}

/* ----------------------------------------------- butter and the spoon foods */

/**
 * Butter, drawn as the stick it comes from. A US stick is 8 tablespoons, 4.75 in long, and the wrapper is
 * marked at every tablespoon. The amount on the plate is cut off the end as bare butter (1 tbsp = 1/8 of the
 * stick, a slab 0.6 in thick); what is left stays in its wrapper. More than a stick means more sticks.
 */
function butter({ color, grams }) {
  // To the nearest quarter tablespoon, so a stick weighed at 113 g (8.07 tbsp) is one stick, not one and a sliver.
  const tbsp = Math.max(0.25, Math.round((grams / (UNITS.butter.tbsp ?? 14)) * 4) / 4);
  const t = 4.75 / 8; // thickness of one tablespoon
  const W = 1.25;
  const g = new THREE.Group();
  const fat = std(shade(color, 0.96), 0.35);
  const paper = std(0xf0ece0, 0.75);
  const line = std(0x4b6f9e, 0.6);
  const sticks = Math.min(3, Math.max(1, Math.ceil(tbsp / 8 - 1e-6)));
  let left = Math.min(tbsp, sticks * 8);
  for (let s = 0; s < sticks; s++) {
    const cut = Math.min(8, left); // tablespoons cut from this stick
    left -= cut;
    const stick = new THREE.Group();
    const keptTbsp = 8 - cut;
    const keptLen = keptTbsp * t;
    // What is left in the wrapper: the cut end shows butter, the other sides are paper.
    if (keptLen > 0.01) {
      const mats = [fat, paper, paper, paper, paper, paper]; // +x face is the cut end
      stick.add(part(new THREE.BoxGeometry(keptLen, W * 1.03, W * 1.03), mats, [-keptLen / 2, W * 0.515, 0]));
      for (let m = 1; m <= keptTbsp; m++) { // a mark at each tablespoon, counted from the cut end
        const x = -m * t + t * 0.02;
        if (m < keptTbsp) stick.add(part(new THREE.BoxGeometry(0.025, W * 1.045, W * 1.045), line, [x, W * 0.515, 0]));
      }
    }
    // What was cut off: slabs of bare butter, one per tablespoon, lined up where they came from.
    const slabs = pieceList(cut, 8);
    slabs.forEach((amount, i) => {
      const th = t * amount - 0.03;
      const x = 0.1 + i * (t + 0.05) + th / 2 - (i === 0 ? 0 : 0);
      const slab = part(new THREE.BoxGeometry(th, W, W), fat, [x, W / 2, 0], [0, i * 0.03, 0]);
      stick.add(slab);
    });
    stick.position.set(0, 0, s * (W + 0.5));
    g.add(stick);
  }
  g.position.z = -((sticks - 1) * (W + 0.5)) / 2;
  const holder = new THREE.Group();
  holder.add(g);
  return holder;
}

function spoon(metal) {
  const s = new THREE.Group();
  s.add(part(ball(20), metal, [0, 0.05, 0], [0, 0, 0], [1.0, 0.16, 0.66]));
  s.add(part(new THREE.BoxGeometry(2.7, 0.07, 0.3), metal, [1.95, 0.07, 0], [0, 0, 0.04]));
  s.add(part(ball(12), metal, [3.3, 0.1, 0], [0, 0, 0], [0.34, 0.06, 0.26]));
  return s;
}

function peanutButter({ rnd, color, grams }) {
  const tbsp = grams / (UNITS.pbutter.tbsp ?? 16);
  const n = Math.min(5, Math.max(1, Math.ceil(tbsp - 0.12)));
  const each = Math.min(1, tbsp / n);
  const g = new THREE.Group();
  const metal = std(0xc9ccd1, 0.28, { metalness: 0.7 });
  const pb = std(shade(color, 0.8), 0.32);
  for (let i = 0; i < n; i++) {
    const s = spoon(metal);
    const k = Math.cbrt(each);
    s.add(part(dome(28), pb, [0, 0.12, 0], [0, 0, 0], [0.98 * k, 0.62 * k, 0.66 * k]));
    s.add(part(new THREE.ConeGeometry(0.2 * k, 0.42 * k, 14), pb, [0.1, 0.12 + 0.66 * k, 0], [0, 0, 0.18]));
    s.add(part(new THREE.TorusGeometry(0.45 * k, 0.05 * k, 8, 24), pb, [0, 0.12 + 0.4 * k, 0], [Math.PI / 2, 0, 0], [1.1, 0.7, 1]));
    s.position.set(-1.6, 0, (i - (n - 1) / 2) * 1.5);
    s.rotation.y = (rnd() - 0.5) * 0.1;
    g.add(s);
  }
  return g;
}

function hummus({ rnd, color, grams }) {
  const tbsp = grams / (UNITS.hummus.tbsp ?? 15);
  const r = 1.05 * Math.sqrt(Math.max(0.25, tbsp) / 2) * 1.0;
  const g = new THREE.Group();
  const mat = std(color, 0.55);
  g.add(part(dome(40), mat, [0, 0, 0], [0, 0, 0], [r, 0.42 * Math.sqrt(r), r]));
  const top = 0.42 * Math.sqrt(r);
  // The swirl, an olive-oil pool in the middle, paprika and a sprig of parsley.
  for (const f of [0.78, 0.58]) {
    g.add(part(new THREE.TorusGeometry(r * f, 0.035, 6, 36), std(shade(color, 0.86), 0.6), [0, top * Math.sqrt(1 - f * f) - 0.01, 0], [Math.PI / 2, 0, 0]));
  }
  g.add(part(cyl(r * 0.36, r * 0.4, 0.04, 28), std(0xc9a227, 0.12), [0, top * 0.93, 0]));
  const paprika = std(0xb23a1c, 0.8);
  for (let i = 0; i < 14; i++) {
    const a = rnd() * TAU;
    const d = r * (0.4 + rnd() * 0.5);
    g.add(part(ball(5), paprika, [Math.cos(a) * d, top * Math.sqrt(Math.max(0, 1 - (d / r) ** 2)) + 0.01, Math.sin(a) * d], [0, 0, 0], [0.04, 0.02, 0.04]));
  }
  g.add(part(ball(8), std(0x2f8f3a, 0.55), [r * 0.15, top * 0.97 + 0.04, -r * 0.1], [0.2, 0.5, 0.3], [0.17, 0.02, 0.1]));
  return g;
}

/* --------------------------------------------------------------- the list */

export const PRESET_MODELS = {
  chicken, steak, salmon, eggs, rice: VESSEL_MODELS.rice, pasta, bread: breadSlices, broccoli, salad: VESSEL_MODELS.salad,
  carrots, sweetpot, potato, apple: apples, banana: bananas, orange: oranges, berries: VESSEL_MODELS.berries, cheddar,
  yogurt: VESSEL_MODELS.yogurt, oats: VESSEL_MODELS.oats, beans: VESSEL_MODELS.beans, donut, milk: VESSEL_MODELS.milk,
  avocado, pbutter: peanutButter, tuna, bacon, pizza: pizzaSlices, fries, cereal: VESSEL_MODELS.cereal, almonds,
  chocolate, icecream: VESSEL_MODELS.icecream, cola: VESSEL_MODELS.cola, oj: VESSEL_MODELS.oj, coffee: VESSEL_MODELS.coffee,
  hummus, tofu, shrimp, cottage: VESSEL_MODELS.cottage, bagel, tortilla, butter, strawberries, grapes,
};
