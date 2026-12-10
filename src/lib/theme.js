import { useSyncExternalStore } from 'react';
import { api } from './api';
import { isAndroid } from './platform';
import { applyCustom, hooks as customHooks } from './customTheme';

/** Accent colours offered in Settings -> Themes. `dark: true` = needs dark text on top (bright colours). */
export const ACCENTS = [
  { id: 'blue', name: 'Blue', hex: '#3d8bff' },
  { id: 'green', name: 'Green', hex: '#1ed760', dark: true },
  { id: 'yellow', name: 'Yellow', hex: '#ffd23f', dark: true },
  { id: 'orange', name: 'Orange', hex: '#ff8a2b', dark: true },
  { id: 'red', name: 'Red', hex: '#ff4d57' },
  { id: 'pink', name: 'Pink', hex: '#e155ff' },
  { id: 'violet', name: 'Violet', hex: '#8b6cff' },
  { id: 'cyan', name: 'Cyan', hex: '#22d3ee', dark: true },
  { id: 'coral', name: 'Coral', hex: '#ff6b57' },
  { id: 'teal', name: 'Teal', hex: '#14b8a6', dark: true },
  { id: 'lime', name: 'Lime', hex: '#a3e635', dark: true },
  { id: 'gold', name: 'Gold', hex: '#f5b942', dark: true },
  { id: 'crimson', name: 'Crimson', hex: '#e11d48' },
  { id: 'indigo', name: 'Indigo', hex: '#5b5ff0' },
  { id: 'magenta', name: 'Magenta', hex: '#d946ef' },
  { id: 'sky', name: 'Sky', hex: '#38bdf8', dark: true },
  { id: 'mint', name: 'Mint', hex: '#34d399', dark: true },
];

/** Ready-made looks: they set the background / card colours (see base.css) and pick a matching accent. c = preview colours. */
export const PALETTES = [
  { id: 'default', name: 'Aurora', mode: null, accent: null, c: ['#0c0919', '#2a1f5c'] },
  { id: 'amoled', name: 'AMOLED black', mode: 'dark', accent: 'orange', c: ['#000000', '#141414'] },
  { id: 'midnight', name: 'Midnight', mode: 'dark', accent: 'sky', c: ['#0b1020', '#1b2542'] },
  { id: 'ocean', name: 'Ocean', mode: 'dark', accent: 'teal', c: ['#08171c', '#14323a'] },
  { id: 'forest', name: 'Forest', mode: 'dark', accent: 'mint', c: ['#0d1511', '#1d2e25'] },
  { id: 'rose', name: 'Rose', mode: 'dark', accent: 'pink', c: ['#190f15', '#33202b'] },
  { id: 'sunset', name: 'Sunset', mode: 'dark', accent: 'coral', c: ['#1a110e', '#33211c'] },
  { id: 'mocha', name: 'Mocha', mode: 'dark', accent: 'gold', c: ['#1c1612', '#35291f'] },
  { id: 'nord', name: 'Nord', mode: 'dark', accent: 'sky', c: ['#2e3440', '#434c5e'] },
  { id: 'dracula', name: 'Dracula', mode: 'dark', accent: 'magenta', c: ['#282a36', '#44475a'] },
  { id: 'neon', name: 'Neon night', mode: 'dark', accent: 'magenta', c: ['#0d0618', '#241046'] },
  { id: 'paper', name: 'Paper', mode: 'light', accent: 'orange', c: ['#faf6ef', '#ece3d2'] },
  { id: 'cream', name: 'Cream', mode: 'light', accent: 'coral', c: ['#fff8ee', '#f6e6cf'] },
  { id: 'mintlight', name: 'Mint', mode: 'light', accent: 'teal', c: ['#eef7f2', '#d9ede2'] },
  { id: 'skylight', name: 'Sky', mode: 'light', accent: 'blue', c: ['#eef5fb', '#d8e7f5'] },
  { id: 'lavender', name: 'Lavender', mode: 'light', accent: 'violet', c: ['#f5f1fb', '#e4dbf3'] },
  { id: 'peach', name: 'Peach', mode: 'light', accent: 'orange', c: ['#fff3ec', '#fadfce'] },
];
const palOf = (id) => PALETTES.find((p) => p.id === id) || PALETTES[0];

