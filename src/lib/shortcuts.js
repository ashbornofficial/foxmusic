import { useSyncExternalStore } from 'react';

// Keyboard shortcuts (desktop). Every action has a default key; the user can rebind them in Settings.
const KEY = 'vm-keys-v1';

export const ACTIONS = [
  { id: 'toggle', label: 'Play / pause', def: 'Space' },
  { id: 'seekFwd', label: 'Seek forward 5 s', def: 'ArrowRight' },
  { id: 'seekBack', label: 'Seek back 5 s', def: 'ArrowLeft' },
  { id: 'next', label: 'Next song', def: 'Shift+ArrowRight' },
  { id: 'prev', label: 'Previous song', def: 'Shift+ArrowLeft' },
  { id: 'volUp', label: 'Volume up', def: 'ArrowUp' },
  { id: 'volDown', label: 'Volume down', def: 'ArrowDown' },
  { id: 'mute', label: 'Mute / unmute', def: 'M' },
  { id: 'shuffle', label: 'Shuffle', def: 'S' },
  { id: 'lyrics', label: 'Lyrics', def: 'L' },
  { id: 'sleep', label: 'Sleep timer', def: 'T' },
  { id: 'sound', label: 'Sound studio', def: 'E' },
  { id: 'viz', label: 'Visualizer', def: 'V' },
  { id: 'search', label: 'Search', def: '/' },
];

/** "Ctrl+Shift+K"-style text for a keydown event, or '' when only a modifier is held. */
export function comboOf(e) {
  if (['Control', 'Shift', 'Alt', 'Meta'].includes(e.key)) return '';
  const k = e.key === ' ' ? 'Space' : e.key.length === 1 ? e.key.toUpperCase() : e.key;
  const mods = [];
  if (e.ctrlKey || e.metaKey) mods.push('Ctrl');
  if (e.altKey) mods.push('Alt');
  if (e.shiftKey && (k.length > 1 || !/[a-z]/i.test(k))) mods.push('Shift');
  return [...mods, k].join('+');
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && typeof s === 'object') return s;
  } catch { /* defaults */ }
  return {};
}

let custom = load();
const subs = new Set();

const build = () => {
  const out = {};
  ACTIONS.forEach((a) => { out[a.id] = custom[a.id] || a.def; });
  return out;
};
let snapshot = build();

const persist = () => {
  snapshot = build();
  try { localStorage.setItem(KEY, JSON.stringify(custom)); } catch { /* private mode */ }
  subs.forEach((f) => f());
};

export const getKeys = () => snapshot;

/** Binds `combo` to an action. Returns the label of the action that already uses it (and changes nothing), or ''. */
export function setKey(id, combo) {
  const clash = ACTIONS.find((a) => a.id !== id && snapshot[a.id] === combo);
  if (clash) return clash.label;
  if (combo === ACTIONS.find((a) => a.id === id).def) delete custom[id];
  else custom[id] = combo;
  persist();
  return '';
}

export function resetKey(id) {
  delete custom[id];
  persist();
}

export function resetKeys() {
  custom = {};
  persist();
}

/** Action id for a keydown event, or null. */
export function actionFor(e) {
  const c = comboOf(e);
  return (c && ACTIONS.find((a) => snapshot[a.id] === c)?.id) || null;
}

const subscribe = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};
export function useKeys() {
  return useSyncExternalStore(subscribe, getKeys, getKeys);
}

export const pretty = (c) => c.replace('ArrowRight', '→').replace('ArrowLeft', '←').replace('ArrowUp', '↑').replace('ArrowDown', '↓');
