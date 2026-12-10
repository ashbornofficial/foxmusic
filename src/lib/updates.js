import { api } from './api';
import { isAndroid } from './platform';

// The website keeps a small file, https://foxmusic.in/version.json, with the newest version. The app looks at it now and then and,
// when the number is higher than the installed one, offers the download. Nothing is installed without the user's click.
const FEED = 'https://foxmusic.in/version.json';
const SITE = 'https://foxmusic.in/';
const EVERY = 24 * 3600 * 1000; // automatic look-up at most once a day

export const CURRENT = typeof __APP_VERSION__ === 'string' ? __APP_VERSION__ : '0.0.0';

const parts = (v) => String(v).split('.').map((n) => parseInt(n, 10) || 0);
/** > 0 when a is newer than b ("1.10.0" is newer than "1.9.3"). */
export function compareVersions(a, b) {
  const x = parts(a), y = parts(b);
  for (let i = 0; i < Math.max(x.length, y.length); i++) {
    const d = (x[i] || 0) - (y[i] || 0);
    if (d) return d;
  }
  return 0;
}

const safeUrl = (u) => (typeof u === 'string' && u.startsWith(SITE) ? u : '');

/** Keeps only what the app understands from the downloaded file; anything odd is dropped. */
function clean(j) {
  if (!j || typeof j !== 'object' || !/^\d+\.\d+\.\d+$/.test(String(j.version || ''))) return null;
  const d = j.downloads && typeof j.downloads === 'object' ? j.downloads : {};
  return {
    version: String(j.version),
    released: typeof j.released === 'string' ? j.released.slice(0, 20) : '',
    notes: Array.isArray(j.notes) ? j.notes.filter((n) => typeof n === 'string').slice(0, 5).map((n) => n.slice(0, 160)) : [],
    page: safeUrl(j.page) || SITE + '#download',
    windows: safeUrl(d.windows),
    android: safeUrl(d.android),
    mac: safeUrl(d.mac),
  };
}

/** The best link for this device: the installer or APK itself, otherwise the website's download section. */
export function downloadLink(info) {
  const p = isAndroid ? 'android' : api.platform === 'win' ? 'windows' : api.platform === 'mac' ? 'mac' : '';
  return (p && info[p]) || info.page;
}

const store = {
  get: (k) => { try { return localStorage.getItem(k) || ''; } catch { return ''; } },
  set: (k, v) => { try { localStorage.setItem(k, v); } catch { /* private mode */ } },
};
export const skipVersion = (v) => store.set('vm-update-skip', v);
export const skipped = () => store.get('vm-update-skip');

async function fetchFeed() {
  // desktop: the main process asks (no browser rules in the way); phone: a normal request, the website allows it
  if (api.update) {
    const r = await api.update.check();
    return r && r.ok ? r.info : null;
  }
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await fetch(FEED + '?t=' + Date.now(), { cache: 'no-store', signal: ctl.signal });
    return r.ok ? await r.json() : null;
  } finally { clearTimeout(t); }
}

/**
 * Looks for a newer version.
 * Returns { status: 'new' | 'latest' | 'error', info }. An automatic look (manual = false) is skipped when one ran recently,
 * and a version the user chose to skip is reported as 'latest'.
 */
export async function checkForUpdate({ manual = false } = {}) {
  if (!manual && Date.now() - (Number(store.get('vm-update-last')) || 0) < EVERY) {
    // looked recently: no new request, but an update found earlier is offered again on this start
    let seen = null;
    try { seen = clean(JSON.parse(store.get('vm-update-found') || 'null')); } catch { /* none */ }
    return seen && compareVersions(seen.version, CURRENT) > 0 && skipped() !== seen.version ? { status: 'new', info: seen } : { status: 'latest' };
  }
  try {
    const info = clean(await fetchFeed());
    if (!info) return { status: 'error' };
    store.set('vm-update-last', String(Date.now()));
    store.set('vm-update-found', compareVersions(info.version, CURRENT) > 0 ? JSON.stringify({ ...info, downloads: { windows: info.windows, android: info.android, mac: info.mac } }) : '');
    if (compareVersions(info.version, CURRENT) <= 0) return { status: 'latest', info };
    if (!manual && skipped() === info.version) return { status: 'latest', info };
    return { status: 'new', info };
  } catch {
    return { status: 'error' };
  }
}