export const FONTS = [
  { id: 'system', name: 'System default', css: "'Segoe UI Variable', 'Segoe UI', system-ui, -apple-system, 'SF Pro Text', Roboto, sans-serif" },
  { id: 'sf', name: 'SF Pro', css: "-apple-system, BlinkMacSystemFont, 'SF Pro Text', 'SF Pro Display', 'Helvetica Neue', 'Segoe UI', Roboto, sans-serif" },
  { id: 'segoe', name: 'Segoe UI', css: "'Segoe UI Variable', 'Segoe UI', Tahoma, sans-serif" },
  { id: 'roboto', name: 'Roboto', css: "Roboto, 'Helvetica Neue', Arial, sans-serif" },
  { id: 'rounded', name: 'Rounded', css: "ui-rounded, 'SF Pro Rounded', 'Nunito', 'Varela Round', 'Segoe UI', system-ui, sans-serif" },
  { id: 'serif', name: 'Serif', css: "'Iowan Old Style', 'Palatino Linotype', Georgia, 'Times New Roman', serif" },
  { id: 'mono', name: 'Monospace', css: "ui-monospace, 'SF Mono', Consolas, 'Cascadia Mono', monospace" },
];

export const DENSITIES = ['relaxed', 'standard', 'tight'];
export const RADII = [4, 8, 12, 16];

export const DEFAULTS = {
  mode: isAndroid ? 'light' : 'dark', // 'auto' | 'light' | 'dark' (white on Android, dark on desktop)
  accent: 'violet', // "Aurora violet" since the 1.12 design (the old default was orange)
  density: 'standard',
  font: 'system',
  radius: 12,
  anim: true,          // smooth animations
  boldFocus: false,    // bold focus rings
  compactSide: false,  // compact sidebar icons (desktop)
  albumAccent: false,  // tint the accent with the cover of the current song
  palette: 'default',  // see PALETTES
};

const KEY = 'cm-theme-v3';
const OLD_KEY = 'cm-theme'; // the previous light/dark switch

const DESIGN = 2; // 2 = Glass & glow / Aurora violet

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s) {
      // saved before the new design: the old default accent (orange) moves to the new one; any other colour the user chose stays
      if (s.dv !== DESIGN) {
        s.dv = DESIGN;
        // the short-lived "Studio" look was removed: anyone who had it goes back to Aurora; any other look or colour stays
        if (s.palette === 'studio') {
          s.palette = 'default';
          if (!s.albumAccent && s.accent === 'blue') s.accent = 'violet';
          if (s.radius === 8) s.radius = 12;
        } else if (s.accent === 'orange' && !s.albumAccent) s.accent = 'violet';
      }
      return { ...DEFAULTS, ...s };
    }
    const old = localStorage.getItem(OLD_KEY);
    if (old === 'light' || old === 'dark') return { ...DEFAULTS, mode: old };
  } catch {}
  return { ...DEFAULTS };
}

let state = load();
const subs = new Set();
const mq = typeof matchMedia === 'function' ? matchMedia('(prefers-color-scheme: dark)') : null;

export const resolveMode = (s = state) => (palOf(s.palette).mode ? palOf(s.palette).mode : s.mode === 'auto' ? (mq && !mq.matches ? 'light' : 'dark') : s.mode);

const hexToRgb = (h) => [1, 3, 5].map((i) => parseInt(h.slice(i, i + 2), 16));

