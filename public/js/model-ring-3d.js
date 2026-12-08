import { RING, offsetOf, slotAt, wrap } from './carousel-math.js';

// The 3D half of the look picker (model-carousel.js): one WebGL scene holding a ring of food models, seen from
// the front. Only the models near the front exist at any time (they are built as the ring turns towards them
// and dropped as it turns away), so a ring of any length costs the same. Each model is the one the plate
// draws (food-models.js), so a look in the picker is exactly the look on the plate.
//
// Loaded on demand: a device that cannot draw 3D never fetches any of this, and the picker works without it.

const ELEV = 0.4;     // how far the camera looks down on the ring, in radians
const LOOK_Y = 0.65;  // the height it looks at
const SPIN = 0.55;    // radians a second the front model turns
const KEEP = 3;       // models kept built on each side of the front one

/** What a look is drawn from: the same fields a food on the plate has. */
const itemOf = (choice) => ({
  name: choice.name, category: choice.category, color: choice.color, variant: choice.variant, seed: choice.id,
});

function disposeModel(root) {
  root.traverse((o) => {
    o.geometry?.dispose();
    if (o.isInstancedMesh) o.dispose();
    for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) m.dispose();
  });
}

/**
 * Makes the 3D view inside `stage` (an element with a size). Throws when the device cannot draw 3D.
 * Returns `{ frame, resize, pick, perItem, setAccent, dispose }`.
 */
export async function createRingView({ stage, choices }) {
  const THREE = await import('three');
  const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
  const { buildFood } = await import('./food-models.js');
  const n = choices.length;

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
  renderer.setClearAlpha(0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  const canvas = renderer.domElement;
  canvas.setAttribute('aria-hidden', 'true');
  stage.prepend(canvas);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  scene.environmentIntensity = 0.7;
  disposeModel(room);
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb59b7a, 0.4));
  const sun = new THREE.DirectionalLight(0xfff1dd, 2.2);
  sun.position.set(3, 6, 4);
  scene.add(sun);
  const camera = new THREE.PerspectiveCamera(26, 1, 0.1, 80);

  // The track the models stand on: the front arc of the ring they are placed along (see slotAt).
  const track = new THREE.Mesh(
    new THREE.RingGeometry(RING.radius - 0.025, RING.radius + 0.025, 160, 1, -Math.PI / 2 - RING.shown * RING.step, 2 * RING.shown * RING.step),
    new THREE.MeshBasicMaterial({ color: 0x2e7d5b, transparent: true, opacity: 0.4, side: THREE.DoubleSide, depthWrite: false }),
  );
  track.rotation.x = -Math.PI / 2;
  track.position.set(0, 0.002, -RING.radius);
  scene.add(track);

  // A soft blob under each model, so it sits on the table instead of floating.
  const blobCanvas = document.createElement('canvas');
  blobCanvas.width = 64;
  blobCanvas.height = 64;
  const g = blobCanvas.getContext('2d');
  const fade = g.createRadialGradient(32, 32, 2, 32, 32, 32);
  fade.addColorStop(0, 'rgba(0, 0, 0, 0.36)');
  fade.addColorStop(1, 'rgba(0, 0, 0, 0)');
  g.fillStyle = fade;
  g.fillRect(0, 0, 64, 64);
  const blobTexture = new THREE.CanvasTexture(blobCanvas);
  const blobMaterial = new THREE.MeshBasicMaterial({ map: blobTexture, transparent: true, depthWrite: false });
  const blobGeometry = new THREE.PlaneGeometry(1, 1);

  const slots = new Map(); // item index -> { index, holder, model }

  function build(i) {
    const model = buildFood(itemOf(choices[i]));
    const holder = new THREE.Group();
    holder.userData.index = i;
    const blob = new THREE.Mesh(blobGeometry, blobMaterial);
    blob.rotation.x = -Math.PI / 2;
    blob.position.y = 0.004;
    blob.scale.setScalar(2.9);
    blob.raycast = () => {}; // a tap on the shadow is not a tap on the food
    holder.add(blob, model);
    holder.visible = false;
    scene.add(holder);
    slots.set(i, { index: i, holder, model });
  }

  function drop(slot) {
    scene.remove(slot.holder);
    disposeModel(slot.model);
  }

  let perItem = 120;

  function resize() {
    const w = stage.clientWidth;
    const h = stage.clientHeight;
    if (!w || !h) return false;
    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    // How much of the ring's width shows: the front item and one or two each side, on any screen.
    const half = w < 520 ? 3.5 : 5.1;
    const distance = half / (camera.aspect * Math.tan(THREE.MathUtils.degToRad(camera.fov / 2)));
    camera.position.set(0, LOOK_Y + Math.sin(ELEV) * distance, Math.cos(ELEV) * distance);
    camera.lookAt(0, LOOK_Y, 0);
    camera.updateProjectionMatrix();
    perItem = (slotAt(1).x * w) / (2 * half);
    return true;
  }

  /**
   * Draws the ring turned to `pos` (a position between items while it moves). Builds at most one missing
   * model a frame, so turning the ring never stalls. Returns true while more models are still to build.
   */
  function frame(pos, dt, spin) {
    const base = Math.round(pos);
    const middle = wrap(base, n);
    if (!slots.has(middle)) build(middle);
    let budget = 1;
    for (let k = 1; k <= KEEP && budget > 0; k += 1) {
      for (const sign of [1, -1]) {
        const i = wrap(base + sign * k, n);
        if (budget > 0 && !slots.has(i)) { build(i); budget -= 1; }
      }
    }
    for (const [i, slot] of slots) {
      if (Math.abs(offsetOf(i, pos, n)) > KEEP + 1.5) { drop(slot); slots.delete(i); }
    }

    for (const slot of slots.values()) {
      const d = offsetOf(slot.index, pos, n);
      const at = slotAt(d);
      slot.holder.visible = at.visible;
      slot.holder.position.set(at.x, 0, at.z);
      slot.holder.scale.setScalar(Math.max(at.scale, 0.0001));
      if (spin && Math.abs(d) < 0.5) slot.model.rotation.y += dt * SPIN;
    }
    renderer.render(scene, camera);
    return budget === 0;
  }

  const ray = new THREE.Raycaster();
  const point = new THREE.Vector2();

  /** The item under a screen point, or null. */
  function pick(clientX, clientY) {
    const box = canvas.getBoundingClientRect();
    if (!box.width || !box.height) return null;
    point.set(((clientX - box.left) / box.width) * 2 - 1, -(((clientY - box.top) / box.height) * 2 - 1));
    ray.setFromCamera(point, camera);
    const shown = [...slots.values()].filter((s) => s.holder.visible).map((s) => s.holder);
    let o = ray.intersectObjects(shown, true)[0]?.object;
    while (o && o.userData.index === undefined) o = o.parent;
    return o ? o.userData.index : null;
  }

  return {
    frame,
    resize,
    pick,
    perItem: () => perItem,
    setAccent(color) { if (color) track.material.color.set(color); },
    dispose() {
      for (const slot of slots.values()) drop(slot);
      slots.clear();
      blobGeometry.dispose();
      blobMaterial.dispose();
      blobTexture.dispose();
      track.geometry.dispose();
      track.material.dispose();
      scene.environment?.dispose();
      pmrem.dispose();
      renderer.dispose();
      renderer.forceContextLoss();
      canvas.remove();
    },
  };
}
