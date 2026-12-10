// Draws the custom Windows installer artwork (build/installerSidebar.bmp 164x314, build/installerHeader.bmp 150x57).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const root = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
const logo = PNG.sync.read(fs.readFileSync(path.join(root, 'tools', 'installer-mark.png')));

const sample = (x, y) => { // bilinear sample of the logo, x/y in 0..1 -> [r,g,b,a]
  const fx = x * (logo.width - 1), fy = y * (logo.height - 1);
  const x0 = Math.floor(fx), y0 = Math.floor(fy), x1 = Math.min(x0 + 1, logo.width - 1), y1 = Math.min(y0 + 1, logo.height - 1);
  const tx = fx - x0, ty = fy - y0, out = [0, 0, 0, 0];
  for (let c = 0; c < 4; c++) {
    const g = (xx, yy) => logo.data[(yy * logo.width + xx) * 4 + c];
    out[c] = (g(x0, y0) * (1 - tx) + g(x1, y0) * tx) * (1 - ty) + (g(x0, y1) * (1 - tx) + g(x1, y1) * tx) * ty;
  }
  return out;
};

function draw(w, h, paint) {
  const px = Buffer.alloc(w * h * 3);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const [r, g, b] = paint(x, y);
    const i = (y * w + x) * 3;
    px[i] = Math.max(0, Math.min(255, r)); px[i + 1] = Math.max(0, Math.min(255, g)); px[i + 2] = Math.max(0, Math.min(255, b));
  }
  return px;
}

function bmp(w, h, px, file) {
  const row = Math.ceil((w * 3) / 4) * 4, size = 54 + row * h, buf = Buffer.alloc(size);
  buf.write('BM'); buf.writeUInt32LE(size, 2); buf.writeUInt32LE(54, 10); buf.writeUInt32LE(40, 14);
  buf.writeInt32LE(w, 18); buf.writeInt32LE(h, 22); buf.writeUInt16LE(1, 26); buf.writeUInt16LE(24, 28); buf.writeUInt32LE(row * h, 34);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const s = (y * w + x) * 3, d = 54 + (h - 1 - y) * row + x * 3;
    buf[d] = px[s + 2]; buf[d + 1] = px[s + 1]; buf[d + 2] = px[s];
  }
  fs.writeFileSync(path.join(root, 'build', file), buf);
}

const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);
const over = (bg, [r, g, b, a]) => mix(bg, [r, g, b], a / 255);
const BG1 = [24, 24, 24], BG2 = [9, 9, 9], ORANGE = [255, 138, 43];

// sidebar: dark gradient, orange glow, big logo, thin orange line
const SW = 164, SH = 314;
bmp(SW, SH, draw(SW, SH, (x, y) => {
  let c = mix(BG1, BG2, y / SH);
  const d = Math.hypot(x - SW / 2, y - 120) / 120;
  c = mix(c, ORANGE, Math.max(0, 1 - d) ** 2 * 0.32);
  const L = 116, lx = (x - (SW - L) / 2) / L, ly = (y - 62) / L;
  if (lx >= 0 && lx < 0.995 && ly >= 0 && ly < 0.995) c = over(c, sample(lx, ly));
  if (y > SH - 5) c = mix(c, ORANGE, 0.9);
  return c;
}), 'installerSidebar.bmp');

// header: dark bar, small logo on the right
const HW = 150, HH = 57;
bmp(HW, HH, draw(HW, HH, (x, y) => {
  let c = mix([30, 30, 30], [14, 14, 14], x / HW);
  const L = 44, lx = (x - (HW - L - 8)) / L, ly = (y - 6) / L;
  if (lx >= 0 && lx < 0.995 && ly >= 0 && ly < 0.995) c = over(c, sample(lx, ly));
  if (y > HH - 3) c = mix(c, ORANGE, 0.9);
  return c;
}), 'installerHeader.bmp');
console.log('installer art written');
