import { useSyncExternalStore } from 'react';

// Custom JSON themes: colours / radius / font written into the CSS variables the app already uses.
// { "version": 1, "name": "Night Garden", "vars": { "accent": "#7ee787" }, "dark": { "bg": "#0d1511" }, "light": { ... } }
// `vars` always apply; `dark` / `light` apply on top in that mode. Stored on this device: { on, text }.
const KEY = 'vm-theme-custom-v1';

export const EXAMPLE = `{
  "version": 1,
  "name": "Night Garden",
  "vars": { "accent": "#7ee787", "r": "14px" },
  "dark": {
    "bg": "#0d1511",
    "bg2": "#080d0a",
    "surface": "#0b110e",
    "card": "#16221b",
    "card2": "#1f3026",
    "menu": "#1b2b22",
    "text": "#eaf7ee",
    "dim": "#92ad9b"
  },
  "light": {
    "bg": "#eef7f2",
    "card": "#ffffff",
    "card2": "#dcefe3",
    "text": "#10281a"
  }
}`;

const NAME = /^[a-z0-9-]{1,32}$/;
const VALUE = /^[^{};<>\\]{1,160}$/;
const HEX = /^#[0-9a-f]{6}$/i;

/** Checks a theme text. Returns { ok: true, theme } or { ok: false, error }. */
export function parseTheme(text) {
  let t;
  try {
    t = JSON.parse(text);
  } catch (e) {
    return { ok: false, error: 'Not valid JSON: ' + e.message };
  }
  if (!t || typeof t !== 'object' || Array.isArray(t)) return { ok: false, error: 'The theme must be a JSON object.' };
  for (const sec of ['vars', 'dark', 'light']) {
    if (t[sec] === undefined) continue;
    if (!t[sec] || typeof t[sec] !== 'object' || Array.isArray(t[sec])) return { ok: false, error: `"${sec}" must be an object of names and values.` };
    for (const [k, v] of Object.entries(t[sec])) {
      if (!NAME.test(k)) return { ok: false, error: `"${k}" is not a valid variable name (use lowercase letters, digits, dashes).` };
      if (typeof v !== 'string' || !VALUE.test(v)) return { ok: false, error: `The value of "${k}" is not allowed.` };
      if (k === 'accent' && !HEX.test(v)) return { ok: false, error: '"accent" must be a colour like #7ee787.' };
    }
  }
  if (!t.vars && !t.dark && !t.light) return { ok: false, error: 'Add at least one of "vars", "dark" or "light".' };
  return { ok: true, theme: t };
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && typeof s.text === 'string') return { on: !!s.on, text: s.text };
  } catch { /* none yet */ }
  return { on: false, text: EXAMPLE };
}

let state = load();
const subs = new Set();
let applied = []; // CSS properties this module set on <html>
export const hooks = { reapply: null }; // theme.js registers a function that re-applies the whole theme

export const getCustom = () => state;

export function setCustom(patch) {
  state = { ...state, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ }
  hooks.reapply && hooks.reapply();
  subs.forEach((f) => f());
}

/** Writes the custom theme into <html> (and removes what it wrote last time). `setAccent(hex)` sets the accent family. */
export function applyCustom(root, setAccent) {
  applied.forEach((p) => root.style.removeProperty(p));
  applied = [];
  if (!state.on) return;
  const r = parseTheme(state.text);
  if (!r.ok) return;
  const mode = root.dataset.theme === 'light' ? 'light' : 'dark';
  const merged = { ...(r.theme.vars || {}), ...(r.theme[mode] || {}) };
  for (const [k, v] of Object.entries(merged)) {
    if (k === 'accent') {
      setAccent(v);
      continue;
    }
    const prop = '--' + k;
    root.style.setProperty(prop, v);
    applied.push(prop);
  }
}

const subscribe = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};
export function useCustomTheme() {
  return useSyncExternalStore(subscribe, getCustom, getCustom);
}
