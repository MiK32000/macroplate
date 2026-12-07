// The strip of 3D foods under the hero. Each model is drawn once, with the same builder the plate uses,
// into a small transparent picture; the strip then scrolls those pictures (cheap, and no extra live
// WebGL scenes). The strip itself (names, empty picture slots) is built the moment the page loads, so it
// takes its place in the layout at once and nothing below it moves when the pictures arrive, one by one.
// If the device cannot draw 3D, the strip is left out.

import { h } from '../dom.js';
import { PRESETS } from '../foods.js';

const PICTURE = 220; // px; shown at about 92 px, so it stays sharp on dense screens

const byId = Object.fromEntries(PRESETS.map((p) => [p.id, p]));
const preset = (id, name) => ({ name: name ?? byId[id].name, category: byId[id].category, color: byId[id].color, variant: byId[id].variant });

// Presets plus a few restaurant-style dishes, which have their own models too.
const FOODS = [
  { name: 'Big Mac', category: 'burger' },
  preset('pizza', 'Pizza'),
  { name: 'Tomato soup', category: 'soup', color: '#d9573a' },
  preset('salmon'),
  preset('eggs'),
  preset('banana'),
  { name: 'Taco', category: 'wrap' },
  preset('broccoli'),
  preset('donut'),
  { name: 'Club sandwich', category: 'sandwich' },
  preset('pasta'),
  preset('cola', 'Cola'),
  preset('steak'),
  preset('berries'),
  preset('salad'),
  preset('rice'),
];

/** Lets the browser draw a frame (so the page and its animations stay smooth between two pictures). */
const nextFrame = () => new Promise((resolve) => (document.hidden ? setTimeout(resolve, 50) : requestAnimationFrame(() => resolve())));

/** Draws each food once and hands the picture to `onPicture({ name, url })` as soon as it is ready. */
async function renderPictures(onPicture) {
  const THREE = await import('three');
  const { RoomEnvironment } = await import('three/addons/environments/RoomEnvironment.js');
  const { buildFood } = await import('../food-models.js');

  const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true, preserveDrawingBuffer: true });
  renderer.setPixelRatio(1);
  renderer.setSize(PICTURE, PICTURE, false);
  renderer.setClearAlpha(0);
  renderer.toneMapping = THREE.ACESFilmicToneMapping;
  renderer.toneMappingExposure = 1.05;

  const scene = new THREE.Scene();
  const pmrem = new THREE.PMREMGenerator(renderer);
  const room = new RoomEnvironment();
  scene.environment = pmrem.fromScene(room, 0.04).texture;
  scene.environmentIntensity = 0.7;
  scene.add(new THREE.HemisphereLight(0xffffff, 0xb59b7a, 0.4));
  const sun = new THREE.DirectionalLight(0xfff1dd, 2.2);
  sun.position.set(3, 6, 4);
  scene.add(sun);

  const camera = new THREE.PerspectiveCamera(30, 1, 0.1, 50);
  try {
    for (const food of FOODS) {
      const model = buildFood({ ...food, seed: food.name });
      scene.add(model);
      model.updateMatrixWorld(true);
      const box = new THREE.Box3().setFromObject(model);
      const sphere = box.getBoundingSphere(new THREE.Sphere());
      const distance = (sphere.radius / Math.sin(THREE.MathUtils.degToRad(camera.fov / 2))) * 1.02;
      camera.position.copy(sphere.center).add(new THREE.Vector3(Math.sin(0.6) * Math.cos(0.62), Math.sin(0.62), Math.cos(0.6) * Math.cos(0.62)).multiplyScalar(distance));
      camera.lookAt(sphere.center);
      renderer.render(scene, camera);
      onPicture({ name: food.name, url: renderer.domElement.toDataURL('image/png') });
      scene.remove(model);
      model.traverse((o) => {
        o.geometry?.dispose();
        for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) m.dispose();
      });
      await nextFrame();
    }
  } finally {
    scene.environment?.dispose();
    pmrem.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
}

/**
 * Builds the strip now (so it has its place in the page) and returns `loadPictures()`, which draws the
 * 3D pictures into it. The caller picks the moment, so the pictures do not compete with other start-up work.
 */
export function initFoodGallery() {
  const section = document.querySelector('#foods');
  if (!section) return { async loadPictures() {} };

  const card = (name, i) => h('div', { class: 'food-card', style: { '--i': String(i) } },
    h('span', { class: 'food-pic' }, h('img', { alt: '', width: 92, height: 92, 'data-food': name, decoding: 'async' })),
    h('span', { class: 'food-name', text: name }));

  const names = FOODS.map((food) => food.name);
  const half = Math.floor(names.length / 2);
  const rows = [names, [...names.slice(half), ...names.slice(0, half)].reverse()];
  for (const [index, id] of ['#marquee-a', '#marquee-b'].entries()) {
    const track = document.querySelector(id);
    track.replaceChildren(...rows[index].map(card));
    const copy = track.cloneNode(true); // a second copy, side by side, makes the loop seamless
    copy.removeAttribute('id');
    track.after(copy);
  }

  const pictures = [...section.querySelectorAll('img[data-food]')];
  return {
    async loadPictures() {
      try {
        await renderPictures(({ name, url }) => {
          for (const img of pictures) {
            if (img.dataset.food !== name) continue;
            img.src = url;
            img.classList.add('ready');
          }
        });
      } catch (err) {
        console.warn('Food pictures unavailable', err);
        section.hidden = true; // no 3D on this device: the strip is left out
      }
    },
  };
}
