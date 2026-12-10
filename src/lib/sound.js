import { useSyncExternalStore } from 'react';
import { setEq, setNormalize, setRate } from './engine';

/** Equalizer presets: ten gains in dB for 32 Hz ... 16 kHz. */
export const PRESETS = [
  { id: 'flat', name: 'Flat', g: [0, 0, 0, 0, 0, 0, 0, 0, 0, 0] },
  { id: 'bass', name: 'Bass boost', g: [7, 6, 4.5, 2, 0, 0, 0, 0, 0, 0] },
  { id: 'treble', name: 'Treble boost', g: [0, 0, 0, 0, 0, 1, 3, 5, 6, 7] },
  { id: 'vocal', name: 'Vocal', g: [-3, -2, -1, 1, 4, 5, 4, 2, 0, -1] },
  { id: 'rock', name: 'Rock', g: [5, 4, 2, -1, -2, -1, 2, 4, 5, 5] },
  { id: 'pop', name: 'Pop', g: [-1, 1, 3, 4, 3, 0, -1, -1, 1, 2] },
  { id: 'dance', name: 'Dance / EDM', g: [6, 5, 2, 0, 0, -2, 0, 3, 4, 5] },
  { id: 'acoustic', name: 'Acoustic', g: [3, 3, 2, 1, 1, 1, 2, 3, 3, 2] },
  { id: 'chill', name: 'Chill / Lo-fi', g: [3, 2, 1, 0, -1, -1, -2, -3, -4, -5] },
  { id: 'night', name: 'Night (soft)', g: [2, 1, 0, -1, -1, -1, -2, -3, -3, -4] },
];

/** Speed shortcuts (the pitch moves with the speed for Slowed and Nightcore). */
export const SPEEDS = [
  { id: 'slowed', name: 'Slowed', rate: 0.85, keep: false },
  { id: 'normal', name: 'Normal', rate: 1, keep: true },
  { id: 'fast', name: '1.25x', rate: 1.25, keep: true },
  { id: 'nightcore', name: 'Nightcore', rate: 1.25, keep: false },
];

const KEY = 'vm-sound-v1';
const DEFAULTS = {
  eqOn: false,
  preset: 'flat',
  gains: PRESETS[0].g.slice(),
  norm: false, // volume normalizer
  rate: 1,
  keepPitch: true,
  crossfade: 0, // seconds
  gapless: false,
  autoplay: true, // Auto-DJ: keep playing similar songs when the queue ends
};

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s) return { ...DEFAULTS, ...s, gains: Array.isArray(s.gains) && s.gains.length === 10 ? s.gains : DEFAULTS.gains.slice() };
  } catch { /* defaults */ }
  return { ...DEFAULTS, gains: DEFAULTS.gains.slice() };
}

let state = load();
const subs = new Set();

function apply(s) {
  setEq({ on: s.eqOn, gains: s.gains });
  setNormalize(s.norm);
  setRate(s.rate, s.keepPitch);
}
apply(state);

export const getSound = () => state;

export function setSound(patch) {
  state = { ...state, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ }
  apply(state);
  subs.forEach((f) => f());
}

export function resetSound() {
  setSound({ ...DEFAULTS, gains: DEFAULTS.gains.slice() });
}

const subscribe = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};

export function useSound() {
  return useSyncExternalStore(subscribe, getSound, getSound);
}
