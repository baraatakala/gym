// Draws the app mark (a weight plate on an ink square) into the PNG icons in public/.
// No dependencies: shapes are rasterised with 4×4 supersampling and encoded with node:zlib.
// Run: node scripts/generate-icons.mjs
import { deflateSync, crc32 } from 'node:zlib';
import { writeFileSync } from 'node:fs';

const INK = [0x17, 0x21, 0x2b];
const PLATE = [0xff, 0xc6, 0x29];
// The plate's inner ring: ink at 28% over the plate colour.
const RING = PLATE.map((c, i) => Math.round(c * 0.72 + INK[i] * 0.28));

/** Colour at a point of the 48-unit design grid (see src/components/PlateMark.tsx). */
function sample(x, y, { rounded, scale }) {
  // Background: full square, or a rounded square with transparent corners.
  if (rounded) {
    const r = 12;
    const cx = Math.min(Math.max(x, r), 48 - r);
    const cy = Math.min(Math.max(y, r), 48 - r);
    if ((x - cx) ** 2 + (y - cy) ** 2 > r * r) return null;
  }
  const d = Math.hypot(x - 24, y - 24) / scale;
  if (d <= 4.5) return INK;
  if (d >= 11.75 && d <= 13.25) return RING;
  if (d <= 17) return PLATE;
  return INK;
}

function render(size, options) {
  const ss = 4;
  const rows = [];
  for (let py = 0; py < size; py++) {
    const row = Buffer.alloc(1 + size * 4); // filter byte 0, then RGBA
    for (let px = 0; px < size; px++) {
      let r = 0,
        g = 0,
        b = 0,
        a = 0;
      for (let sy = 0; sy < ss; sy++) {
        for (let sx = 0; sx < ss; sx++) {
          const c = sample(((px + (sx + 0.5) / ss) / size) * 48, ((py + (sy + 0.5) / ss) / size) * 48, options);
          if (!c) continue;
          r += c[0];
          g += c[1];
          b += c[2];
          a += 1;
        }
      }
      const o = 1 + px * 4;
      if (a > 0) {
        row[o] = Math.round(r / a);
        row[o + 1] = Math.round(g / a);
        row[o + 2] = Math.round(b / a);
      }
      row[o + 3] = Math.round((a / (ss * ss)) * 255);
    }
    rows.push(row);
  }
  return png(size, Buffer.concat(rows));
}

function chunk(type, data) {
  const head = Buffer.alloc(8);
  head.writeUInt32BE(data.length, 0);
  head.write(type, 4, 'ascii');
  const crc = Buffer.alloc(4);
  crc.writeUInt32BE(crc32(Buffer.concat([Buffer.from(type, 'ascii'), data])) >>> 0, 0);
  return Buffer.concat([head, data, crc]);
}

function png(size, raw) {
  const ihdr = Buffer.alloc(13);
  ihdr.writeUInt32BE(size, 0);
  ihdr.writeUInt32BE(size, 4);
  ihdr[8] = 8; // bit depth
  ihdr[9] = 6; // RGBA
  return Buffer.concat([
    Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]),
    chunk('IHDR', ihdr),
    chunk('IDAT', deflateSync(raw, { level: 9 })),
    chunk('IEND', Buffer.alloc(0)),
  ]);
}

const out = new URL('../public/', import.meta.url);
const icons = [
  // iOS masks the corners itself, so its icon is full-bleed.
  ['apple-touch-icon.png', 180, { rounded: false, scale: 1 }],
  ['icon-192.png', 192, { rounded: true, scale: 1 }],
  ['icon-512.png', 512, { rounded: true, scale: 1 }],
  // Maskable: full-bleed, plate shrunk to sit well inside the 80% safe zone.
  ['icon-maskable-512.png', 512, { rounded: false, scale: 0.8 }],
];
for (const [name, size, options] of icons) {
  writeFileSync(new URL(name, out), render(size, options));
  console.log(`wrote public/${name}`);
}
