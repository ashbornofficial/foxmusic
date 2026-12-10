import { useEffect } from 'react';
import { ACCENTS, getTheme, setAccentColor } from './theme';

const DEFAULT = { h: 258, s: 100, l: 68 };
const cache = new Map();

function toHsl(r, g, b) {
  r /= 255; g /= 255; b /= 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const l = (max + min) / 2;
  const d = max - min;
  if (!d) return { h: 0, s: 0, l: l * 100 };
  const s = d / (1 - Math.abs(2 * l - 1));
  let h;
  if (max === r) h = ((g - b) / d) % 6;
  else if (max === g) h = (b - r) / d + 2;
  else h = (r - g) / d + 4;
  return { h: Math.round((h * 60 + 360) % 360), s: s * 100, l: l * 100 };
}

/** Dominant vivid colour of an image URL (or null when it can't be read). */
function dominant(url) {
  if (cache.has(url)) return Promise.resolve(cache.get(url));
  return new Promise((resolve) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => {
      try {
        const c = document.createElement('canvas');
        c.width = c.height = 24;
        const x = c.getContext('2d', { willReadFrequently: true });
        x.drawImage(img, 0, 0, 24, 24);
        const d = x.getImageData(0, 0, 24, 24).data;
        const buckets = new Map();
        for (let i = 0; i < d.length; i += 4) {
          const hsl = toHsl(d[i], d[i + 1], d[i + 2]);
          if (hsl.s < 25 || hsl.l < 18 || hsl.l > 85) continue;
          const key = Math.round(hsl.h / 20);
          const b = buckets.get(key) || { n: 0, h: 0, s: 0 };
          b.n += hsl.s;
          b.h += hsl.h * hsl.s;
          b.s += hsl.s * hsl.s;
          buckets.set(key, b);
        }
        let best = null;
        for (const b of buckets.values()) if (!best || b.n > best.n) best = b;
        const out = best ? { h: Math.round(best.h / best.n), s: 85, l: 66 } : null;
        cache.set(url, out);
        resolve(out);
      } catch {
        resolve(null);
      }
    };
    img.onerror = () => resolve(null);
    img.src = url;
  });
}

function hslToHex(h, s, l) {
  s /= 100; l /= 100;
  const k = (n) => (n + h / 30) % 12;
  const a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return '#' + [f(0), f(8), f(4)].map((x) => x.toString(16).padStart(2, '0')).join('');
}

/** "Accent from album art": tints the UI with the colour of the current cover (only when enabled in Settings -> Themes). */
export function useAccent(coverUrl, enabled) {
  useEffect(() => {
    if (!enabled) return undefined;
    let alive = true;
    const apply = (c) => {
      if (!c) {
        const a = ACCENTS.find((x) => x.id === getTheme().accent) || ACCENTS[1];
        setAccentColor(a.hex, a.dark);
      } else setAccentColor(hslToHex(c.h, c.s, c.l), c.l > 62);
    };
    if (!coverUrl) apply(null);
    else dominant(coverUrl).then((c) => alive && apply(c));
    return () => {
      alive = false;
    };
  }, [coverUrl, enabled]);
}