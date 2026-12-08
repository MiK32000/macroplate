import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { describe, test } from 'node:test';
import { ABOUT_NUMBERS, ESTIMATE_SHORT, SOURCE_SHORT } from '../public/js/disclosure.js';

// What the app tells people about its nutrition numbers: they are estimates, and where they come from.

const ROOT = path.resolve(import.meta.dirname, '..');
const read = (...parts) => fs.readFileSync(path.join(ROOT, ...parts), 'utf8');
const walk = (dir) => fs.readdirSync(dir, { withFileTypes: true })
  .flatMap((e) => (e.isDirectory() ? walk(path.join(dir, e.name)) : [path.join(dir, e.name)]));
const all = ABOUT_NUMBERS.map((i) => `${i.lead} ${i.text}`).join(' ');

describe('disclosures', () => {
  test('the app says every number is an estimate, and names the USDA as the source, in short and in full', () => {
    assert.match(ESTIMATE_SHORT, /estimates/);
    assert.match(SOURCE_SHORT, /estimates/);
    assert.match(SOURCE_SHORT, /USDA FoodData Central/);
    assert.match(all, /Estimates, not measurements/);
    assert.match(all, /not medical or dietary advice/);
    assert.match(all, /USDA FoodData Central/);
  });

  test('it explains where each kind of food number comes from, and that the API key stays on the server', () => {
    const leads = ABOUT_NUMBERS.map((i) => i.lead);
    for (const kind of [/Built-in foods/, /Restaurant and packaged-food search/, /update from a label/, /add yourself/]) {
      assert.ok(leads.some((l) => kind.test(l)), `nothing is said about ${kind}`);
    }
    const search = ABOUT_NUMBERS.find((i) => /Restaurant/.test(i.lead)).text;
    assert.match(search, /API key/);
    assert.match(search, /stays on the server/);
    assert.match(search, /never sent to your device/);
  });

  test('the home page says the same: estimates, the USDA, and a key that stays on the server', () => {
    const html = read('public', 'index.html');
    const fine = /<details class="fine">([\s\S]*?)<\/details>/.exec(html)[1];
    assert.match(fine, /All food numbers are estimates/);
    assert.match(fine, /FoodData Central/);
    assert.match(fine, /API key that stays on the server and is never sent to your browser/);
    assert.match(fine, /not medical advice/);
    const footer = /<footer[\s\S]*?<\/footer>/.exec(html)[0];
    assert.match(footer, /estimates/);
    assert.match(footer, /FoodData Central/);
    assert.match(footer, /API key/);
  });

  test('the key itself is never in the pages or scripts that are served (only the fact that there is one)', () => {
    for (const file of walk(path.join(ROOT, 'public')).filter((f) => /\.(js|html|css|json|webmanifest)$/.test(f) && !f.includes(`${path.sep}vendor${path.sep}`))) {
      const src = fs.readFileSync(file, 'utf8');
      const name = path.relative(ROOT, file);
      assert.ok(!/FDC_API_KEY/.test(src), `${name} names the key's variable`);
      assert.ok(!/[?&]api_key=/i.test(src), `${name} puts a key in a URL`);
      assert.ok(!/api\.nal\.usda\.gov/.test(src), `${name} talks to USDA directly`);
    }
  });
});
