import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import fs from 'node:fs';
import path from 'node:path';
import { after, before, describe, test } from 'node:test';
import { createApp, importMapHashes, ROOT } from '../server/app.js';
import { openDb } from '../server/db.js';
import { TRY_PHRASES } from '../public/js/landing/demo-meals.js';
import { EXAMPLES } from '../public/js/landing/label-demo-data.js';
import { EXAMPLES as MODEL_EXAMPLES } from '../public/js/landing/model-demo-data.js';
import { MODEL_CHOICES } from '../public/js/model-choices.js';

// The pages themselves: the home page (/), the app (/app/), and what they are allowed to load.

const PUBLIC = path.join(ROOT, 'public');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const pages = walk(PUBLIC).filter((f) => f.endsWith('.html'));
const read = (file) => fs.readFileSync(file, 'utf8');

describe('pages', () => {
  let server;
  let base;
  let db;

  before(async () => {
    db = await openDb({ file: ':memory:' });
    const app = createApp({ db, pepper: 'test-pepper-test-pepper-test-pepper-1234', bcryptRounds: 4 });
    server = app.listen(0, '127.0.0.1');
    await new Promise((resolve) => server.once('listening', resolve));
    base = `http://127.0.0.1:${server.address().port}`;
  });

  after(async () => {
    await new Promise((resolve) => server.close(resolve));
    await db.close();
  });

  test('/ is the home page, with the Log in and Sign up pop-up', async () => {
    const res = await fetch(`${base}/`);
    assert.equal(res.status, 200);
    const html = await res.text();
    assert.match(html, /<dialog id="auth-dialog"/);
    assert.match(html, /data-auth="login"/);
    assert.match(html, /data-auth="register"/);
    assert.ok(!html.includes('id="app-view"'), 'the app is not on the home page');
  });

  test('the pop-up has a QR code tab, next to Sign up, with a place for the plain-text address', async () => {
    const html = await (await fetch(`${base}/`)).text();
    const tabs = [...html.matchAll(/<button class="tab" id="(tab-[a-z]+)"/g)].map((m) => m[1]);
    assert.deepEqual(tabs, ['tab-login', 'tab-register', 'tab-qr']);
    assert.match(html, /id="panel-qr"/);
    assert.match(html, /id="qr-box"/);
    assert.match(html, /id="qr-link"/);
  });

  test('the home page holds its places from the first paint, so nothing moves when the demos load', async () => {
    const html = await (await fetch(`${base}/`)).text();
    // The food strip is in the layout from the start (its pictures arrive later), not hidden until they do.
    assert.match(html, /<section class="gallery" id="foods"[^>]*data-start-on-view>/);
    assert.ok(!/<section class="gallery" id="foods"[^>]*\shidden/.test(html), 'the food strip is hidden until its pictures load');
    // Sections whose CSS animations wait for a first look.
    for (const id of ['foods', 'privacy', 'start']) assert.match(html, new RegExp(`id="${id}"[^>]*data-start-on-view`), id);
    // The "Try" buttons are in the page itself (the hero card does not grow when JS adds them) and say what the demo plays.
    const buttonsIn = (id) => [...new RegExp(`id="${id}">([\\s\\S]*?)</span>`).exec(html)[1].matchAll(/<button class="try-btn" type="button">([^<]+)<\/button>/g)].map((m) => m[1]);
    assert.deepEqual(buttonsIn('try-buttons'), TRY_PHRASES);
    // The label demo's buttons are in the page too, and name the sample labels it plays.
    assert.deepEqual(buttonsIn('ld-buttons'), EXAMPLES.map((e) => e.button));
    const css = read(path.join(PUBLIC, 'css', 'site.css'));
    assert.match(css, /\[data-start-on-view\]:not\(\.running\)[\s\S]*animation-play-state: paused/);
    // .live is the "LIVE DEMO" badge's style: sections must not be given that class.
    assert.ok(!read(path.join(PUBLIC, 'js', 'landing', 'first-view.js')).includes("classList.add('live')"));
  });

  test('the home page has the nutrition-label demo: every place its script fills in is in the page, and the nav reaches it', async () => {
    const html = await (await fetch(`${base}/`)).text();
    assert.match(html, /<section class="labels" id="labels"/);
    assert.match(html, /<a href="#labels">Labels<\/a>/);
    assert.match(html, /Photo is deleted after transcribing/);
    assert.match(html, /id="label-demo"[^>]*role="group"/);
    const script = read(path.join(PUBLIC, 'js', 'landing', 'label-demo.js'));
    const wanted = new Set([...script.matchAll(/\$\('#([a-z-]+)'\)/g)].map((m) => m[1]));
    for (const id of wanted) assert.ok(html.includes(`id="${id}"`), `label-demo.js needs #${id}, which the page does not have`);
    assert.ok(wanted.size >= 12, `only ${wanted.size} places were found in label-demo.js`);
    for (const key of ['servingGrams', 'calories', 'protein', 'carbs', 'fat']) assert.ok(html.includes(`data-field="${key}"`), key);
    // The page starts it, once the section has been looked at, and it plays no sound and loads nothing from outside.
    assert.match(read(path.join(PUBLIC, 'js', 'landing.js')), /initLabelDemo\(\{ seen: seen\.labels \}\)/);
  });

  test('the home page has the look-picker demo after "Your plate, your colors": every place its script fills in is in the page, and the nav reaches it', async () => {
    const html = await (await fetch(`${base}/`)).text();
    const at = (marker) => html.indexOf(marker);
    assert.ok(at('<section class="looks" id="looks"') > 0);
    assert.ok(at('<section class="looks" id="looks"') < at('<section class="models" id="models"'), 'after the colors section');
    assert.ok(at('<section class="models" id="models"') < at('id="privacy"'), 'before the privacy band');
    assert.match(html, /<a href="#models">Your foods<\/a>/);
    assert.match(html, /id="model-demo"[^>]*role="group"/);
    const script = read(path.join(PUBLIC, 'js', 'landing', 'model-demo.js'));
    const wanted = new Set([...script.matchAll(/\$\('#([a-z-]+)'\)/g)].map((m) => m[1]));
    for (const id of wanted) assert.ok(html.includes(`id="${id}"`), `model-demo.js needs #${id}, which the page does not have`);
    assert.ok(wanted.size >= 10, `only ${wanted.size} places were found in model-demo.js`);
    // Its "Try" buttons are in the page itself and name the sample foods it plays (the page writes ’ as an entity).
    const buttons = [...new RegExp('id="md-buttons">([\\s\\S]*?)</span>').exec(html)[1].matchAll(/<button class="try-btn" type="button">([^<]+)<\/button>/g)]
      .map((m) => m[1].replaceAll('&rsquo;', '’'));
    assert.deepEqual(buttons, MODEL_EXAMPLES.map((e) => e.button));
    // The page says how many looks there are, and it is the number the picker really has.
    assert.ok(html.includes(`${MODEL_CHOICES.length} looks`), `the page should say "${MODEL_CHOICES.length} looks"`);
    assert.match(read(path.join(PUBLIC, 'js', 'landing.js')), /initModelDemo\(\{ seen: seen\.models/);
  });

  test('the app has the look-picker pop-up for custom foods, and the picker shows the same models without loading anything from outside', async () => {
    const html = await (await fetch(`${base}/app/`)).text();
    assert.match(html, /<dialog id="models"/);
    for (const id of ['models-title', 'models-body', 'models-close']) assert.match(html, new RegExp(`id="${id}"`), id);
    assert.ok(!(await (await fetch(`${base}/`)).text()).includes('id="models-body"'), 'only the app has the pop-up');
    for (const file of ['carousel-math.js', 'model-choices.js', 'model-carousel.js', 'model-ring-3d.js', 'model-dialog.js', 'landing/model-demo.js', 'landing/model-demo-data.js']) {
      const res = await fetch(`${base}/js/${file}`);
      assert.equal(res.status, 200, file);
      const source = await res.text();
      assert.ok(!/https?:\/\//.test(source.replace(/\/\/.*$/gm, '')), `${file} should not name another site`);
    }
    // The picker is a plain list of the models the app has: no new third-party code, nothing inline.
    const ring = read(path.join(PUBLIC, 'js', 'model-ring-3d.js'));
    assert.ok(!/innerHTML|cssText|setAttribute\('style'/.test(ring + read(path.join(PUBLIC, 'js', 'model-carousel.js')) + read(path.join(PUBLIC, 'js', 'model-dialog.js'))));
    // Left means the item on the left, with the arrow keys and with a swipe.
    const carousel = read(path.join(PUBLIC, 'js', 'model-carousel.js'));
    assert.match(carousel, /ArrowLeft/);
    assert.match(carousel, /ArrowRight/);
    assert.match(read(path.join(PUBLIC, 'css', 'styles.css')), /\.mc-stage\s*\{[^}]*touch-action:\s*pan-y/);
  });

  test('a custom food is kept in Your foods: every place that adds one asks the chooser to keep it, and Settings lists them', async () => {
    const js = (...parts) => read(path.join(PUBLIC, 'js', ...parts));
    // Where a food is added from the chooser (log, plan, and the two places the voice review uses it), the food is kept.
    assert.match(js('sheet.js'), /await picker\.remember\(\)/);
    assert.match(js('sheet.js'), /picker\.remember\(\)\.then/);
    assert.equal((js('voice-view.js').match(/picker\.remember\(\)/g) ?? []).length, 2);
    // The chooser keeps only a "Custom food", through the on-device data API (nothing goes to the server).
    const picker = js('picker.js');
    assert.match(picker, /api\.rememberCustomFood\(food\)/);
    assert.match(picker, /selected\.kind === 'custom' \? food : null/);
    assert.ok(!/fetch\(/.test(js('data', 'custom-foods.js')) && !/fetch\(/.test(js('my-foods.js')), 'saved foods never touch the network');
    // They are loaded when the app opens and let go when it is left.
    const app = js('app.js');
    assert.match(app, /useMyFoods\(\(await api\.customFoods\(\)\)\.foods\)/);
    assert.match(app, /useMyFoods\(\{\}\)/);
    // Settings has the section, and its photo button is the label reader's.
    const settings = js('settings-view.js');
    assert.match(settings, /section\('Your foods'/);
    assert.match(settings, /startOwnFoodLabel/);
    assert.match(settings, /editOwnFood/);
    assert.match(settings, /api\.removeCustomFood/);
    const label = js('label-view.js');
    assert.match(label, /export async function startOwnFoodLabel/);
    assert.match(label, /api\.saveCustomFood\(food\.id/);
    // The label reader's own pages (the pop-up and its first-use warning) serve the saved foods too: no new pop-up is needed.
    const html = await (await fetch(`${base}/app/`)).text();
    for (const id of ['label', 'label-title', 'label-body', 'label-warn']) assert.match(html, new RegExp(`id="${id}"`), id);
  });

  test('the app lives at /app/ (and /app goes there), and no longer holds the sign-in form', async () => {
    const redirect = await fetch(`${base}/app`, { redirect: 'manual' });
    assert.ok([301, 302, 308].includes(redirect.status));
    assert.equal(new URL(redirect.headers.get('location'), base).pathname, '/app/');

    const html = await (await fetch(`${base}/app/`)).text();
    assert.match(html, /id="app-view"/);
    assert.ok(!html.includes('id="auth-view"'));
    assert.ok(!html.includes('id="form-login"'));
  });

  test('on a phone the app does not zoom on a double tap or reload when pulled down, and can confirm a planned meal', async () => {
    const html = await (await fetch(`${base}/app/`)).text();
    assert.match(html, /<html[^>]*class="is-app"/);
    assert.match(html, /<dialog id="eat"/);
    assert.match(html, /id="hero-clear"/);
    assert.ok(!/class="is-app"/.test(await (await fetch(`${base}/`)).text()), 'only the app is locked down; the home page scrolls normally');
    const css = read(path.join(PUBLIC, 'css', 'styles.css'));
    assert.match(css, /\*\s*\{\s*touch-action:\s*manipulation/);
    assert.match(css, /html\.is-app,\s*html\.is-app body\s*\{\s*overscroll-behavior:\s*none/);
  });

  test('a food can be updated from a photo of its label: the pop-ups are in the app, the reader is served, and only it may run WebAssembly', async () => {
    const html = await (await fetch(`${base}/app/`)).text();
    for (const id of ['label-warn', 'label-warn-body', 'label', 'label-body', 'label-close']) assert.match(html, new RegExp(`id="${id}"`), id);
    assert.ok(!(await (await fetch(`${base}/`)).text()).includes('id="label"'), 'only the app has the label pop-ups');
    const settings = read(path.join(PUBLIC, 'js', 'settings-view.js'));
    assert.match(settings, /Update a food from its label/);

    // The text reader, its WebAssembly core and its English data come from this site (nothing from another one).
    for (const file of ['dist/tesseract.esm.min.js', 'dist/worker.min.js', 'lang/eng.traineddata.gz']) {
      const res = await fetch(`${base}/vendor/tesseract/${file}`);
      assert.equal(res.status, 200, file);
      await res.arrayBuffer();
    }
    const core = await fetch(`${base}/vendor/tesseract/core/tesseract-core-lstm.wasm.js`);
    assert.equal(core.status, 200);
    await core.arrayBuffer();

    // Only the reader's own files may compile WebAssembly; pages (and everything else) keep the strict policy.
    const reader = (await fetch(`${base}/vendor/tesseract/dist/worker.min.js`)).headers.get('content-security-policy');
    assert.match(reader, /script-src 'self' 'wasm-unsafe-eval'/);
    assert.ok(!/unsafe-eval(?!')|'unsafe-eval'|unsafe-inline/.test(reader));
    for (const url of ['/', '/app/', '/js/app.js', '/vendor/three/']) {
      const csp = (await fetch(`${base}${url}`)).headers.get('content-security-policy');
      assert.ok(csp && !csp.includes('wasm-unsafe-eval'), `${url} must not be allowed to run WebAssembly`);
    }
  });

  test('the installed app starts on /app/', () => {
    const manifest = JSON.parse(read(path.join(PUBLIC, 'manifest.webmanifest')));
    assert.equal(manifest.start_url, '/app/');
  });

  test('every inline importmap is allowed by the Content-Security-Policy, by hash', async () => {
    const csp = (await fetch(`${base}/`)).headers.get('content-security-policy');
    const hashes = importMapHashes();
    assert.ok(hashes.length >= 1);
    for (const file of pages) {
      for (const m of read(file).matchAll(/<script type="importmap">([\s\S]*?)<\/script>/g)) {
        const hash = `'sha256-${crypto.createHash('sha256').update(m[1]).digest('base64')}'`;
        assert.ok(csp.includes(hash), `${path.relative(PUBLIC, file)} importmap is not in the CSP`);
      }
    }
    assert.match(csp, /script-src 'self' /);
    assert.ok(!/unsafe-inline|unsafe-eval/.test(csp));
  });

  test('pages follow the CSP: no inline styles or scripts, nothing from another site', () => {
    for (const file of pages) {
      const html = read(file);
      const name = path.relative(PUBLIC, file);
      assert.ok(!/\sstyle\s*=/.test(html), `${name} has a style attribute`);
      assert.ok(!/<style[\s>]/i.test(html), `${name} has a <style> block`);
      assert.ok(!/\son[a-z]+\s*=\s*["']/i.test(html), `${name} has an inline event handler`);
      const inline = [...html.matchAll(/<script(?![^>]*\bsrc=)([^>]*)>/g)].filter((m) => !/type="importmap"/.test(m[1]));
      assert.equal(inline.length, 0, `${name} has an inline script`);
      assert.ok(!/(?:src|href|action)\s*=\s*["']https?:\/\//i.test(html), `${name} loads something from another site`);
    }
  });

  test('scripts never build styles or markup from strings (the CSP would refuse the styles)', () => {
    for (const file of walk(path.join(PUBLIC, 'js')).filter((f) => f.endsWith('.js'))) {
      const src = read(file);
      const name = path.relative(PUBLIC, file);
      assert.ok(!/setAttribute\(\s*['"]style['"]/.test(src), `${name} sets a style attribute`);
      assert.ok(!/\.cssText\b/.test(src), `${name} uses cssText`);
      assert.ok(!/\.innerHTML\b|insertAdjacentHTML/.test(src), `${name} writes HTML from a string`);
    }
  });

  test('everything the pages and scripts ask for exists', async () => {
    const missing = [];
    const seen = new Set();
    const check = async (url, from) => {
      if (seen.has(url)) return;
      seen.add(url);
      const res = await fetch(base + url);
      if (res.status !== 200) missing.push(`${from} -> ${url} (${res.status})`);
    };
    for (const file of pages) {
      for (const m of read(file).matchAll(/(?:src|href)="(\/[^"#?]+)"/g)) await check(m[1], path.relative(PUBLIC, file));
    }
    for (const file of walk(path.join(PUBLIC, 'js')).filter((f) => f.endsWith('.js'))) {
      const src = read(file);
      for (const m of src.matchAll(/(?:import|export)\s[^'"`;]*?from\s*['"]([^'"]+)['"]|import\s*\(\s*['"]([^'"]+)['"]\s*\)|import\s*['"]([^'"]+)['"]/g)) {
        const spec = m[1] || m[2] || m[3];
        if (!spec.startsWith('.')) continue; // "three" and "three/addons/..." come from the importmap
        const url = `/${path.relative(PUBLIC, path.resolve(path.dirname(file), spec)).split(path.sep).join('/')}`;
        await check(url, path.relative(PUBLIC, file));
      }
    }
    // the importmap's targets
    await check('/vendor/three/build/three.module.js', 'importmap');
    await check('/vendor/three/examples/jsm/environments/RoomEnvironment.js', 'importmap');
    assert.deepEqual(missing, []);
    assert.ok(seen.size > 40, `only ${seen.size} references were checked`);
  });
});
