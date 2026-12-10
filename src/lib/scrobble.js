import { useSyncExternalStore } from 'react';
import { api } from './api';
import { prettyArtist, prettyTitle } from './titles';

// ListenBrainz scrobbling (free, open). The user's token stays on this device and is sent only to api.listenbrainz.org.
// Settings: { on, token, user }. Listens that could not be sent (offline) wait in a small queue and go out later.
const KEY = 'vm-scrobble-v1';
const QKEY = 'vm-scrobble-q';

const read = (k, d) => {
  try { return JSON.parse(localStorage.getItem(k)) || d; } catch { return d; }
};
let state = { on: false, token: '', user: '', ...read(KEY, {}) };
let queue = read(QKEY, []);
const subs = new Set();

export const getScrobble = () => state;
export function setScrobble(patch) {
  state = { ...state, ...patch };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ }
  subs.forEach((f) => f());
}
const saveQueue = () => { try { localStorage.setItem(QKEY, JSON.stringify(queue.slice(-200))); } catch { /* private mode */ } };

const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
export const useScrobble = () => useSyncExternalStore(subscribe, getScrobble, getScrobble);

async function call(method, path, token, body) {
  if (api.net && api.net.lb) return api.net.lb({ method, path, token, body });
  const r = await fetch('https://api.listenbrainz.org/1/' + path, { method, headers: { Authorization: 'Token ' + token, 'Content-Type': 'application/json' }, body: method === 'POST' ? JSON.stringify(body || {}) : undefined });
  return { status: r.status, body: await r.text() };
}

/** Artist and title of a track as ListenBrainz wants them ("Artist - Title" YouTube names are split). */
export function metaOf(t) {
  let artist = prettyArtist(t.artist);
  let title = prettyTitle(t.title);
  const generic = !artist || artist === 'YouTube' || artist === 'Unknown Artist';
  const parts = title.split(/\s[-–—]\s/);
  if (parts.length >= 2 && (generic || t.kind === 'yt')) {
    artist = parts[0].trim();
    title = parts.slice(1).join(' - ').trim();
  }
  if (!artist || artist === 'YouTube' || artist === 'Unknown Artist' || !title) return null;
  const info = { media_player: 'Fox Music', submission_client: 'Fox Music' };
  if (t.kind === 'yt' && t.videoId) { info.music_service = 'youtube.com'; info.origin_url = 'https://www.youtube.com/watch?v=' + t.videoId; }
  if (t.duration) info.duration_ms = Math.round(t.duration * 1000);
  const m = { artist_name: artist, track_name: title, additional_info: info };
  if (t.album && t.album !== 'YouTube' && t.album !== 'Unknown Album') m.release_name = t.album;
  return m;
}

/** Checks a token. Returns { ok: true, user } or { ok: false, error }. */
export async function checkToken(token) {
  try {
    const r = await call('GET', 'validate-token', token.trim());
    const j = JSON.parse(r.body || '{}');
    if (r.status === 200 && j.valid) return { ok: true, user: j.user_name || '' };
    return { ok: false, error: 'ListenBrainz does not accept this token.' };
  } catch {
    return { ok: false, error: 'Could not reach ListenBrainz. Check your internet.' };
  }
}

/** "Now playing" ping (best effort). */
export function nowPlaying(track) {
  if (!state.on || !state.token) return;
  const m = metaOf(track);
  if (!m) return;
  call('POST', 'submit-listens', state.token, { listen_type: 'playing_now', payload: [{ track_metadata: m }] }).catch(() => {});
}

let flushing = false; // one sender at a time, so a quick song change never sends the same listens twice
async function flush() {
  if (flushing) return;
  flushing = true;
  try { await flushQueue(); } finally { flushing = false; } // the loop also picks up listens added while it is sending
}

async function flushQueue() {
  while (queue.length) {
    const batch = queue.slice(0, 20);
    const r = await call('POST', 'submit-listens', state.token, { listen_type: batch.length > 1 ? 'import' : 'single', payload: batch });
    if (r.status >= 200 && r.status < 300) {
      queue = queue.slice(batch.length);
      saveQueue();
    } else if (r.status >= 400 && r.status < 500 && r.status !== 429) {
      queue = queue.slice(batch.length); // rejected for good (bad data / token): do not retry forever
      saveQueue();
    } else break;
  }
}

/** The song counted as listened: send it (and anything that was waiting). */
export async function submit(track, listenedAtSec) {
  if (!state.on || !state.token) return;
  const m = metaOf(track);
  if (!m) return;
  queue.push({ listened_at: Math.floor(listenedAtSec), track_metadata: m });
  saveQueue();
  try { await flush(); } catch { /* offline: it stays queued */ }
}

export const pendingCount = () => queue.length;
