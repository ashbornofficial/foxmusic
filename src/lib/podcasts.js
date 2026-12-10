import { useEffect, useSyncExternalStore } from 'react';
import { api } from './api';

// Podcasts: find a show (Apple's free podcast directory), subscribe, read its feed (RSS) and play the episodes.
// Everything is stored on this device: the list of shows and where you stopped in every episode.
const SUBS_KEY = 'vm-pods-v1';
const POS_KEY = 'vm-pod-pos-v1';
const SEARCH = 'https://itunes.apple.com/search?media=podcast&entity=podcast&limit=25&term=';

const read = (key, fallback) => { try { const v = JSON.parse(localStorage.getItem(key)); return v ?? fallback; } catch { return fallback; } };
const write = (key, v) => { try { localStorage.setItem(key, JSON.stringify(v)); } catch { /* private mode */ } };

const https = (u) => { try { const x = new URL(u); return x.protocol === 'https:' ? x.href : ''; } catch { return ''; } };
const clean = (s, n = 400) => String(s || '').replace(/<[^>]*>/g, ' ').replace(/&nbsp;/g, ' ').replace(/\s+/g, ' ').trim().slice(0, n);

/* ------------------------------------------------------------ subscriptions */

let subs = read(SUBS_KEY, []);
const listeners = new Set();
const emit = () => listeners.forEach((f) => f());
const subscribe = (f) => { listeners.add(f); return () => listeners.delete(f); };
export const getSubs = () => subs;
export const useSubs = () => useSyncExternalStore(subscribe, getSubs, getSubs);

export const isSubscribed = (feedUrl) => subs.some((s) => s.feedUrl === feedUrl);
export function subscribeTo(show) {
  if (!show || !https(show.feedUrl) || isSubscribed(show.feedUrl)) return;
  subs = [{ feedUrl: show.feedUrl, title: clean(show.title, 120), author: clean(show.author, 120), image: https(show.image), added: Date.now(), seen: show.seen || '' }, ...subs].slice(0, 200);
  write(SUBS_KEY, subs);
  emit();
}
export function unsubscribe(feedUrl) {
  subs = subs.filter((s) => s.feedUrl !== feedUrl);
  write(SUBS_KEY, subs);
  emit();
}
/** Remembers the newest episode the user has looked at, so the show card can say "new". */
export function markSeen(feedUrl, newest) {
  if (!newest || !isSubscribed(feedUrl)) return;
  subs = subs.map((s) => (s.feedUrl === feedUrl ? { ...s, seen: newest } : s));
  write(SUBS_KEY, subs);
  emit();
}

/* ---------------------------------------------------------- listening place */

let pos = read(POS_KEY, {});
export const podPos = (key) => (pos[key] && pos[key].pos) || 0;
export const podDone = (key) => !!(pos[key] && pos[key].done);
export const podProgress = (key) => (pos[key] && pos[key].dur ? Math.min(1, pos[key].pos / pos[key].dur) : 0);
export function savePodPos(key, at, dur) {
  if (!key || !(dur > 0)) return;
  const done = at >= dur - 30 || at / dur > 0.97;
  pos[key] = { pos: done ? 0 : Math.floor(at), dur: Math.floor(dur), done, t: Date.now() };
  const keys = Object.keys(pos);
  if (keys.length > 600) for (const k of keys.sort((a, b) => (pos[a].t || 0) - (pos[b].t || 0)).slice(0, keys.length - 450)) delete pos[k];
  write(POS_KEY, pos);
  emit();
}
export const usePodPositions = () => useSyncExternalStore(subscribe, () => pos, () => pos);

/** Keep the place in the episode that is playing (every few seconds, and when it is paused). Call once from the app root. */
export function usePodcastProgress(p) {
  const key = p.current && p.current.podKey;
  useEffect(() => {
    if (!key) return undefined;
    const save = () => savePodPos(key, p.time, p.duration || p.current.duration);
    if (!p.playing) { save(); return undefined; }
    const id = setInterval(save, 5000);
    return () => { clearInterval(id); save(); };
  }, [key, p.playing]);
}