/** The colour turned `deg` degrees around the colour wheel (same saturation and lightness). */
function rotateHue(r, g, b, deg) {
  const R = r / 255, G = g / 255, B = b / 255;
  const mx = Math.max(R, G, B), mn = Math.min(R, G, B), l = (mx + mn) / 2, d = mx - mn;
  let h = 0, s = 0;
  if (d) {
    s = l > 0.5 ? d / (2 - mx - mn) : d / (mx + mn);
    h = mx === R ? ((G - B) / d + (G < B ? 6 : 0)) : mx === G ? (B - R) / d + 2 : (R - G) / d + 4;
    h *= 60;
  }
  h = (h + deg + 360) % 360;
  const q = l < 0.5 ? l * (1 + s) : l + s - l * s, p = 2 * l - q;
  const f = (t) => { t = (t + 360) % 360 / 360; return t < 1 / 6 ? p + (q - p) * 6 * t : t < 1 / 2 ? q : t < 2 / 3 ? p + (q - p) * (2 / 3 - t) * 6 : p; };
  return [f(h + 120), f(h), f(h - 120)].map((v) => Math.round(v * 255));
}

/** Writes the theme into <html>. Safe to call as often as you like. */
export function applyTheme(s = state) {
  const root = document.documentElement;
  const a = ACCENTS.find((x) => x.id === s.accent) || ACCENTS[3];
  const font = FONTS.find((x) => x.id === s.font) || FONTS[0];
  root.dataset.theme = resolveMode(s);
  root.dataset.density = s.density;
  root.dataset.anim = s.anim ? 'on' : 'off';
  root.dataset.focus = s.boldFocus ? 'bold' : 'normal';
  root.dataset.side = s.compactSide ? 'compact' : 'full';
  root.dataset.palette = s.palette || 'default';
  root.dataset.glass = resolveMode(s) === 'dark' && (s.palette || 'default') === 'default' ? 'on' : 'off'; // frosted panels + glow: the default dark look only
  const st = root.style;
  st.setProperty('--r', s.radius + 'px');
  st.setProperty('--font', font.css);
  if (!s.albumAccent) setAccentColor(a.hex);
  else setAccentColor(/^#[0-9a-f]{6}$/i.test(st.getPropertyValue('--accent')) ? st.getPropertyValue('--accent') : a.hex); // the cover colour stays, its text shade follows the look
  applyCustom(root, (hex) => setAccentColor(hex)); // the user's JSON theme goes on top
  try {
    const light = root.dataset.theme === 'light';
    // see-through: the native minimise / maximise / close buttons sit right on the top bar, whatever look is on (hover colours come from Windows)
    api.win.setOverlay && api.win.setOverlay({ color: 'rgba(0,0,0,0)', symbolColor: light ? '#121212' : '#ffffff' });
  } catch {}
}

/* ---- contrast (WCAG): the accent has to be readable as text and carry a readable label ---- */
const lin = (c) => { c /= 255; return c <= 0.03928 ? c / 12.92 : Math.pow((c + 0.055) / 1.055, 2.4); };
const luminance = ([r, g, b]) => 0.2126 * lin(r) + 0.7152 * lin(g) + 0.0722 * lin(b);
const contrast = (a, b) => { const x = luminance(a), y = luminance(b); return (Math.max(x, y) + 0.05) / (Math.min(x, y) + 0.05); };
const toHex = ([r, g, b]) => '#' + [r, g, b].map((v) => Math.max(0, Math.min(255, v)).toString(16).padStart(2, '0')).join('');

function rgbToHsl([r, g, b]) {
  r /= 255; g /= 255; b /= 255;
  const mx = Math.max(r, g, b), mn = Math.min(r, g, b), l = (mx + mn) / 2, d = mx - mn;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = mx === r ? ((g - b) / d) % 6 : mx === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [(h * 60 + 360) % 360, s, l];
}
function hslToRgb(h, s, l) {
  const k = (n) => (n + h / 30) % 12, a = s * Math.min(l, 1 - l);
  const f = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, Math.min(9 - k(n), 1)))));
  return [f(0), f(8), f(4)];
}

