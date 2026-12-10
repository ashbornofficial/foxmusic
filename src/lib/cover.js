import { useEffect, useState } from 'react';

// Song pictures. YouTube keeps several sizes of every thumbnail:
//   maxresdefault 1280x720 (not every old video has it) - sddefault 640x480 and hqdefault 480x360 (both with black bars top and bottom)
//   mqdefault 320x180 (every video, no bars: right for small pictures).
// Small spots use mqdefault. Big spots (now playing, cards) ask for the 1280x720 one and fall back step by step, and the answer is
// remembered so the check happens once per song.

const KEY = 'vm-hd-v1';
const NAME = { max: 'maxresdefault', sd: 'sddefault', hq: 'hqdefault', mq: 'mqdefault' };
const okId = (id) => typeof id === 'string' && /^[\w-]{6,20}$/.test(id);

let known = {};
try { known = JSON.parse(localStorage.getItem(KEY)) || {}; } catch { /* first run */ }
let saveTimer = null;
function remember(id, k) {
  known[id] = k;
  clearTimeout(saveTimer);
  saveTimer = setTimeout(() => {
    try {
      const keys = Object.keys(known);
      if (keys.length > 3000) for (const x of keys.slice(0, keys.length - 2000)) delete known[x];
      localStorage.setItem(KEY, JSON.stringify(known));
    } catch { /* private mode */ }
  }, 1500);
}

export const ytImage = (id, k = 'max') => `https://i.ytimg.com/vi/${id}/${NAME[k] || NAME.max}.jpg`;
const idOf = (track) => (track && track.kind === 'yt' && okId(track.videoId) ? track.videoId : '');

/** A picture that is cheap and exists for every YouTube song (320x180, no bars): list rows, queue, small tiles. */
export const smallCover = (track) => (idOf(track) ? ytImage(idOf(track), 'mq') : (track && track.cover) || '');

/** The best picture already known to load, or '' while it is not known yet. */
export function knownHd(track) {
  const id = idOf(track);
  return id && known[id] ? ytImage(id, known[id]) : '';
}

const test = (url) => new Promise((resolve) => {
  const i = new Image();
  i.onload = () => resolve(i.naturalWidth > 120);
  i.onerror = () => resolve(false);
  i.src = url;
});
const inflight = new Map();

/** Resolves to the largest picture of a song that really loads (its own cover for local files). */
export function resolveHd(track) {
  const id = idOf(track);
  if (!id) return Promise.resolve((track && track.cover) || '');
  if (known[id]) return Promise.resolve(ytImage(id, known[id]));
  if (inflight.has(id)) return inflight.get(id);
  const p = (async () => {
    for (const k of ['max', 'sd']) {
      if (await test(ytImage(id, k))) { remember(id, k); return ytImage(id, k); }
    }
    remember(id, 'hq');
    return ytImage(id, 'hq');
  })().finally(() => inflight.delete(id));
  inflight.set(id, p);
  return p;
}

/** For big spots: starts with what the song already has, then switches to the HD picture as soon as it is confirmed. */
export function useHdCover(track, enabled = true) {
  const own = (track && track.cover) || '';
  const [url, setUrl] = useState(() => (enabled && knownHd(track)) || own);
  const key = track ? track.id : '';
  useEffect(() => {
    if (!enabled) { setUrl(own); return undefined; }
    let alive = true;
    setUrl(knownHd(track) || own);
    resolveHd(track).then((u) => { if (alive && u) setUrl(u); });
    return () => { alive = false; };
  }, [key, own, enabled]);
  return url;
}