/* ------------------------------------------------------------------ fetching */

async function fetchText(url) {
  const r = await api.net.feed(url);
  if (!r || r.status < 200 || r.status >= 300) throw new Error('The podcast website answered ' + (r && r.status));
  return r.body;
}

/** Shows that match the words: [{ feedUrl, title, author, image, genre, count }] */
export async function searchPodcasts(text) {
  const term = String(text || '').trim().slice(0, 100);
  if (!term) return [];
  const json = JSON.parse(await fetchText(SEARCH + encodeURIComponent(term)));
  return (json.results || [])
    .filter((x) => https(x.feedUrl))
    .map((x) => ({ feedUrl: x.feedUrl, title: clean(x.collectionName || x.trackName, 120), author: clean(x.artistName, 120), image: https(x.artworkUrl600 || x.artworkUrl100), genre: (x.genres || []).filter((g) => g !== 'Podcasts')[0] || '', count: x.trackCount || 0 }));
}

const hash = (s) => { let h = 5381; for (let i = 0; i < s.length; i++) h = ((h << 5) + h + s.charCodeAt(i)) >>> 0; return h.toString(36); };
const seconds = (v) => {
  const s = String(v || '').trim();
  if (!s) return 0;
  if (/^\d+$/.test(s)) return Number(s);
  return s.split(':').reduce((a, x) => a * 60 + (parseFloat(x) || 0), 0);
};
const textOf = (el, tag) => { const n = el.getElementsByTagName(tag)[0]; return n ? n.textContent : ''; };

/** { title, author, image, description, episodes: [{ key, guid, title, date, duration, url, image, summary }] } */
export async function loadShow(feedUrl) {
  const xml = new DOMParser().parseFromString(await fetchText(feedUrl), 'text/xml');
  const ch = xml.getElementsByTagName('channel')[0];
  if (!ch) throw new Error('This address is not a podcast feed.');
  const img = (el) => { const i = el.getElementsByTagName('itunes:image')[0]; return https((i && i.getAttribute('href')) || ''); };
  const show = {
    feedUrl,
    title: clean(textOf(ch, 'title'), 120),
    author: clean(textOf(ch, 'itunes:author') || textOf(ch, 'managingEditor'), 120),
    image: img(ch) || https(textOf(ch.getElementsByTagName('image')[0] || ch, 'url')),
    description: clean(textOf(ch, 'description') || textOf(ch, 'itunes:summary'), 600),
    episodes: [],
  };
  for (const it of [...ch.getElementsByTagName('item')].slice(0, 300)) {
    const enc = it.getElementsByTagName('enclosure')[0];
    const url = enc ? (enc.getAttribute('url') || '').trim() : '';
    if (!/^https?:\/\//i.test(url)) continue;
    const guid = textOf(it, 'guid') || url;
    const when = Date.parse(textOf(it, 'pubDate'));
    show.episodes.push({
      key: hash(feedUrl + '|' + guid),
      guid,
      title: clean(textOf(it, 'title'), 200) || 'Episode',
      date: Number.isFinite(when) ? when : 0,
      duration: seconds(textOf(it, 'itunes:duration')),
      url,
      image: img(it) || show.image,
      summary: clean(textOf(it, 'description') || textOf(it, 'itunes:summary'), 500),
    });
  }
  return show;
}

/** An episode as a track the player can play (it plays from the podcast's own address; nothing is copied). */
export const episodeTrack = (show, ep) => ({
  id: 'e_' + ep.key,
  kind: 'local',
  pod: true,
  podKey: ep.key,
  feedUrl: show.feedUrl,
  src: ep.url,
  title: ep.title,
  artist: show.title || 'Podcast',
  album: 'Podcast',
  duration: ep.duration || 0,
  cover: ep.image || show.image || null,
});

export const newestOf = (show) => (show.episodes[0] ? show.episodes[0].key : '');
