import * as THREE from 'three';

// The small tools every 3D food model is built from: seeded randomness, materials, primitive shapes,
// and a helper for heaps of many small pieces (grains, berries, almonds...).

export const TAU = Math.PI * 2;

export function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedFrom(text) {
  let h = 2166136261;
  for (const ch of text) {
    h ^= ch.codePointAt(0);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
}

export const std = (color, roughness = 0.65, extra = {}) =>
  new THREE.MeshStandardMaterial({ color, roughness, metalness: 0, ...extra });

export function part(geo, mat, pos = [0, 0, 0], rot = [0, 0, 0], scl = [1, 1, 1]) {
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(...pos);
  mesh.rotation.set(...rot);
  mesh.scale.set(...scl);
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

export const tint = (c, rnd, h = 0.02, s = 0.06, l = 0.06) =>
  c.clone().offsetHSL((rnd() - 0.5) * h, (rnd() - 0.5) * s, (rnd() - 0.5) * l);
export const shade = (c, k) => c.clone().multiplyScalar(k);
export const lighten = (c, t) => c.clone().lerp(new THREE.Color(0xffffff), t);
export const ball = (seg = 24) => new THREE.SphereGeometry(1, seg, Math.max(8, Math.round(seg * 0.6)));
export const dome = (seg = 32) => new THREE.SphereGeometry(1, seg, 16, 0, TAU, 0, Math.PI / 2);
export const cyl = (top, bottom, height, seg = 32) => new THREE.CylinderGeometry(top, bottom, height, seg);

/**
 * A heap of many small identical pieces drawn as one object.
 * `fill(i, out)` sets, for piece i: out.pos (Vector3), out.rot (Euler), out.scl (Vector3), out.color (Color).
 */
export function instanced(geo, mat, count, fill) {
  const mesh = new THREE.InstancedMesh(geo, mat, Math.max(1, count));
  const m = new THREE.Matrix4();
  const q = new THREE.Quaternion();
  const out = { pos: new THREE.Vector3(), rot: new THREE.Euler(), scl: new THREE.Vector3(1, 1, 1), color: new THREE.Color() };
  for (let i = 0; i < count; i++) {
    out.pos.set(0, 0, 0);
    out.rot.set(0, 0, 0);
    out.scl.set(1, 1, 1);
    out.color.set(0xffffff);
    fill(i, out);
    q.setFromEuler(out.rot);
    m.compose(out.pos, q, out.scl);
    mesh.setMatrixAt(i, m);
    mesh.setColorAt(i, out.color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  mesh.castShadow = true;
  mesh.receiveShadow = true;
  return mesh;
}

/** One slice of sandwich bread (crust ring + lighter crumb), lying flat. Returns a function that makes a fresh slice. */
export function breadSliceMaker(color) {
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
  return () => {
    const s = new THREE.Group();
    s.add(part(crustGeo, crustMat));
    // Crumb is the same outline, shrunk toward the slice centre so a crust border shows.
    s.add(part(crumbGeo, crumbMat, [0, 0, -0.009], [0, 0, 0], [0.86, 1, 0.86]));
    return s;
  };
}

/* ------------------------------------------------------------ amounts */

const OZ_GRAMS = 28.35;
const CUP_ML = 14.4; // cubic inches in a US cup

/** How much food `grams` is, in each unit people count it in (null when the food has no such unit). */
export function measure(units, grams) {
  const u = units ?? {};
  return {
    oz: grams / OZ_GRAMS,
    piece: u.piece ? grams / u.piece : null,
    cup: u.cup ? grams / u.cup : null,
    tbsp: u.tbsp ? grams / u.tbsp : null,
  };
}

/**
 * Splits an amount such as 2.5 into the pieces to draw: [1, 1, 0.5]. A leftover under an eighth is ignored,
 * one over seven eighths counts as a whole piece, and there is always at least one piece (so 0.05 draws a sliver).
 */
export function pieceList(n, cap = 12) {
  let whole = Math.floor(n);
  let rest = n - whole;
  if (rest >= 0.88) { whole += 1; rest = 0; }
  if (rest < 0.12) rest = 0;
  const list = Array.from({ length: Math.min(whole, cap) }, () => 1);
  if (rest > 0 && list.length < cap) list.push(rest);
  return list.length ? list : [Math.max(0.3, n)];
}

/** Position of piece i in a sunflower spread: even spacing for any number of pieces. Returns [x, z]. */
export function spiral(i, spacing) {
  const r = spacing * Math.sqrt(i + 0.35) * 0.9;
  const a = i * 2.39996;
  return [Math.cos(a) * r, Math.sin(a) * r];
}

/** Moves every vertex of a geometry through `fn(vector)` and refreshes its normals. */
export function deform(geo, fn) {
  const p = geo.attributes.position;
  const v = new THREE.Vector3();
  for (let i = 0; i < p.count; i++) {
    v.fromBufferAttribute(p, i);
    fn(v);
    p.setXYZ(i, v.x, v.y, v.z);
  }
  geo.computeVertexNormals();
  return geo;
}

/**
 * Depth of a bowl of radius R (a sphere cut by the level of the food) that holds `volume` cubic inches,
 * by bisection on the spherical-cap formula V = pi h^2 (3R - h) / 3.
 */
export function capDepth(R, volume) {
  let lo = 0;
  let hi = 2 * R;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if ((Math.PI * mid * mid * (3 * R - mid)) / 3 < volume) lo = mid; else hi = mid;
  }
  return (lo + hi) / 2;
}

/** Cubic inches in `cups` cups. */
export const cupsToVolume = (cups) => cups * CUP_ML;
