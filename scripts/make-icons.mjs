// Makes the app icons in assets/ from the pixel art of the mascot (src/shared/critter.ts).
// Run it again after a change to the pixel art: node scripts/make-icons.mjs
//
// Output:
//   assets/icon.svg              the app icon as a vector (any size)
//   assets/icon.png              the app icon, 512 x 512 (Linux .desktop files, docs)
//   assets/icon.ico              the app icon, 16 to 256 px (Windows shortcuts)
//   assets/tray.png, tray@2x.png the tray icon, 16 and 32 px, no background
import fs from 'fs';
import path from 'path';
import zlib from 'zlib';
import { fileURLToPath } from 'url';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const out = path.join(root, 'assets');

// The pixel art is read from critter.ts, so the icon and the mascot are always the same.
const src = fs.readFileSync(path.join(root, 'src/shared/critter.ts'), 'utf8');
const rowsOf = (block) => [...block.matchAll(/'([.#e]+)'/g)].map((m) => m[1]);
const sprite = rowsOf(src.match(/const SPRITE = \[([\s\S]*?)\];/)[1]);
const legs = rowsOf(src.match(/const LEGS = \[\s*\[([^\]]*)\]/)[1])[0];
const ART = [...sprite, legs];
const COLS = ART[0].length, ROWS = ART.length;

const BODY = [0xd9, 0x77, 0x57];   // BODY_COLOR in critter.ts
const INK = [0x2a, 0x16, 0x10];    // INK in critter.ts (eyes)
const BG = [0x24, 0x24, 0x24];     // the dark grey of the panels

/** The colour of one art cell, or null for an empty cell. */
const cell = (x, y) => {
  const ch = ART[y]?.[x];
  return ch === '#' ? BODY : ch === 'e' ? INK : null;
};

/**
 * Renders the icon into RGBA pixels. With `background`, the mascot sits on a dark rounded square.
 * Each art cell is a whole number of pixels, so the edges stay sharp.
 */
function render(size, background) {
  const px = new Uint8Array(size * size * 4);
  // About 78 % of the width on the background, but never wider than the icon minus 1 px on each side.
  const fit = Math.floor((size - 2) / COLS);
  const scale = Math.max(1, background ? Math.min(fit, Math.round((size * 0.78) / COLS)) : Math.floor(size / COLS));
  const ox = Math.floor((size - COLS * scale) / 2);
  const oy = Math.floor((size - ROWS * scale) / 2) + (background ? Math.round(scale / 2) : 0);
  const radius = size * 0.22;
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const i = (y * size + x) * 4;
      if (background) {
        const a = roundedCoverage(x, y, size, radius);
        if (a > 0) { px.set(BG, i); px[i + 3] = Math.round(a * 255); }
      }
      const c = cell(Math.floor((x - ox) / scale), Math.floor((y - oy) / scale));
      if (c && x >= ox && y >= oy) { px.set(c, i); px[i + 3] = 255; }
    }
  }
  return px;
}

/** Part of pixel (x, y) that is inside the rounded square, from 4 x 4 samples. Gives smooth corners. */
function roundedCoverage(x, y, size, r) {
  let n = 0;
  for (let sy = 0; sy < 4; sy++) {
    for (let sx = 0; sx < 4; sx++) {
      const px = x + (sx + 0.5) / 4, py = y + (sy + 0.5) / 4;
      const cx = Math.min(Math.max(px, r), size - r), cy = Math.min(Math.max(py, r), size - r);
      if ((px - cx) ** 2 + (py - cy) ** 2 <= r * r) n++;
    }
  }
  return n / 16;
}

const CRC = new Uint32Array(256).map((_, n) => {
  let c = n;
  for (let k = 0; k < 8; k++) c = c & 1 ? 0xedb88320 ^ (c >>> 1) : c >>> 1;
  return c >>> 0;
});
const crc32 = (buf) => { let c = 0xffffffff; for (const b of buf) c = CRC[(c ^ b) & 0xff] ^ (c >>> 8); return (c ^ 0xffffffff) >>> 0; };

function png(size, rgba) {
  const chunk = (type, data) => {
    const head = Buffer.alloc(8); head.writeUInt32BE(data.length, 0); head.write(type, 4, 'ascii');
    const crc = Buffer.alloc(4); crc.writeUInt32BE(crc32(Buffer.concat([head.subarray(4), data])), 0);
    return Buffer.concat([head, data, crc]);
  };
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0); ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; ihdr[9] = 6; // 8 bits, RGBA
  const raw = Buffer.alloc(size * (size * 4 + 1));
  for (let y = 0; y < size; y++) Buffer.from(rgba.buffer, y * size * 4, size * 4).copy(raw, y * (size * 4 + 1) + 1);
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr), chunk('IDAT', zlib.deflateSync(raw, { level: 9 })), chunk('IEND', Buffer.alloc(0)),
  ]);
}

/** An .ico file with one PNG image for each size (Windows Vista and later read PNG images in .ico). */
function ico(sizes) {
  const images = sizes.map((s) => png(s, render(s, true)));
  const head = Buffer.alloc(6 + 16 * sizes.length);
  head.writeUInt16LE(1, 2); head.writeUInt16LE(sizes.length, 4);
  let offset = head.length;
  sizes.forEach((s, k) => {
    const e = 6 + 16 * k;
    head[e] = s >= 256 ? 0 : s; head[e + 1] = s >= 256 ? 0 : s;
    head.writeUInt16LE(1, e + 4); head.writeUInt16LE(32, e + 6);
    head.writeUInt32LE(images[k].length, e + 8); head.writeUInt32LE(offset, e + 12);
    offset += images[k].length;
  });
  return Buffer.concat([head, ...images]);
}

function svg() {
  const S = 16, scale = 0.78 * S / COLS;
  const ox = (S - COLS * scale) / 2, oy = (S - ROWS * scale) / 2 + scale / 2;
  const hex = (c) => '#' + c.map((v) => v.toString(16).padStart(2, '0')).join('');
  const rects = [];
  for (let y = 0; y < ROWS; y++) {
    for (let x = 0; x < COLS; x++) {
      const c = cell(x, y);
      if (c) rects.push(`<rect x="${+(ox + x * scale).toFixed(3)}" y="${+(oy + y * scale).toFixed(3)}" width="${+scale.toFixed(3)}" height="${+scale.toFixed(3)}" fill="${hex(c)}"/>`);
    }
  }
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${S} ${S}" shape-rendering="crispEdges">\n`
    + `<rect width="${S}" height="${S}" rx="${S * 0.22}" fill="${hex(BG)}" shape-rendering="geometricPrecision"/>\n${rects.join('\n')}\n</svg>\n`;
}

fs.mkdirSync(out, { recursive: true });
fs.writeFileSync(path.join(out, 'icon.svg'), svg());
fs.writeFileSync(path.join(out, 'icon.png'), png(512, render(512, true)));
fs.writeFileSync(path.join(out, 'icon.ico'), ico([16, 24, 32, 48, 64, 128, 256]));
fs.writeFileSync(path.join(out, 'tray.png'), png(16, render(16, false)));
fs.writeFileSync(path.join(out, 'tray@2x.png'), png(32, render(32, false)));
console.log(`Icons written to ${path.relative(root, out)}/`);
