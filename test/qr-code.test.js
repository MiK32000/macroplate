import assert from 'node:assert/strict';
import { describe, test } from 'node:test';
import {
  MAX_BYTES, alignmentPositions, formatBits, qrMatrix, qrPath, reedSolomon,
} from '../public/js/landing/qr-code.js';

// The QR code on the home page is drawn by our own small encoder. These checks have two parts: known
// answers from the standard, and a decoder written here that reads a finished code back the way a phone
// does (fixed squares skipped, mask removed, blocks un-interleaved, error correction re-checked).
// (The same output was also decoded by an independent QR reader while this was written.)

const MASK_TESTS = [
  (x, y) => (x + y) % 2 === 0,
  (x, y) => y % 2 === 0,
  (x, y) => x % 3 === 0,
  (x, y) => (x + y) % 3 === 0,
  (x, y) => (Math.floor(x / 3) + Math.floor(y / 2)) % 2 === 0,
  (x, y) => ((x * y) % 2) + ((x * y) % 3) === 0,
  (x, y) => (((x * y) % 2) + ((x * y) % 3)) % 2 === 0,
  (x, y) => (((x + y) % 2) + ((x * y) % 3)) % 2 === 0,
];
// Level M, from the standard's table of format information: (mask, 15 bits).
const FORMAT_M = [0b101010000010010, 0b101000100100101, 0b101111001111100, 0b101101101001011,
  0b100010111111001, 0b100000011001110, 0b100111110010111, 0b100101010100000];
const BLOCKS = [0, 1, 1, 1, 2, 2, 4, 4, 4, 5, 5];
const ECC = [0, 10, 16, 26, 18, 24, 16, 18, 22, 22, 26];

/** Reads a matrix back into the text it holds, checking the error correction on the way. */
function decode(qr) {
  const { size, version, modules, isFunction } = qr;
  const bits = [];
  for (let right = size - 1; right >= 1; right -= 2) {
    if (right === 6) right = 5;
    for (let vert = 0; vert < size; vert++) {
      for (let j = 0; j < 2; j++) {
        const x = right - j;
        const y = ((right + 1) & 2) === 0 ? size - 1 - vert : vert;
        if (isFunction[y][x]) continue;
        bits.push(modules[y][x] !== MASK_TESTS[qr.mask](x, y)); // un-mask
      }
    }
  }
  const words = [];
  for (let i = 0; i + 8 <= bits.length; i += 8) words.push(bits.slice(i, i + 8).reduce((n, b) => (n << 1) | (b ? 1 : 0), 0));

  const blocks = BLOCKS[version];
  const total = words.length;
  const shortBlocks = blocks - (total % blocks);
  const shortLength = Math.floor(total / blocks);
  const eccLength = ECC[version];
  // The data bytes of all blocks are interleaved first (the later blocks are one byte longer when the
  // total does not divide evenly), then the error-correction bytes of all blocks.
  const dataLengths = Array.from({ length: blocks }, (_, i) => shortLength - eccLength + (i < shortBlocks ? 0 : 1));
  const chunks = dataLengths.map(() => []);
  const checks = dataLengths.map(() => []);
  let at = 0;
  for (let i = 0; i <= shortLength - eccLength; i++) {
    chunks.forEach((chunk, j) => { if (i < dataLengths[j]) chunk.push(words[at++]); });
  }
  for (let i = 0; i < eccLength; i++) checks.forEach((check) => check.push(words[at++]));
  assert.equal(at, total, 'every codeword is accounted for');
  const data = [];
  chunks.forEach((chunk, j) => {
    assert.deepEqual(checks[j], reedSolomon(chunk, eccLength), 'a block fails its error check');
    data.push(...chunk);
  });
  const stream = data.flatMap((w) => Array.from({ length: 8 }, (_, i) => (w >>> (7 - i)) & 1));
  const read = (from, count) => stream.slice(from, from + count).reduce((n, b) => (n << 1) | b, 0);
  assert.equal(read(0, 4), 0b0100, 'byte mode');
  const countBits = version <= 9 ? 8 : 16;
  const length = read(4, countBits);
  const bytes = Array.from({ length }, (_, i) => read(4 + countBits + i * 8, 8));
  return new TextDecoder().decode(Uint8Array.from(bytes));
}

describe('QR code: the standard\'s known answers', () => {
  test('error correction matches the worked example in ISO/IEC 18004', () => {
    const data = [16, 32, 12, 86, 97, 128, 236, 17, 236, 17, 236, 17, 236, 17, 236, 17];
    assert.deepEqual(reedSolomon(data, 10), [165, 36, 212, 193, 237, 54, 199, 135, 44, 85]);
  });

  test('format information for level M matches the standard\'s table', () => {
    for (let mask = 0; mask < 8; mask++) assert.equal(formatBits(mask), FORMAT_M[mask], `mask ${mask}`);
  });

  test('alignment squares sit where the standard puts them', () => {
    assert.deepEqual(alignmentPositions(1), []);
    assert.deepEqual(alignmentPositions(2), [6, 18]);
    assert.deepEqual(alignmentPositions(5), [6, 30]);
    assert.deepEqual(alignmentPositions(7), [6, 22, 38]);
    assert.deepEqual(alignmentPositions(10), [6, 28, 50]);
  });
});

