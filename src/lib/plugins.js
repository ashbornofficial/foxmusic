import { useSyncExternalStore } from 'react';

// Plugin registry: which plugins are installed (kept on this device) and what running plugins have added to the app.
// A plugin is ONE file: a manifest + code. Either a .json file { id, name, ..., code } or a .js file that starts with
//   /*!vm-plugin { "id": "...", "name": "...", "permissions": [...] } */
// Installed list: localStorage 'vm-plugins-v1' = [{ id, name, version, description, author, permissions, hosts, code, sha, enabled, installedAt }]
const KEY = 'vm-plugins-v1';
export const MAX_CODE = 200 * 1024;
export const MAX_PLUGINS = 12;

/** What each permission lets a plugin do (shown before installing). */
export const PERMISSIONS = {
  'player.read': 'See what is playing, and when the song changes',
  'player.control': 'Play, pause, skip, seek and change the volume',
  queue: 'Play songs and add songs to the queue',
  search: 'Search YouTube for songs',
  network: 'Connect to the websites listed below',
  storage: 'Keep its own small notes on this device',
  lyrics: 'Provide lyrics for songs',
  home: 'Add a row of songs to the Home page',
  commands: 'Add buttons to Settings > Plugins',
};

const ID = /^[a-z0-9][a-z0-9-]{1,39}$/;
const HOST = /^(?=.{4,70}$)([a-z0-9]([a-z0-9-]*[a-z0-9])?\.)+[a-z]{2,}$/i;
const str = (v, n) => (typeof v === 'string' ? v.slice(0, n).trim() : '');

/** Reads a plugin file. Returns { ok: true, manifest, code } or { ok: false, error }. Nothing is run here. */
export function parsePluginText(text) {
  let raw = String(text || '').replace(/^﻿/, '');
  if (raw.length > MAX_CODE + 8192) return { ok: false, error: 'This plugin file is too big.' };
  let m;
  let code;
  try {
    if (/^\s*\{/.test(raw)) {
      m = JSON.parse(raw);
      code = m && m.code;
    } else {
      const h = /^\s*\/\*!vm-plugin([\s\S]*?)\*\/([\s\S]*)$/.exec(raw);
      if (!h) return { ok: false, error: 'Not a plugin file. It must start with /*!vm-plugin { ... } */ or be a .json plugin.' };
      m = JSON.parse(h[1]);
      code = h[2];
    }
  } catch (e) {
    return { ok: false, error: 'The plugin description is not valid JSON: ' + e.message };
  }
  if (!m || typeof m !== 'object' || Array.isArray(m)) return { ok: false, error: 'The plugin description is missing.' };
  if (typeof code !== 'string' || !code.trim()) return { ok: false, error: 'The plugin has no code.' };
  if (code.length > MAX_CODE) return { ok: false, error: 'The plugin code is too big (200 KB at most).' };
  if (!ID.test(String(m.id || ''))) return { ok: false, error: 'The plugin "id" must be 2-40 characters: lowercase letters, digits and dashes.' };
  if (!str(m.name, 60)) return { ok: false, error: 'The plugin needs a "name".' };
  if (m.apiVersion !== undefined && m.apiVersion !== 1) return { ok: false, error: 'This plugin needs a newer Fox Music (apiVersion ' + m.apiVersion + ').' };
  const permissions = Array.isArray(m.permissions) ? [...new Set(m.permissions)] : [];
  for (const p of permissions) if (!Object.prototype.hasOwnProperty.call(PERMISSIONS, p)) return { ok: false, error: `Unknown permission "${p}".` };
  const hosts = Array.isArray(m.hosts) ? [...new Set(m.hosts.map((h) => String(h).toLowerCase()))] : [];
  for (const h of hosts) if (!HOST.test(h) || /^\d+(\.\d+)+$/.test(h) || h === 'localhost') return { ok: false, error: `"${h}" is not an allowed website name.` };
  if (hosts.length > 8) return { ok: false, error: 'A plugin can name at most 8 websites.' };
  if (permissions.includes('network') && !hosts.length) return { ok: false, error: 'A plugin with the "network" permission must list its websites in "hosts".' };
  if (hosts.length && !permissions.includes('network')) return { ok: false, error: 'Websites are listed in "hosts" but the "network" permission is missing.' };
  // The worker blocks dynamic import(); refusing the word up front also gives a clear message instead of a mysterious failure.
  if (/\bimport\b/.test(code)) return { ok: false, error: 'Plugins cannot use "import" (or import()). Put everything in one file.' };
  return { ok: true, manifest: { id: m.id, name: str(m.name, 60), version: str(m.version, 20) || '0.0.0', description: str(m.description, 200), author: str(m.author, 60), permissions, hosts }, code };
}

export async function sha256(text) {
  try {
    const buf = await crypto.subtle.digest('SHA-256', new TextEncoder().encode(text));
    return [...new Uint8Array(buf)].map((b) => b.toString(16).padStart(2, '0')).join('');
  } catch { return ''; }
}

function load() {
  try {
    const s = JSON.parse(localStorage.getItem(KEY));
    if (Array.isArray(s)) return s.filter((p) => p && typeof p.id === 'string' && typeof p.code === 'string');
  } catch { /* none yet */ }
  return [];
}

let installed = load();
const status = new Map(); // id -> { state: 'off' | 'starting' | 'running' | 'error', error }
const shelves = new Map(); // "pluginId/id" -> { pluginId, id, title, subtitle, items }
const commands = new Map(); // "pluginId/id" -> { pluginId, id, label }
const lyricsProviders = new Map(); // "pluginId/id" -> { pluginId, id, name }
const subs = new Set();
let version = 0;
let snap = null;

function build() {
  snap = {
    version,
    plugins: installed.map(({ code, ...rest }) => ({ ...rest, status: status.get(rest.id) || { state: 'off', error: '' } })),
    shelves: [...shelves.values()],
    commands: [...commands.values()],
  };
}
build();

function changed(persist) {
  if (persist) { try { localStorage.setItem(KEY, JSON.stringify(installed)); } catch { /* storage full */ } }
  version++;
  build();
  subs.forEach((f) => f());
}

/** Everything including the code - for the runtime only. */
export const getInstalled = () => installed;
export const getSnapshot = () => snap;
export const usePlugins = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, getSnapshot, getSnapshot);

