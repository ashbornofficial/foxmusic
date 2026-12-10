import { api } from './api';
import { metaOf } from './scrobble';

// Artist pages: facts from MusicBrainz (type, country, tags, albums) and a short biography + photo from Wikipedia.
// Read-only, public data. Results are kept in memory for this session.
const cache = new Map();
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const timeout = (p, ms) => Promise.race([p, new Promise((_, rej) => setTimeout(() => rej(new Error('timeout')), ms))]);

async function getJson(url) {
  const res = await timeout(api.net && api.net.get ? api.net.get(url) : fetch(url).then(async (r) => ({ status: r.status, body: await r.text() })), 9000);
  if (!res || res.status < 200 || res.status >= 300) return null;
  try { return JSON.parse(res.body); } catch { return null; }
}

const MB = 'https://musicbrainz.org/ws/2/';
const norm = (s) => String(s || '').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

/** The artist name of a track as a person would write it, or '' when it is not known. */
export function artistOf(track) {
  const m = track ? metaOf(track) : null;
  return m ? m.artist_name : '';
}

/** Opens the artist page (App listens for this). */
export function openArtist(name) {
  if (name) window.dispatchEvent(new CustomEvent('vm-open-artist', { detail: String(name) }));
}

async function wiki(name) {
  const MUSIC = /(singer|band|rapper|musician|composer|producer|disc jockey|\bDJ\b|songwriter|vocalist|duo|group|artist|orchestra)/i;
  for (const title of [name, name + ' (singer)', name + ' (band)', name + ' (musician)', name + ' (rapper)']) {
    const j = await getJson('https://en.wikipedia.org/api/rest_v1/page/summary/' + encodeURIComponent(title.replace(/ /g, '_'))).catch(() => null);
    if (j && j.type === 'standard' && j.extract && MUSIC.test((j.description || '') + ' ' + j.extract.slice(0, 300))) {
      return { bio: j.extract, image: (j.originalimage && j.originalimage.source) || (j.thumbnail && j.thumbnail.source) || null, url: j.content_urls && j.content_urls.desktop && j.content_urls.desktop.page };
    }
  }
  return null;
}

async function musicbrainz(name) {
  const q = encodeURIComponent('artist:"' + name.replace(/"/g, '') + '"');
  const found = await getJson(`${MB}artist/?query=${q}&fmt=json&limit=5`);
  const list = (found && found.artists) || [];
  const hit = list.find((a) => a.score >= 90 && norm(a.name) === norm(name)) || list.find((a) => a.score >= 85);
  if (!hit) return null;
  await wait(1100); // MusicBrainz asks for at most one request per second
  const d = await getJson(`${MB}artist/${hit.id}?inc=tags&fmt=json`);
  await wait(1100);
  const rg = await getJson(`${MB}release-group?artist=${hit.id}&type=album&fmt=json&limit=100`);
  const albums = ((rg && rg['release-groups']) || [])
    .filter((g) => !(g['secondary-types'] || []).length && g.title)
    .map((g) => ({ id: g.id, title: g.title, year: (g['first-release-date'] || '').slice(0, 4) }))
    .sort((a, b) => (b.year || '0').localeCompare(a.year || '0'))
    .slice(0, 24);
  const tags = ((d && d.tags) || []).sort((a, b) => b.count - a.count).slice(0, 6).map((t) => t.name);
  return {
    name: hit.name, mbid: hit.id, tags, albums,
    type: (d && d.type) || hit.type || '', country: (d && d.area && d.area.name) || '', since: ((d && d['life-span'] && d['life-span'].begin) || '').slice(0, 4),
  };
}

/** { name, bio, image, wikiUrl, tags, albums, type, country, since } - fields are empty when nothing was found. */
export async function fetchArtist(name) {
  const key = norm(name);
  if (cache.has(key)) return cache.get(key);
  const [w, m] = await Promise.all([wiki(name).catch(() => null), musicbrainz(name).catch(() => null)]);
  const out = {
    name: (m && m.name) || name, bio: (w && w.bio) || '', image: (w && w.image) || null, wikiUrl: (w && w.url) || '',
    tags: (m && m.tags) || [], albums: (m && m.albums) || [], type: (m && m.type) || '', country: (m && m.country) || '', since: (m && m.since) || '',
    found: !!(w || m),
  };
  if (out.found) cache.set(key, out);
  return out;
}
