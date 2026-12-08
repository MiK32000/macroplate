import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { CATEGORY_META } from './foods.js';
import { PLATE_STYLES } from './appearance.js';
import { buildFood, hasAmountModel } from './food-models.js';
import { layoutSlots } from './plate-layout.js';

// The 3D plate. One WebGL scene is shared by three screens:
//   home    - the whole plate, centred, slowly turning; drag to orbit
//   items   - one food at a time: the plate turns to it and the camera zooms in
//   totals  - the whole plate, framed in the upper part of the screen
// The app tells the scene how much of the screen is covered by panels (setLayout) so the
// plate is framed in the free area instead of behind them.

const PLATE_TOP = 0.16; // y of the food surface inside the plate well
const PLATE_RADIUS = 2.95; // plate + a margin for its shadow
export const MAX_ITEMS = 9;
const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches;

const HOME_ELEV = 0.72;   // camera elevation above the table, radians (~41 deg)
const ITEM_ELEV = 0.6;
const TOTALS_ELEV = 0.78;
const LOOK_Y = 0.3;

const easeOutBack = (t) => 1 + 2.5 * (t - 1) ** 3 + 1.5 * (t - 1) ** 2;
const easeOutCubic = (t) => 1 - (1 - t) ** 3;
const wrapPi = (a) => Math.atan2(Math.sin(a), Math.cos(a));

function disposeTree(root) {
  root.traverse((o) => {
    if (o.geometry) o.geometry.dispose();
    if (o.isInstancedMesh) o.dispose();
    const mats = Array.isArray(o.material) ? o.material : o.material ? [o.material] : [];
    mats.forEach((mat) => mat.dispose());
  });
}

/* ------------------------------------------------------------------- scene */

/**
 * Returns null when WebGL is not available.
 * `embedded`: the plate sits inside a page that scrolls (the home page's demos), so the mouse wheel
 * does not zoom it and a vertical swipe on it still scrolls the page; dragging sideways turns it.
 */
