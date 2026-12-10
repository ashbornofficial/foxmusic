import { useSyncExternalStore } from 'react';

// Wake-up alarm settings (this device only).
const KEY = 'vm-alarm-v1';
export const DAYS = ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'];

const DEFAULTS = {
  on: false,
  time: '07:00', // 24 h "HH:MM"
  days: [1, 2, 3, 4, 5, 6, 0], // 0 = Sunday
  source: 'liked', // 'liked' | 'recent' | 'all' | 'playlist:<id>' | 'auto' (YouTube morning songs)
  fadeSec: 90, // volume rises from 0 to full over this many seconds
  snoozeMin: 10,
};

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s) return { ...DEFAULTS, ...s };
  } catch { /* defaults */ }
  return { ...DEFAULTS };
}

let state = load();
const subs = new Set();
export const getAlarm = () => state;

export function setAlarm(patch) {
  state = { ...state, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ }
  subs.forEach((f) => f());
}

/** The next time the alarm should ring (ms since epoch), or 0 when it is off / has no days. */
export function nextRing(s = state, from = Date.now()) {
  if (!s.on || !s.days.length) return 0;
  const [h, m] = s.time.split(':').map((x) => parseInt(x, 10));
  for (let add = 0; add < 8; add++) {
    const d = new Date(from);
    d.setDate(d.getDate() + add);
    d.setHours(h || 0, m || 0, 0, 0);
    if (d.getTime() > from && s.days.includes(d.getDay())) return d.getTime();
  }
  return 0;
}

const subscribe = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};

export function useAlarm() {
  return useSyncExternalStore(subscribe, getAlarm, getAlarm);
}
