import BOOT from './plugin-boot.js?raw';
import { api } from './api';
import { getInstalled, setStatus, dropRegistrations, addShelf, addCommand, addLyricsProvider, runtime } from './plugins';

// The app side of the plugin system: starts each enabled plugin in its own locked-down Web Worker (see plugin-boot.js),
// answers the plugin's api calls after checking the permissions it declared, and sends it player events.
export const env = { player: null }; // PluginRuntime keeps this pointing at the current player

const running = new Map(); // pluginId -> { plugin, worker, url, pending, nextId, subs, calls, lastNotify, http, sig }

const str = (v, n) => (typeof v === 'string' ? v.slice(0, n).trim() : '');
const VIDEO = /^[\w-]{6,20}$/;
// Pictures are fetched by the app when it draws them, so an address with data in it would leak that data. Plugins may only
// point at the usual cover-art hosts, plus the websites they listed (and were approved for) in "hosts".
const IMG_HOSTS = ['ytimg.com', 'ggpht.com', 'googleusercontent.com', 'coverartarchive.org', 'archive.org', 'wikimedia.org'];
function coverUrl(u, hosts = []) {
  if (typeof u !== 'string' || u.length >= 400 || !/^https:\/\//.test(u)) return null;
  let h;
  try { h = new URL(u).hostname.toLowerCase(); } catch { return null; }
  return [...IMG_HOSTS, ...hosts].some((x) => h === x || h.endsWith('.' + x)) ? u : null;
}

/** A song the plugin gave us -> a YouTube track the player understands. Anything unexpected is dropped. */
function toTrack(t, hosts) {
  if (!t || typeof t !== 'object' || !VIDEO.test(String(t.videoId || ''))) throw new Error('A song needs a valid videoId (use api.search() to find one).');
  const d = Number(t.duration);
  return {
    id: 'y_' + t.videoId, kind: 'yt', videoId: t.videoId,
    title: str(t.title, 200) || 'Unknown song', artist: str(t.artist, 120) || 'YouTube', album: 'YouTube',
    duration: Number.isFinite(d) && d > 0 && d < 36000 ? d : 0,
    cover: coverUrl(t.cover, hosts) || `https://i.ytimg.com/vi/${t.videoId}/hqdefault.jpg`,
  };
}
const slim = (t) => ({ videoId: t.videoId, title: t.title, artist: t.artist, duration: t.duration || 0, cover: t.cover || null });
const slimNow = (t) => (t ? { id: t.id, title: t.title, artist: t.artist, album: t.album || '', duration: t.duration || 0, kind: t.kind, videoId: t.videoId || null } : null);

function sanitizeShelf(s, hosts) {
  if (!s || typeof s !== 'object' || !/^[a-z0-9-]{1,30}$/i.test(String(s.id || ''))) throw new Error('A shelf needs an id (letters, digits, dashes).');
  const items = (Array.isArray(s.items) ? s.items : []).slice(0, 20).map((it) => {
    if (!it || typeof it !== 'object') return null;
    const videoId = VIDEO.test(String(it.videoId || '')) ? it.videoId : '';
    const query = str(it.query, 120);
    if (!videoId && !query) return null;
    return { title: str(it.title, 80) || query, subtitle: str(it.subtitle, 80), cover: coverUrl(it.cover, hosts), videoId, query: videoId ? '' : query, duration: Number(it.duration) > 0 ? Number(it.duration) : 0 };
  }).filter(Boolean);
  return { id: s.id, title: str(s.title, 60) || 'Plugin', subtitle: str(s.subtitle, 100), items };
}

// ---- network for plugins: https only, only the websites the plugin listed, no redirects elsewhere ----------------
const SAFE_HEADERS = /^(accept|accept-language|content-type|authorization|x-[a-z0-9-]{1,30})$/i;
export async function pluginFetch(url, opts, hosts) {
  let u;
  try { u = new URL(url); } catch { throw new Error('That is not a web address.'); }
  const host = u.hostname.toLowerCase();
  if (u.protocol !== 'https:') throw new Error('Only https:// addresses are allowed.');
  if (!hosts.some((h) => host === h || host.endsWith('.' + h))) throw new Error(`${host} is not in this plugin's list of websites.`);
  const method = opts && opts.method === 'POST' ? 'POST' : 'GET';
  const headers = {};
  for (const [k, v] of Object.entries((opts && opts.headers) || {})) if (SAFE_HEADERS.test(k) && typeof v === 'string' && v.length < 400) headers[k] = v;
  const body = method === 'POST' && typeof (opts && opts.body) === 'string' && opts.body.length <= 100000 ? opts.body : undefined;
  let r;
  if (api.net && api.net.plugin) {
    r = await api.net.plugin({ url: u.href, method, headers, body, hosts });
  } else {
    const ctl = new AbortController();
    const timer = setTimeout(() => ctl.abort(), 10000);
    try {
      const res = await fetch(u.href, { method, headers, body, credentials: 'omit', redirect: 'follow', signal: ctl.signal });
      r = { status: res.status, body: await res.text() };
    } finally { clearTimeout(timer); }
  }
  return { status: r.status, body: String(r.body || '').slice(0, 2000000) };
}

/** Downloads the text of a plugin from a link (for "Install from link"). */
export async function downloadPluginText(link) {
  let u;
  try { u = new URL(link.trim()); } catch { throw new Error('That is not a web address.'); }
  const r = await pluginFetch(u.href, {}, [u.hostname.toLowerCase()]);
  if (r.status < 200 || r.status >= 300) throw new Error('The website answered with error ' + r.status + '.');
  return r.body;
}

// ---- per-plugin storage -------------------------------------------------------------------------------------------
const readStore = (id) => { try { return JSON.parse(localStorage.getItem('vm-pd:' + id)) || {}; } catch { return {}; } };
function writeStore(id, o) {
  const text = JSON.stringify(o);
  if (text.length > 256 * 1024) throw new Error('The plugin storage is full (256 KB).');
  localStorage.setItem('vm-pd:' + id, text);
}

// ---- the calls a plugin can make ------------------------------------------------------------------------------------
async function dispatch(rec, method, args) {
  const plugin = rec.plugin;
  const need = (perm) => { if (!plugin.permissions.includes(perm)) throw new Error(`This plugin did not ask for the "${perm}" permission.`); };
  const p = env.player;
  if (!p) throw new Error('The player is not ready yet.');
  switch (method) {
    case 'notify': {
      if (Date.now() - rec.lastNotify < 1200) throw new Error('Too many notifications.');
      rec.lastNotify = Date.now();
      p.notify(`${plugin.name}: ${str(args[0], 140)}`);
      return null;
    }
    case 'player.getState':
      need('player.read');
      return { playing: !!p.playing, time: p.time || 0, duration: p.duration || 0, volume: Math.round((p.volume || 0) * 100), shuffle: !!p.shuffle, repeat: p.repeat, track: slimNow(p.current) };
    case 'player.control': {
      need('player.control');
      const [what, val] = args;
      if (what === 'play') { if (!p.playing) p.toggle(); }
      else if (what === 'pause') { if (p.playing) p.toggle(); }
      else if (what === 'toggle') p.toggle();
      else if (what === 'next') p.next(false);
      else if (what === 'prev') p.prev();
      else if (what === 'seek') { if (!Number.isFinite(val) || val < 0) throw new Error('seek needs a number of seconds'); p.seek(val); }
      else if (what === 'volume') { if (!Number.isFinite(val)) throw new Error('volume needs a number from 0 to 100'); p.setVolume(Math.min(100, Math.max(0, val)) / 100); }
      else throw new Error('Unknown control');
      return null;
    }
    case 'player.playTrack': need('queue'); p.playNow(toTrack(args[0], plugin.hosts)); return null;
    case 'queue.add': need('queue'); p.addToQueue(toTrack(args[0], plugin.hosts)); return null;
    case 'search': {
      need('search');
      const q = str(args[0], 200);
      if (!q) throw new Error('Search for something.');
      const r = await api.yt.search(q);
      if (!r.ok) throw new Error(r.error || 'Search failed');
      return r.tracks.slice(0, 12).map(slim);
    }
    case 'http.fetch': {
      need('network');
      if (rec.http >= 4) throw new Error('Too many requests at once.');
      rec.http++;
      try { return await pluginFetch(args[0], args[1], plugin.hosts); } finally { rec.http--; }
    }
    case 'storage.get': {
      need('storage');
      const o = readStore(plugin.id);
      const k = str(args[0], 60);
      return Object.prototype.hasOwnProperty.call(o, k) ? o[k] : null; // own keys only ("constructor" is not a note)
    }
    case 'storage.set': {
      need('storage');
      const k = str(args[0], 60);
      if (!k || k === '__proto__') throw new Error('Bad key.');
      const o = readStore(plugin.id);
      o[k] = args[1] === undefined ? null : args[1];
      writeStore(plugin.id, o);
      return null;
    }
    case 'storage.remove': { need('storage'); const o = readStore(plugin.id); delete o[str(args[0], 60)]; writeStore(plugin.id, o); return null; }
    case 'events.subscribe':
      need('player.read');
      if (!['track', 'play'].includes(args[0])) throw new Error('Unknown event');
      rec.subs.add(args[0]);
      return null;
    case 'register': {
      const [kind, spec] = args;
      const id = str(spec && spec.id, 40);
      const name = str(spec && spec.name, 60) || id;
      if (!/^[a-z0-9-]{1,40}$/i.test(id)) throw new Error('Bad id');
      if (kind === 'lyrics') { need('lyrics'); addLyricsProvider(plugin.id, { id, name }); }
      else if (kind === 'cmd') { need('commands'); addCommand(plugin.id, { id, label: name }); }
      else throw new Error('Unknown kind');
      return null;
    }
    case 'home.setShelf': need('home'); addShelf(plugin.id, sanitizeShelf(args[0], plugin.hosts)); return null;
    default: throw new Error('Unknown api call: ' + method);
  }
}

async function onCall(rec, m) {
  if (!Number.isInteger(m.id)) return;
  const reply = (ok, v) => {
    try {
      rec.worker.postMessage(ok ? { t: 'ret', id: m.id, ok: true, value: v === undefined ? null : v } : { t: 'ret', id: m.id, ok: false, error: String(v) });
    } catch {
      // the answer could not be copied to the worker (or it is gone): never leave the plugin waiting forever
      try { rec.worker.postMessage({ t: 'ret', id: m.id, ok: false, error: 'The answer could not be delivered.' }); } catch { /* worker is gone */ }
    }
  };
  const now = Date.now();
  if (now - rec.windowStart > 1000) { rec.windowStart = now; rec.calls = 0; }
  if (++rec.calls > 100) return reply(false, 'Too many calls per second.');
  try { reply(true, await dispatch(rec, String(m.method), Array.isArray(m.args) ? m.args.slice(0, 4) : [])); } catch (e) { reply(false, (e && e.message) || 'failed'); }
}

function onMessage(rec, m) {
  if (!m || typeof m !== 'object') return;
  if (m.t === 'call') onCall(rec, m);
  else if (m.t === 'ready') setStatus(rec.plugin.id, 'running', '');
  else if (m.t === 'err') {
    const msg = str(m.message, 300) || 'Something went wrong in the plugin.';
    if (m.fatal) fail(rec, msg);
    else setStatus(rec.plugin.id, 'running', 'Last error: ' + msg);
  } else if (m.t === 'ret') {
    const p = rec.pending.get(m.id);
    if (!p) return;
    rec.pending.delete(m.id);
    clearTimeout(p.timer);
    if (m.ok) p.resolve(m.value);
    else p.reject(new Error(str(m.error, 200) || 'failed'));
  }
}

export function stopPlugin(id) {
  const rec = running.get(id);
  if (!rec) return;
  running.delete(id);
  try { rec.worker.terminate(); } catch { /* gone */ }
  URL.revokeObjectURL(rec.url);
  rec.pending.forEach((p) => { clearTimeout(p.timer); p.reject(new Error('The plugin stopped.')); });
  dropRegistrations(id);
}

function fail(rec, msg) {
  stopPlugin(rec.plugin.id);
  setStatus(rec.plugin.id, 'error', msg);
}

function startPlugin(plugin) {
  stopPlugin(plugin.id);
  setStatus(plugin.id, 'starting');
  const url = URL.createObjectURL(new Blob([BOOT], { type: 'text/javascript' }));
  let worker;
  try {
    worker = new Worker(url);
  } catch (e) {
    URL.revokeObjectURL(url);
    return setStatus(plugin.id, 'error', 'Could not start: ' + e.message);
  }
  const rec = { plugin: { id: plugin.id, name: plugin.name, permissions: plugin.permissions, hosts: plugin.hosts }, worker, url, pending: new Map(), nextId: 1, subs: new Set(), calls: 0, windowStart: 0, lastNotify: 0, http: 0, sig: plugin.sha || String(plugin.installedAt) };
  worker.onmessage = (e) => onMessage(rec, e.data);
  worker.onerror = (e) => { e.preventDefault && e.preventDefault(); fail(rec, str(e.message, 300) || 'The plugin crashed.'); };
  running.set(plugin.id, rec);
  worker.postMessage({ t: 'init', code: plugin.code });
}

/** Makes the running plugins match the installed list (start enabled ones, stop the rest). */
export function syncPlugins() {
  const list = getInstalled();
  for (const id of [...running.keys()]) if (!list.some((p) => p.id === id && p.enabled)) { stopPlugin(id); setStatus(id, 'off'); }
  for (const p of list) {
    const rec = running.get(p.id);
    if (p.enabled && (!rec || rec.sig !== (p.sha || String(p.installedAt)))) startPlugin(p);
  }
}

/** Ask a plugin to run one of its handlers (a lyrics provider, a command). Resolves with what it returns. */
export function invoke(pluginId, target, args = [], ms = 8000) {
  const rec = running.get(pluginId);
  if (!rec) return Promise.reject(new Error('The plugin is not running.'));
  return new Promise((resolve, reject) => {
    const id = rec.nextId++;
    const timer = setTimeout(() => { rec.pending.delete(id); reject(new Error('The plugin took too long.')); }, ms);
    rec.pending.set(id, { resolve, reject, timer });
    rec.worker.postMessage({ t: 'invoke', id, target, args });
  });
}
runtime.invoke = invoke;

/** Tell the plugins that subscribed. */
export function emit(name, data) {
  for (const rec of running.values()) if (rec.subs.has(name)) { try { rec.worker.postMessage({ t: 'event', name, data }); } catch { /* gone */ } }
}

export async function runCommand(pluginId, cmdId) {
  const r = await invoke(pluginId, 'cmd:' + cmdId, [], 15000);
  if (typeof r === 'string' && r.trim() && env.player) env.player.notify(str(r, 140));
}

export const trackForEvent = slimNow;
