// Draws the app icons in public/ for "Add to Home Screen" (iPhone) and app
// installs (Android / desktop Chrome): the green square with three rising
// bars from public/icon.png, redrawn at each size so they stay sharp.
//   apple-touch-icon.png   180  full square, no transparency (iOS rounds the
//                               corners itself and turns transparent pixels black)
//   icon-192.png, icon-512.png  rounded square on transparent, like icon.png
//   icon-maskable-512.png  512  full square, bars shrunk into the middle 80%
//                               so Android's circle/squircle masks never cut them
// No dependencies: 4x4 supersampling for smooth edges, PNG written with zlib.
// Run: node scripts/make-icons.mjs
import fs from 'node:fs';
import path from 'node:path';
import zlib from 'node:zlib';
import { fileURLToPath } from 'node:url';

const out = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..', 'public');

// Design units, measured from icon.png: the green square is 236 wide, the bars
// 34 wide on a shared baseline, white at 88% / 94% / 100% over the gradient.
const SQ = 236;
const TOP = [0x34, 0xd3, 0x99]; // gradient, top of the square
const BOTTOM = [0x04, 0x78, 0x57]; // gradient, bottom of the square
const BARS = [
  { x: 50, top: 128, alpha: 0.88 },
  { x: 101, top: 88, alpha: 0.94 },
  { x: 152, top: 46, alpha: 1 },
];
const BAR_W = 34;
const BAR_BOTTOM = 194;
const BAR_R = 6;

/** Inside a rounded rectangle [x0,x1]×[y0,y1] with corner radius r? */
function inRoundRect(px, py, x0, y0, x1, y1, r) {
  if (px < x0 || px > x1 || py < y0 || py > y1) return false;
  const dx = Math.max(x0 + r - px, 0, px - (x1 - r));
  const dy = Math.max(y0 + r - py, 0, py - (y1 - r));
  return dx * dx + dy * dy <= r * r;
}

/**
 * mode 'full': the square fills the canvas; 'rounded': the square sits inset
 * with rounded corners on transparency, as in icon.png; 'maskable': full, with
 * the bars scaled to 80% around the center.
 */
function draw(size, mode) {
  const sqPx = mode === 'rounded' ? (size * SQ) / 256 : size;
  const sqOff = mode === 'rounded' ? (size * 10) / 256 : 0;
  const sqR = mode === 'rounded' ? sqPx * 0.2 : 0;
  const k = sqPx / SQ; // design units → pixels
  const shrink = mode === 'maskable' ? 0.8 : 1;
  const map = (u) => sqOff + (SQ / 2 + (u - SQ / 2) * shrink) * k;
  const bars = BARS.map((b) => ({
    x0: map(b.x),
    x1: map(b.x + BAR_W),
    y0: map(b.top),
    y1: map(BAR_BOTTOM),
    r: BAR_R * k * shrink,
    alpha: b.alpha,
  }));

  const N = 4; // samples per axis
  const rgba = Buffer.alloc(size * size * 4);
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      let r = 0, g = 0, b = 0, a = 0; // premultiplied sums
      for (let sy = 0; sy < N; sy++) {
        for (let sx = 0; sx < N; sx++) {
          const px = x + (sx + 0.5) / N;
          const py = y + (sy + 0.5) / N;
          if (!inRoundRect(px, py, sqOff, sqOff, sqOff + sqPx, sqOff + sqPx, sqR)) continue;
          const t = Math.min(1, Math.max(0, (py - sqOff) / sqPx));
          let cr = TOP[0] + (BOTTOM[0] - TOP[0]) * t;
          let cg = TOP[1] + (BOTTOM[1] - TOP[1]) * t;
          let cb = TOP[2] + (BOTTOM[2] - TOP[2]) * t;
          for (const bar of bars) {
            if (inRoundRect(px, py, bar.x0, bar.y0, bar.x1, bar.y1, bar.r)) {
              cr += (255 - cr) * bar.alpha;
              cg += (255 - cg) * bar.alpha;
              cb += (255 - cb) * bar.alpha;
            }
          }
          r += cr;
          g += cg;
          b += cb;
          a += 1;
        }
      }
      const i = (y * size + x) * 4;
      if (a > 0) {
        rgba[i] = Math.round(r / a);
        rgba[i + 1] = Math.round(g / a);
        rgba[i + 2] = Math.round(b / a);
      }
      rgba[i + 3] = Math.round((a / (N * N)) * 255);
    }
  }
  return png(size, rgba);
}

const CRC = new Int32Array(256).map((_, n) => {
  let c = n;
  for (let j = 0; j < 8; j++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c;
});
function crc32(buf) {
  let c = -1;
  for (const byte of buf) c = CRC[(c ^ byte) & 0xff] ^ (c >>> 8);
  return (c ^ -1) >>> 0;
}
function chunk(type, data) {
  const len = Buffer.alloc(4);
  len.writeUInt32BE(data.length);
  const body = Buffer.concat([Buffer.from(type, 'ascii'), data]);
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(body));
  return Buffer.concat([len, body, crc]);
}
function png(size, rgba) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  const rows = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) {
    rows[y * (size * 4 + 1)] = 0; // filter: none
    rgba.copy(rows, y * (size * 4 + 1) + 1, y * size * 4, (y + 1) * size * 4);
  }
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', zlib.deflateSync(rows, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const icons = [
  ['apple-touch-icon.png', 180, 'full'],
  ['icon-192.png', 192, 'rounded'],
  ['icon-512.png', 512, 'rounded'],
  ['icon-maskable-512.png', 512, 'maskable'],
];
for (const [name, size, mode] of icons) {
  const file = path.join(out, name);
  fs.writeFileSync(file, draw(size, mode));
  console.log(`${name}  ${size}x${size}  ${fs.statSync(file).size} bytes`);
}
