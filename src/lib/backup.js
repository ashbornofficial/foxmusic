import { api } from './api';
import { saveTextFile } from './playlistIO';

// Backup file (.json): the library + playlists + liked songs, and the app's own settings kept in this device's storage.
// NOT in it: plugins (reinstall them from their files) and the ListenBrainz token (a secret should not sit in a file you may share).
// { app: 'vanilla-music-backup', version: 1, createdAt, library: <the library file>, local: { "vm-sound-v1": "...", ... } }
const KEYS = ['vm-sound-v1', 'vm-alarm-v1', 'vm-stats-v1', 'vm-keys-v1', 'vm-lyr-v1', 'vm-streampick-v1', 'vm-theme-custom-v1', 'cm-theme-v3', 'vm-discord-v1', 'vm-profile-v1'];
const PREFIXES = ['vm-sleep-', 'vm-shelf-'];
const wanted = (k) => KEYS.includes(k) || PREFIXES.some((p) => k.startsWith(p));
const MAX = 40 * 1024 * 1024;

export async function backupText() {
  const library = (await api.library.load()) || {};
  const local = {};
  try {
    for (let i = 0; i < localStorage.length; i++) {
      const k = localStorage.key(i);
      if (wanted(k)) local[k] = localStorage.getItem(k);
    }
  } catch { /* storage not readable: the library alone is still saved */ }
  return JSON.stringify({ app: 'vanilla-music-backup', version: 1, createdAt: new Date().toISOString(), library, local });
}

export async function saveBackup() {
  const d = new Date();
  const stamp = d.getFullYear() + '-' + String(d.getMonth() + 1).padStart(2, '0') + '-' + String(d.getDate()).padStart(2, '0');
  const text = await backupText();
  saveTextFile(`vanilla-music-backup-${stamp}.json`, text);
  return { songs: (JSON.parse(text).library.library || []).length };
}

/** Checks a backup file without changing anything. Returns { ok, error, songs, playlists, settings }. */
export function inspectBackup(text) {
  if (typeof text !== 'string' || text.length > MAX) return { ok: false, error: 'This file is too big to be a backup.' };
  let j;
  try { j = JSON.parse(text); } catch { return { ok: false, error: 'This is not a backup file (not valid JSON).' }; }
  if (!j || j.app !== 'vanilla-music-backup' || !j.library || typeof j.library !== 'object' || Array.isArray(j.library)) return { ok: false, error: 'This is not a Fox Music backup.' };
  if (j.version !== 1) return { ok: false, error: 'This backup comes from a newer version of Fox Music.' };
  const lib = j.library;
  if ((lib.library !== undefined && !Array.isArray(lib.library)) || (lib.playlists !== undefined && !Array.isArray(lib.playlists))) return { ok: false, error: 'The library inside this backup is damaged.' };
  const local = {};
  for (const [k, v] of Object.entries(j.local && typeof j.local === 'object' ? j.local : {})) if (wanted(k) && typeof v === 'string' && v.length < 4 * 1024 * 1024) local[k] = v;
  return { ok: true, library: lib, local, songs: (lib.library || []).length, playlists: (lib.playlists || []).length, settings: Object.keys(local).length, createdAt: j.createdAt || '' };
}

/** Puts a checked backup in place and reloads the app. */
export async function restoreBackup(info) {
  window.__vmRestoring = true; // the app must not save its current state over what is being restored while it closes
  try {
    await api.library.save(info.library);
    for (const k of Object.keys(info.local)) localStorage.setItem(k, info.local[k]);
  } catch (e) {
    window.__vmRestoring = false;
    throw e;
  }
  location.reload();
}
