// Draws the Fox Music app icon (waveform on a deep-purple rounded square) to build/icon.png (1024x1024).
// electron-builder converts it to .ico (Windows) and .icns (macOS).
// Usage: node tools/make-icon.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { PNG } from 'pngjs';

const out = path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'build', 'icon.png');
const N = 1024;
const SS = 3; // supersampling per axis for smooth edges
const png = new PNG({ width: N, height: N });

const clamp01 = (x) => Math.max(0, Math.min(1, x));
const mix = (a, b, t) => a.map((v, i) => v + (b[i] - v) * t);

// signed distance to a rounded rectangle centred at (cx, cy)
const sdRound = (x, y, cx, cy, hw, hh, r) => {
  const dx = Math.abs(x - cx) - (hw - r);
  const dy = Math.abs(y - cy) - (hh - r);
  return Math.hypot(Math.max(dx, 0), Math.max(dy, 0)) + Math.min(Math.max(dx, dy), 0) - r;
};

const BG_TOP = [28, 16, 88];
const BG_BOT = [10, 8, 40];
const CYAN = [60, 190, 255];
const PINK = [190, 90, 255];

// bar heights as a fraction of the icon height (centre-weighted waveform)
const bars = [0.2, 0.34, 0.52, 0.72, 0.52, 0.34, 0.2];
const barW = 62;
const gap = 38;
const total = bars.length * barW + (bars.length - 1) * gap;
const x0 = (N - total) / 2;

for (let py = 0; py < N; py++) {
  for (let px = 0; px < N; px++) {
    let r = 0, g = 0, b = 0, a = 0;
    for (let sy = 0; sy < SS; sy++) {
      for (let sx = 0; sx < SS; sx++) {
        const x = px + (sx + 0.5) / SS;
        const y = py + (sy + 0.5) / SS;
        const inside = sdRound(x, y, N / 2, N / 2, N * 0.46, N * 0.46, N * 0.22) < 0;
        if (!inside) continue;
        let c = mix(BG_TOP, BG_BOT, y / N);
        // soft glow behind the waveform
        const glow = clamp01(1 - Math.hypot(x - N / 2, (y - N / 2) * 1.5) / (N * 0.42));
        c = mix(c, [70, 60, 200], glow * 0.35);
        // bars
        for (let i = 0; i < bars.length; i++) {
          const cx = x0 + i * (barW + gap) + barW / 2;
          const h = bars[i] * N * 0.62;
          if (sdRound(x, y, cx, N / 2, barW / 2, h / 2, barW / 2) < 0) {
            c = mix(CYAN, PINK, clamp01((y - (N / 2 - h / 2)) / h));
            break;
          }
        }
        r += c[0]; g += c[1]; b += c[2]; a += 1;
      }
    }
    const i = (py * N + px) * 4;
    const n = SS * SS;
    png.data[i] = a ? r / a : 0;
    png.data[i + 1] = a ? g / a : 0;
    png.data[i + 2] = a ? b / a : 0;
    png.data[i + 3] = Math.round((a / n) * 255);
  }
}
fs.mkdirSync(path.dirname(out), { recursive: true });
fs.writeFileSync(out, PNG.sync.write(png));
console.log('wrote', out);
