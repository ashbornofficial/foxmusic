import { useSyncExternalStore } from 'react';

/** The little profile in the top bar: name, the line under it and the picture. Everything is optional; the defaults are what the app always showed. */
export const PROFILE_DEFAULTS = {
  name: 'Music Lover',
  line: 'Premium',
  star: true, // the crown icon before the line
  avatar: { type: 'default', color: '#3d8bff', emoji: '🎧', photo: '' }, // type: default | photo | emoji | initials
};

export const AVATAR_COLORS = ['#3d8bff', '#8b6cff', '#e155ff', '#ff4d57', '#ff8a2b', '#f5b942', '#34d399', '#14b8a6'];
export const AVATAR_EMOJIS = ['🎧', '🎵', '🎸', '🥁', '🎹', '🎤', '🔥', '🌙', '🦊', '🐼', '🚀', '😎'];

const KEY = 'vm-profile-v1';

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY) || 'null');
    if (s && typeof s === 'object') return { ...PROFILE_DEFAULTS, ...s, avatar: { ...PROFILE_DEFAULTS.avatar, ...(s.avatar || {}) } };
  } catch { /* first run or blocked storage */ }
  return { ...PROFILE_DEFAULTS, avatar: { ...PROFILE_DEFAULTS.avatar } };
}

let state = load();
const subs = new Set();

export const getProfile = () => state;

export function setProfile(patch) {
  state = { ...state, ...patch, avatar: { ...state.avatar, ...(patch.avatar || {}) } };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* storage full: the change still shows until the app closes */ }
  subs.forEach((f) => f());
}

export function resetProfile() {
  state = { ...PROFILE_DEFAULTS, avatar: { ...PROFILE_DEFAULTS.avatar } };
  try { localStorage.removeItem(KEY); } catch { /* ignore */ }
  subs.forEach((f) => f());
}

const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const useProfile = () => useSyncExternalStore(subscribe, getProfile, getProfile);

/** "Ashborn Dev" -> "AD", "fox" -> "F". */
export function initialsOf(name) {
  const w = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!w.length) return '?';
  return (w.length > 1 ? w[0][0] + w[1][0] : w[0].slice(0, 1)).toUpperCase();
}

/** A picked photo, scaled down to 256 px (a square crop from the middle) so it stays a few KB in storage. Resolves to a data: URL. */
export function photoFromFile(file) {
  return new Promise((resolve, reject) => {
    if (!file || !/^image\//.test(file.type)) { reject(new Error('Pick an image file')); return; }
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      try {
        const s = Math.min(img.naturalWidth, img.naturalHeight);
        const c = document.createElement('canvas');
        c.width = c.height = 256;
        c.getContext('2d').drawImage(img, (img.naturalWidth - s) / 2, (img.naturalHeight - s) / 2, s, s, 0, 0, 256, 256);
        resolve(c.toDataURL('image/jpeg', 0.86));
      } catch (e) { reject(e); } finally { URL.revokeObjectURL(url); }
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error('That image could not be opened')); };
    img.src = url;
  });
}