/** Adds a plugin (or replaces the one with the same id, keeping its on/off choice). Returns '' or an error text. */
export function installPlugin(parsed, sha) {
  const { manifest, code } = parsed;
  const old = installed.find((p) => p.id === manifest.id);
  if (!old && installed.length >= MAX_PLUGINS) return `You can have ${MAX_PLUGINS} plugins at most. Remove one first.`;
  const entry = { ...manifest, code, sha: sha || '', enabled: old ? old.enabled : true, installedAt: Date.now() };
  installed = old ? installed.map((p) => (p.id === manifest.id ? entry : p)) : [...installed, entry];
  changed(true);
  return '';
}

export function removePlugin(id) {
  installed = installed.filter((p) => p.id !== id);
  clearRegistrations(id);
  status.delete(id);
  try { localStorage.removeItem('vm-pd:' + id); } catch { /* ignore */ }
  changed(true);
}

export function setEnabled(id, on) {
  installed = installed.map((p) => (p.id === id ? { ...p, enabled: !!on } : p));
  changed(true);
}

export function setStatus(id, state, error = '') {
  status.set(id, { state, error });
  changed(false);
}

export function clearRegistrations(id) {
  for (const map of [shelves, commands, lyricsProviders]) for (const [k, v] of map) if (v.pluginId === id) map.delete(k);
}
export function dropRegistrations(id) { clearRegistrations(id); changed(false); }

export function addShelf(pluginId, shelf) { shelves.set(pluginId + '/' + shelf.id, { pluginId, ...shelf }); changed(false); }
export function addCommand(pluginId, c) { commands.set(pluginId + '/' + c.id, { pluginId, ...c }); changed(false); }
export function addLyricsProvider(pluginId, p) { lyricsProviders.set(pluginId + '/' + p.id, { pluginId, ...p }); changed(false); }

/** The runtime puts its invoke(pluginId, target, args, ms) function here. */
export const runtime = { invoke: null };

/** Asks the lyrics plugins in turn. Returns { synced | plain, source } or null. */
export async function callLyricsProviders(track) {
  if (!lyricsProviders.size || !runtime.invoke) return null;
  const t = { title: track.title, artist: track.artist, album: track.album, duration: track.duration || 0 };
  for (const p of [...lyricsProviders.values()]) {
    try {
      const r = await runtime.invoke(p.pluginId, 'lyrics:' + p.id, [t], 9000);
      if (r && Array.isArray(r.synced)) {
        const synced = r.synced.slice(0, 3000).filter((l) => l && Number.isFinite(l.t) && typeof l.text === 'string').map((l) => ({ t: l.t, text: l.text.slice(0, 300) }));
        if (synced.length > 2) return { synced, source: p.name };
      }
      if (r && Array.isArray(r.plain)) {
        const plain = r.plain.slice(0, 3000).map((l) => String(l).slice(0, 300));
        if (plain.length > 3) return { plain, source: p.name };
      }
    } catch { /* this plugin failed: try the next one */ }
  }
  return null;
}