/** "#rrggbb" or "rgb(r g b / a)" (the forms the look files use) -> [r, g, b], blended over `over` when it is see-through. */
function cssColor(v, over) {
  v = String(v || '').trim();
  if (/^#[0-9a-f]{6}$/i.test(v)) return hexToRgb(v);
  const m = /^rgba?\(\s*(\d+)[\s,]+(\d+)[\s,]+(\d+)\s*(?:[/,]\s*([\d.]+)\s*)?\)$/.exec(v);
  if (!m) return null;
  const c = [+m[1], +m[2], +m[3]];
  const a = m[4] === undefined ? 1 : +m[4];
  return a >= 1 ? c : c.map((x, i) => Math.round(x * a + over[i] * (1 - a)));
}

/** The panel colour text sits on the least comfortably: the lightest card in dark looks, the darkest card in light ones. */
function surfaceColor(dark) {
  try {
    const cs = getComputedStyle(document.documentElement);
    const bg = cssColor(cs.getPropertyValue('--bg'), dark ? [12, 9, 25] : [244, 244, 246]) || (dark ? [18, 18, 18] : [244, 244, 246]);
    const card2 = cssColor(cs.getPropertyValue('--card2'), bg);
    if (card2) return card2;
  } catch { /* no styles yet */ }
  return dark ? [44, 38, 62] : [232, 232, 238];
}

/** The accent, lightened (dark looks) or darkened (light looks) until it reads as text: 5.5:1 / 5:1 on the panel colour. */
function readableInk(rgb, dark) {
  const surface = surfaceColor(dark);
  const target = dark ? 5.5 : 5;
  const [h, s, l0] = rgbToHsl(rgb);
  let l = l0;
  let c = rgb;
  for (let n = 0; contrast(c, surface) < target && n < 50; n++) {
    l = dark ? Math.min(0.97, l + 0.02) : Math.max(0.05, l - 0.02);
    c = hslToRgb(h, s, l);
  }
  return c;
}

/** Sets --accent and everything derived from it. (The old second argument is ignored: the label colour is chosen by contrast.) */
export function setAccentColor(hex) {
  const root = document.documentElement;
  const st = root.style;
  const [r, g, b] = hexToRgb(hex);
  st.setProperty('--accent', hex);
  st.setProperty('--accent-rgb', `${r} ${g} ${b}`);
  // a second colour next to the accent (hue turned by ~42 degrees): gradients, glow and the page background use the pair
  const [r2, g2, b2] = rotateHue(r, g, b, 42);
  st.setProperty('--accent2', `rgb(${r2} ${g2} ${b2})`);
  st.setProperty('--accent2-rgb', `${r2} ${g2} ${b2}`);
  // label on an accent-coloured button: black or white, whichever reads better
  st.setProperty('--on-accent', contrast([r, g, b], [12, 12, 12]) >= contrast([r, g, b], [255, 255, 255]) ? '#0c0c0c' : '#ffffff');
  // the accent as text / icon colour (active tab, links, highlights)
  st.setProperty('--accent-ink', toHex(readableInk([r, g, b], root.dataset.theme !== 'light')));
}

export function getTheme() {
  return state;
}

export function setTheme(patch) {
  state = { ...state, ...patch };
  try {
    localStorage.setItem(KEY, JSON.stringify(state));
  } catch {}
  applyTheme(state);
  subs.forEach((f) => f());
}

export function resetTheme() {
  setTheme({ ...DEFAULTS });
}

const subscribe = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};

export function useTheme() {
  return useSyncExternalStore(subscribe, getTheme, getTheme);
}

// follow the OS when mode = auto
if (mq) mq.addEventListener?.('change', () => state.mode === 'auto' && (applyTheme(state), subs.forEach((f) => f())));

customHooks.reapply = () => applyTheme(state);

// apply as early as possible (before React renders) to avoid a colour flash
if (typeof document !== 'undefined') applyTheme(state);