describe('QR code: the picture', () => {
  test('the smallest version that fits is used, up to 213 bytes', () => {
    const versionFor = (n) => qrMatrix('a'.repeat(n)).version;
    assert.equal(versionFor(1), 1);
    assert.equal(versionFor(14), 1);
    assert.equal(versionFor(15), 2);
    assert.equal(versionFor(26), 2);
    assert.equal(versionFor(27), 3);
    assert.equal(versionFor(42), 3);
    assert.equal(versionFor(43), 4);
    assert.equal(versionFor(180), 9);
    assert.equal(versionFor(181), 10);
    assert.equal(versionFor(MAX_BYTES), 10);
    assert.equal(qrMatrix('a').size, 21);
    assert.equal(qrMatrix('a'.repeat(MAX_BYTES)).size, 57);
    assert.throws(() => qrMatrix('a'.repeat(MAX_BYTES + 1)), RangeError);
  });

  test('has the three corner squares, the timing lines and the always-dark square', () => {
    const { size, modules } = qrMatrix('https://example.com/');
    const finder = (x0, y0) => {
      for (let y = 0; y < 7; y++) {
        for (let x = 0; x < 7; x++) {
          const ring = Math.max(Math.abs(x - 3), Math.abs(y - 3));
          assert.equal(modules[y0 + y][x0 + x], ring !== 2, `finder at ${x0},${y0}: ${x},${y}`);
        }
      }
    };
    finder(0, 0);
    finder(size - 7, 0);
    finder(0, size - 7);
    for (let i = 8; i < size - 8; i++) {
      assert.equal(modules[6][i], i % 2 === 0, 'horizontal timing');
      assert.equal(modules[i][6], i % 2 === 0, 'vertical timing');
    }
    assert.equal(modules[size - 8][8], true);
  });

  test('both copies of the format information agree and belong to the chosen mask', () => {
    const qr = qrMatrix('https://macroplate-qjdu.onrender.com/');
    const { size, modules, mask } = qr;
    const first = [];
    for (let i = 0; i <= 5; i++) first.push(modules[i][8]);
    first.push(modules[7][8], modules[8][8], modules[8][7]);
    for (let i = 9; i < 15; i++) first.push(modules[8][14 - i]);
    const second = [];
    for (let i = 0; i < 8; i++) second.push(modules[8][size - 1 - i]);
    for (let i = 8; i < 15; i++) second.push(modules[size - 15 + i][8]);
    const value = (list) => list.reduce((n, bit, i) => n | ((bit ? 1 : 0) << i), 0);
    assert.equal(value(first), formatBits(mask));
    assert.equal(value(second), formatBits(mask));
  });

  test('every length from 1 byte to the maximum reads back exactly, error correction intact', () => {
    const alphabet = 'abcdefghijklmnopqrstuvwxyz0123456789-._~:/?#[]@!$&()*+,;=%ABCDEFGHIJKLMNOPQRSTUVWXYZ';
    for (let n = 1; n <= MAX_BYTES; n++) {
      let text = '';
      for (let i = 0; i < n; i++) text += alphabet[(i * 7 + n * 3) % alphabet.length];
      assert.equal(decode(qrMatrix(text)), text, `length ${n}`);
    }
  });

  test('web addresses and non-English text read back', () => {
    for (const text of ['https://macroplate-qjdu.onrender.com/', 'http://localhost:3000/', 'http://192.168.1.20:3000/', 'Crème brûlée — 你好 🍽️']) {
      assert.equal(decode(qrMatrix(text)), text);
    }
  });

  test('the same text always gives the same code', () => {
    assert.deepEqual(qrMatrix('https://example.com/').modules, qrMatrix('https://example.com/').modules);
  });

  test('the SVG path draws exactly the dark squares', () => {
    const qr = qrMatrix('https://example.com/');
    const d = qrPath(qr, 4);
    const drawn = new Set();
    for (const m of d.matchAll(/M(\d+) (\d+)h(\d+)v1h-\d+z/g)) {
      for (let i = 0; i < Number(m[3]); i++) drawn.add(`${Number(m[1]) - 4 + i},${Number(m[2]) - 4}`);
    }
    let dark = 0;
    for (let y = 0; y < qr.size; y++) {
      for (let x = 0; x < qr.size; x++) {
        if (qr.modules[y][x]) dark++;
        assert.equal(drawn.has(`${x},${y}`), qr.modules[y][x], `square ${x},${y}`);
      }
    }
    assert.equal(drawn.size, dark);
  });
});
