import { useSyncExternalStore } from 'react';

// Listening stats, kept on this device only (localStorage): seconds per song and per day, and how many times a song was played.
const KEY = 'vm-stats-v1';
const MAX_TRACKS = 600;

const today = () => {
  const d = new Date();
  return d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
};

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (s && s.tracks && s.days) return s;
  } catch { /* none yet */ }
  return { first: Date.now(), tracks: {}, days: {} };
}

let data = load();
let version = 0;
let dirty = false;
const subs = new Set();

const slimCover = (c) => (typeof c === 'string' && c.length < 300 ? c : null);
const entry = (t) => {
  let e = data.tracks[t.id];
  if (!e) e = data.tracks[t.id] = { t: t.title, a: t.artist, c: slimCover(t.cover), n: 0, s: 0, l: 0 };
  else if (!e.c) e.c = slimCover(t.cover);
  return e;
};

function save() {
  if (!dirty || (typeof window !== 'undefined' && window.__vmRestoring)) return; // restoring a backup: keep what was restored
  dirty = false;
  const ids = Object.keys(data.tracks);
  if (ids.length > MAX_TRACKS) {
    // keep the most played ones
    ids.sort((a, b) => data.tracks[b].s - data.tracks[a].s).slice(MAX_TRACKS).forEach((id) => delete data.tracks[id]);
  }
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* storage full or private mode */ }
}

function changed() {
  dirty = true;
  version++;
  subs.forEach((f) => f());
}

if (typeof window !== 'undefined') {
  setInterval(save, 15000);
  document.addEventListener('visibilitychange', () => document.visibilityState === 'hidden' && save());
  window.addEventListener('pagehide', save);
}

/** `dt` seconds of listening to `track` were just played. */
export function tick(track, dt) {
  if (!track || !track.id || !(dt > 0)) return;
  const e = entry(track);
  e.s += dt;
  e.l = Date.now();
  data.days[today()] = (data.days[today()] || 0) + dt;
  const hr = data.hours || (data.hours = new Array(24).fill(0));
  hr[new Date().getHours()] += dt;
  dirty = true; // no re-render for every tick; views read on their own timer
}

/** A song counted as "played" (30 seconds or half of it). */
export function play(track) {
  if (!track || !track.id) return;
  entry(track).n += 1;
  changed();
}

export function resetStats() {
  data = { first: Date.now(), tracks: {}, days: {}, hours: new Array(24).fill(0) };
  dirty = true;
  save();
  version++;
  subs.forEach((f) => f());
}

/** Everything the Stats screen needs. */
export function summary() {
  const tracks = Object.entries(data.tracks).map(([id, v]) => ({ id, ...v }));
  const totalSec = Object.values(data.days).reduce((a, b) => a + b, 0);
  const plays = tracks.reduce((a, t) => a + t.n, 0);
  const topSongs = tracks.filter((t) => t.s > 20).sort((a, b) => b.s - a.s).slice(0, 5);
  const byArtist = {};
  tracks.forEach((t) => {
    if (!t.a || t.a === 'Unknown Artist' || t.a === 'YouTube') return;
    const a = (byArtist[t.a] = byArtist[t.a] || { name: t.a, s: 0, n: 0, c: null });
    a.s += t.s;
    a.n += t.n;
    if (!a.c && t.c) a.c = t.c;
  });
  const topArtists = Object.values(byArtist).sort((a, b) => b.s - a.s).slice(0, 5);
  // last 7 days (oldest first)
  const week = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date();
    d.setDate(d.getDate() - i);
    const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    week.push({ key: k, label: d.toLocaleDateString(undefined, { weekday: 'short' }), sec: data.days[k] || 0 });
  }
  // streak = consecutive days with music, counting back from today (today may still be empty)
  let streak = 0;
  const d = new Date();
  for (let i = 0; i < 400; i++) {
    const k = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
    if ((data.days[k] || 0) >= 30) streak++;
    else if (i > 0) break;
    d.setDate(d.getDate() - 1);
  }
  const weekSec = week.reduce((a, b) => a + b.sec, 0);
  const best = week.reduce((a, b) => (b.sec > a.sec ? b : a), week[0]);
  // time of day (only counted since this version, older listening has no hour)
  const hours = (data.hours || []).slice(0, 24);
  while (hours.length < 24) hours.push(0);
  // average listening per weekday (Mon..Sun) over every day that has listening
  const dow = Array.from({ length: 7 }, () => ({ sec: 0, n: 0 }));
  Object.entries(data.days).forEach(([k, sec]) => {
    const [y, m, dd] = k.split('-').map(Number);
    const w = (new Date(y, m - 1, dd).getDay() + 6) % 7;
    dow[w].sec += sec;
    dow[w].n += 1;
  });
  const weekdays = ['Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat', 'Sun'].map((label, i) => ({ label, sec: dow[i].n ? dow[i].sec / dow[i].n : 0 }));
  // calendar: last 53 weeks, columns = weeks starting Monday, newest last
  const end = new Date();
  end.setHours(0, 0, 0, 0);
  const start = new Date(end);
  start.setDate(start.getDate() - ((end.getDay() + 6) % 7) - 52 * 7);
  const calendar = [];
  for (let c = 0; c < 53; c++) {
    const col = [];
    for (let r = 0; r < 7; r++) {
      const day = new Date(start);
      day.setDate(start.getDate() + c * 7 + r);
      const k = day.getFullYear() + '-' + String(day.getMonth() + 1).padStart(2, '0') + '-' + String(day.getDate()).padStart(2, '0');
      col.push(day > end ? null : { key: k, sec: data.days[k] || 0 });
    }
    calendar.push(col);
  }
  return { totalSec, plays, topSongs, topArtists, week, weekSec, streak, hours, weekdays, calendar, bestDay: best && best.sec > 0 ? best.label : '', since: data.first, empty: totalSec < 30 };
}

const subscribe = (f) => {
  subs.add(f);
  return () => subs.delete(f);
};

/** Re-renders when a song counts as played (and the Stats screen also polls for the seconds). */
export function useStatsVersion() {
  return useSyncExternalStore(subscribe, () => version, () => version);
}
