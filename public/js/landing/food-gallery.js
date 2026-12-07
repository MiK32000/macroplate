// The strip of 3D foods under the hero. Each model is drawn once, with the same builder the plate uses,
// into a small transparent picture; the strip then scrolls those pictures (cheap, and no extra live
// WebGL scenes). If the device cannot draw 3D, the strip is simply left out.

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

async function renderPictures() {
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
  const pictures = [];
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
      pictures.push({ name: food.name, url: renderer.domElement.toDataURL('image/png') });
      scene.remove(model);
      model.traverse((o) => {
        o.geometry?.dispose();
        for (const m of Array.isArray(o.material) ? o.material : o.material ? [o.material] : []) m.dispose();
      });
    }
  } finally {
    scene.environment?.dispose();
    pmrem.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
  }
  return pictures;
}

export async function initFoodGallery() {
  const section = document.querySelector('#foods');
  if (!section) return;
  // Let the hero's live plate start first: the pictures are made a moment later, when the browser is idle.
  await new Promise((resolve) => setTimeout(resolve, 2500));
  await new Promise((resolve) => (window.requestIdleCallback ? requestIdleCallback(resolve, { timeout: 2000 }) : setTimeout(resolve, 0)));

  let pictures;
  try {
    pictures = await renderPictures();
  } catch (err) {
    console.warn('Food pictures unavailable', err);
    return;
  }
  if (!pictures.length) return;

  const card = (picture, i) => h('div', { class: 'food-card', style: { '--i': String(i) } },
    h('img', { src: picture.url, alt: '', width: 92, height: 92, loading: 'lazy', decoding: 'async' }),
    h('span', { text: picture.name }));

  const rows = [
    pictures,
    [...pictures.slice(Math.floor(pictures.length / 2)), ...pictures.slice(0, Math.floor(pictures.length / 2))].reverse(),
  ];
  for (const [index, id] of ['#marquee-a', '#marquee-b'].entries()) {
    const track = document.querySelector(id);
    track.replaceChildren(...rows[index].map(card));
    const copy = track.cloneNode(true); // a second copy, side by side, makes the loop seamless
    copy.removeAttribute('id');
    track.after(copy);
  }
  section.hidden = false;
}