export function createPlateScene(container, { embedded = false } = {}) {
  let renderer;
  try {
    renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, powerPreference: 'high-performance' });
  } catch {
    return null;
  }
  renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2));
  renderer.setClearAlpha(0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;
  renderer.shadowMap.enabled = true;
  renderer.shadowMap.type = THREE.PCFSoftShadowMap;
  container.append(renderer.domElement);

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const envScene = new RoomEnvironment();
  scene.environment = pmrem.fromScene(envScene, 0.04).texture;
  scene.environmentIntensity = 0.6;
  disposeTree(envScene);

  const camera = new THREE.PerspectiveCamera(32, 1, 0.1, 100);
  const controls = new OrbitControls(camera, renderer.domElement);
  controls.enablePan = false;
  controls.enableDamping = true;
  controls.dampingFactor = 0.08;
  controls.minPolarAngle = 0.2;
  controls.maxPolarAngle = Math.PI / 2 - 0.12;
  if (embedded) {
    controls.enableZoom = false;
    renderer.domElement.style.touchAction = 'pan-y';
  }

  scene.add(new THREE.HemisphereLight(0xffffff, 0xb59b7a, 0.35));
  const key = new THREE.DirectionalLight(0xfff1dd, 2.4);
  key.position.set(4, 8, 3.5);
  key.castShadow = true;
  key.shadow.mapSize.set(1024, 1024);
  Object.assign(key.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 20 });
  key.shadow.bias = -0.0004;
  key.shadow.normalBias = 0.02;
  scene.add(key);

  const ground = new THREE.Mesh(new THREE.CircleGeometry(14, 64), new THREE.ShadowMaterial({ opacity: 0.22 }));
  ground.rotation.x = -Math.PI / 2;
  ground.position.y = -0.002;
  ground.receiveShadow = true;
  scene.add(ground);

  // Everything that turns with the plate lives in the turntable; lights and ground stay put.
  const turntable = new THREE.Group();
  scene.add(turntable);

  // Plate: a lathe profile of (radius, height) pairs, bottom centre -> rim -> well centre.
  const profile = [
    [0, 0], [1.2, 0], [1.32, 0.03], [1.45, 0.06], [2.0, 0.14], [2.5, 0.26],
    [2.7, 0.34], [2.74, 0.38], [2.7, 0.41], [2.55, 0.4], [2.35, 0.35],
    [2.1, 0.24], [1.9, 0.18], [1.5, 0.16], [0, 0.15],
  ].map(([x, y]) => new THREE.Vector2(x, y));
  const plateMat = new THREE.MeshPhysicalMaterial({ color: 0xfbfaf6, roughness: 0.22, clearcoat: 1, clearcoatRoughness: 0.08 });
  const plate = new THREE.Mesh(new THREE.LatheGeometry(profile, 128), plateMat);
  plate.castShadow = true;
  plate.receiveShadow = true;
  turntable.add(plate);

  const inlayMat = new THREE.MeshStandardMaterial({ color: 0x2e7d5b, roughness: 0.4, metalness: 0 });
  const inlay = new THREE.Mesh(new THREE.TorusGeometry(2.5, 0.02, 8, 160), inlayMat);
  inlay.rotation.x = Math.PI / 2;
  inlay.position.y = 0.392;
  turntable.add(inlay);

  const foodGroup = new THREE.Group();
  turntable.add(foodGroup);

  /* ------------------------------------------------------------ state */

  let mode = 'home';        // 'home' | 'items' | 'totals'
  let focusIdx = 0;
  let spin = true;
  let paused = false;
  let onScreen = true;                  // false: still moves (so it is in step when seen again) but is not drawn
  let userDragging = false;
  let resumeSpin = 0;
  let size = { w: 1, h: 1 };
  let layout = { top: 0, bottom: 0 };   // px of the screen covered by panels
  let entries = [];
  let ghostMats = [];
  let signature = '';
  let manual = false;                   // true while the rig, not OrbitControls, moves the camera

  const rig = { look: new THREE.Vector3(0, LOOK_Y, 0), dist: 11, elev: HOME_ELEV, azim: 0 };
  const goal = { look: new THREE.Vector3(0, LOOK_Y, 0), dist: 11, elev: HOME_ELEV, azim: 0 };
  let shift = 0;       // current vertical shift of the picture, as a fraction of the screen height (+ = down)
  let shiftGoal = 0;
  let turnGoal = null; // rotation the turntable is heading to in items mode
  const clock = new THREE.Clock();

  controls.addEventListener('start', () => { userDragging = true; clearTimeout(resumeSpin); });
  controls.addEventListener('end', () => {
    clearTimeout(resumeSpin);
    resumeSpin = setTimeout(() => { userDragging = false; }, 2500);
  });

  /* ----------------------------------------------------------- framing */

  /** Distance at which the whole plate fits the free area of the screen. */
  function fitDistance() {
    const vHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const regionH = Math.max(140, size.h - layout.top - layout.bottom);
    const byHeight = ((PLATE_RADIUS * 0.85) / vHalf) * (size.h / regionH);
    const byWidth = PLATE_RADIUS / (vHalf * (size.w / size.h));
    return Math.max(byHeight, byWidth);
  }

  /** Distance at which one food (world radius `r`) fills the free area of the screen. */
  function itemDistance(r) {
    const vHalf = Math.tan(THREE.MathUtils.degToRad(camera.fov / 2));
    const regionH = Math.max(140, size.h - layout.top - layout.bottom);
    const byWidth = (r * 1.6) / (vHalf * (size.w / size.h));
    const byHeight = (r * 1.45 * size.h) / (vHalf * regionH);
    return Math.max(byWidth, byHeight, 2.4);
  }

  function computeGoal() {
    shiftGoal = (layout.top - layout.bottom) / (2 * size.h);
    const entry = mode === 'items' ? entries[Math.min(focusIdx, entries.length - 1)] : null;
    if (entry) {
      const rho = Math.hypot(entry.slot.x, entry.slot.z);
      goal.look.set(0, 0.34, rho);
      goal.dist = itemDistance(entry.radius);
      goal.elev = ITEM_ELEV;
      turnGoal = rho > 0.05 ? -Math.atan2(entry.slot.x, entry.slot.z) : null;
    } else {
      goal.look.set(0, LOOK_Y, 0);
      goal.dist = fitDistance();
      goal.elev = mode === 'totals' ? TOTALS_ELEV : HOME_ELEV;
      turnGoal = null;
    }
    goal.azim = 0;
  }

  function cameraFromRig() {
    const ce = Math.cos(rig.elev);
    camera.position.set(
      rig.look.x + rig.dist * ce * Math.sin(rig.azim),
      rig.look.y + rig.dist * Math.sin(rig.elev),
      rig.look.z + rig.dist * ce * Math.cos(rig.azim),
    );
    camera.lookAt(rig.look);
  }

  function rigFromCamera() {
    const off = camera.position.clone().sub(controls.target);
    rig.look.copy(controls.target);
    rig.dist = off.length();
    rig.elev = Math.asin(THREE.MathUtils.clamp(off.y / rig.dist, -1, 1));
    rig.azim = Math.atan2(off.x, off.z);
  }

  function updateOrbitLimits() {
    controls.minDistance = goal.dist * 0.55;
    controls.maxDistance = goal.dist * 1.25;
  }

  /** Puts the camera exactly at the goal pose and hands control back to OrbitControls. */
  function handOffToOrbit() {
    Object.assign(rig, { dist: goal.dist, elev: goal.elev, azim: goal.azim });
    rig.look.copy(goal.look);
    cameraFromRig();
    controls.target.copy(goal.look);
    updateOrbitLimits();
    controls.update();
    controls.enabled = true;
    manual = false;
  }

  function applyShift() {
    const px = shift * size.h;
    if (Math.abs(px) < 0.5) {
      if (camera.view && camera.view.enabled) camera.clearViewOffset();
    } else {
      camera.setViewOffset(size.w, size.h, 0, -px, size.w, size.h);
    }
  }

  function reframe({ snap = false } = {}) {
    computeGoal();
    if (snap || (mode === 'home' && !manual)) handOffToOrbit();
  }

  function resize() {
    const w = container.clientWidth;
    const h = container.clientHeight;
    if (!w || !h) return;
    const changed = Math.abs(w - size.w) > 1 || Math.abs(h - size.h) > 1;
    size = { w, h };
    renderer.setSize(w, h, false);
    camera.aspect = w / h;
    camera.updateProjectionMatrix();
    if (changed) {
      reframe();
      if (!manual) shift = shiftGoal;
    }
    applyShift();
  }
  const observer = new ResizeObserver(resize);
  observer.observe(container);
  size = { w: container.clientWidth || 1, h: container.clientHeight || 1 };
  camera.aspect = size.w / size.h;
  camera.updateProjectionMatrix();
  computeGoal();
  shift = shiftGoal;
  handOffToOrbit();

  /* ------------------------------------------------------------- items */

  function clearFood() {
    for (const child of [...foodGroup.children]) {
      foodGroup.remove(child);
      disposeTree(child);
    }
    entries = [];
    ghostMats = [];
  }

  function makeGhost(root) {
    root.traverse((o) => {
      if (!o.isMesh) return;
      o.castShadow = false;
      for (const mat of Array.isArray(o.material) ? o.material : [o.material]) {
        mat.transparent = true;
        mat.opacity = 0.55;
        ghostMats.push(mat);
      }
    });
  }

  /** `items`: foods to draw (the latest MAX_ITEMS). A food with `ghost: true` (planned, not eaten yet) is drawn see-through, and so is every food when `ghost` is set. */
  function setItems(items, { ghost = false } = {}) {
    const shown = items.slice(-MAX_ITEMS);
    const sig = JSON.stringify([ghost, shown.map((i) => [i.id ?? null, i.name, i.grams, i.category, i.color, i.variant, i.ghost === true])]);
    if (sig === signature) return;
    signature = sig;
    clearFood();

    const slots = layoutSlots(shown.length);
    shown.forEach((item, i) => {
      const slot = slots[i];
      const meta = CATEGORY_META[item.category] ?? CATEGORY_META.other;
      // A food with its own model already shows its amount (how many slices, how full the bowl), so it is not shrunk again.
      const portion = hasAmountModel(item) ? 1 : THREE.MathUtils.clamp(Math.cbrt(item.grams / meta.ref), 0.7, 1);
      const targetScale = slot.r * meta.fill * portion;

      const model = buildFood({ ...item, seed: item.id ?? `planned-${i}` });
      const holder = new THREE.Group();
      holder.add(model);
      holder.position.set(slot.x, PLATE_TOP, slot.z);
      holder.scale.setScalar(reduceMotion ? targetScale : 0.0001);
      if (ghost || item.ghost === true) makeGhost(holder);
      foodGroup.add(holder);
      entries.push({
        holder, model, slot, targetScale, radius: targetScale,
        born: clock.elapsedTime, delay: i * 0.09, fade: mode === 'items' && i !== focusIdx ? 0 : 1,
      });
    });
    focusIdx = Math.min(focusIdx, Math.max(0, entries.length - 1));
    if (mode === 'items') computeGoal();
  }

  function focusItem(index) {
    focusIdx = THREE.MathUtils.clamp(index, 0, Math.max(0, entries.length - 1));
    if (mode === 'items') computeGoal();
  }

  function setMode(next) {
    if (next === mode) return;
    if (mode === 'home' && !manual) rigFromCamera();
    mode = next;
    manual = true;
    controls.enabled = false;
    computeGoal();
  }

  function setLayout({ top = 0, bottom = 0 }) {
    if (Math.abs(top - layout.top) < 2 && Math.abs(bottom - layout.bottom) < 2) return;
    layout = { top, bottom };
    const wasHome = mode === 'home' && !manual;
    computeGoal();
    if (wasHome) {
      shift = shiftGoal;
      handOffToOrbit();
    }
  }

  function setAppearance({ plate: style = 'classic', spin: spins = true } = {}) {
    const look = PLATE_STYLES[style] ?? PLATE_STYLES.classic;
    plateMat.color.set(look.plate);
    inlayMat.color.set(look.rim);
    spin = spins;
  }

  /* -------------------------------------------------------------- loop */

  function tick() {
    // Long frames (slow devices, background tabs) still advance real time; 0.25 s keeps the maths stable.
    const dt = Math.min(clock.getDelta(), 0.25);
    const t = clock.elapsedTime;
    const k = 1 - Math.exp(-dt * 7);

    // Plate rotation: turn to the focused item, or idle-spin.
    if (mode === 'items' && turnGoal !== null) {
      turntable.rotation.y += wrapPi(turnGoal - turntable.rotation.y) * k;
    } else if (mode !== 'items' && spin && !userDragging && !reduceMotion) {
      turntable.rotation.y += dt * 0.12;
    }

    // Foods: pop in, fade away when another item is focused.
    entries.forEach((e, i) => {
      const want = mode !== 'items' || i === focusIdx ? 1 : 0;
      e.fade += (want - e.fade) * k;
      if (Math.abs(want - e.fade) < 0.003) e.fade = want;
      const p = reduceMotion ? 1 : THREE.MathUtils.clamp((t - e.born - e.delay) / 0.75, 0, 1);
      const s = e.targetScale * easeOutBack(p) * e.fade;
      e.holder.visible = s > 0.003;
      e.holder.scale.setScalar(Math.max(0.0001, s));
      e.holder.position.y = PLATE_TOP + (1 - easeOutCubic(p)) * 1.2;
      if (mode === 'items' && i === focusIdx && !reduceMotion) e.model.rotation.y += dt * 0.5;
    });
    if (ghostMats.length && !reduceMotion) {
      const opacity = 0.5 + 0.12 * Math.sin(t * 2.2);
      for (const mat of ghostMats) mat.opacity = opacity;
    }

    // Camera.
    shift += (shiftGoal - shift) * k;
    if (manual) {
      rig.look.lerp(goal.look, k);
      rig.dist += (goal.dist - rig.dist) * k;
      rig.elev += (goal.elev - rig.elev) * k;
      rig.azim += wrapPi(goal.azim - rig.azim) * k;
      cameraFromRig();
      const settled = rig.look.distanceTo(goal.look) < 0.01 && Math.abs(rig.dist - goal.dist) < 0.02
        && Math.abs(rig.elev - goal.elev) < 0.004 && Math.abs(wrapPi(goal.azim - rig.azim)) < 0.004
        && Math.abs(shift - shiftGoal) < 0.002;
      if (mode === 'home' && settled) handOffToOrbit();
    } else {
      controls.update(dt);
    }
    applyShift();
    if (onScreen) renderer.render(scene, camera);
  }

  function start() {
    clock.getDelta();
    renderer.setAnimationLoop(tick);
  }
  start();

  /** Stops rendering while the plate is covered by another page (saves battery). */
  function setPaused(value) {
    if (value === paused) return;
    paused = value;
    if (paused) renderer.setAnimationLoop(null);
    else start();
  }

  /**
   * For a plate that sits lower down a page (the home page's demos): when it is scrolled out of view the
   * scene keeps playing (foods pop in, the plate turns) but nothing is drawn, so it costs almost nothing and
   * is exactly where it should be when scrolled back to. setPaused() instead stops it altogether.
   */
  function setOnScreen(value) {
    onScreen = value;
  }

  function dispose() {
    renderer.setAnimationLoop(null);
    clearTimeout(resumeSpin);
    observer.disconnect();
    controls.dispose();
    clearFood();
    disposeTree(scene);
    scene.environment?.dispose();
    pmrem.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    renderer.domElement.remove();
  }

  return {
    setItems, focusItem, setMode, setLayout, setAppearance, setPaused, setOnScreen, dispose,
    get itemCount() { return entries.length; },
  };
}
