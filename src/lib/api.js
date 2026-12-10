// Thin wrapper around the Electron preload API. Falls back to a small browser mock
// so the UI can also be previewed in a plain browser (npm run dev -> http://localhost:5173).
import { Capacitor, registerPlugin } from '@capacitor/core';
import { isAndroid, isMobile } from './platform';
import { rankTracks } from './rank';
import { importState } from './addMusic';

const noop = () => () => {};

function pickBrowserFiles() {
  return new Promise((resolve) => {
    const input = document.createElement('input');
    input.type = 'file';
    input.accept = 'audio/*';
    input.multiple = true;
    input.onchange = async () => {
      const out = [];
      for (const f of input.files) {
        const src = URL.createObjectURL(f);
        const duration = await new Promise((r) => {
          const a = new Audio(src);
          a.onloadedmetadata = () => r(a.duration || 0);
          a.onerror = () => r(0);
        });
        out.push({
          id: 'l_' + f.name + f.size,
          kind: 'local',
          src,
          title: f.name.replace(/\.[^.]+$/, ''),
          artist: 'Unknown Artist',
          album: 'Unknown Album',
          duration,
          cover: null,
        });
      }
      resolve(out);
    };
    input.click();
  });
}

// Browser fallback for downloading a song: only files that live in the page (blob: / same origin) can be saved
async function browserDownload(t) {
  if (!t || t.kind !== 'local' || !t.src) return { ok: false, error: 'Downloading YouTube songs needs the desktop or Android app.' };
  const a = document.createElement('a');
  a.href = t.src;
  a.download = [t.artist, t.title].filter(Boolean).join(' - ') + '.mp3';
  document.body.appendChild(a);
  a.click();
  a.remove();
  return { ok: true, path: a.download };
}

// ?demo=1 in a plain browser: fake YouTube results so the search UI can be previewed without the app
const DEMO = typeof location !== 'undefined' && /[?&]demo=1/.test(location.search);
const DEMO_VIDS = [['dQw4w9WgXcQ', 'Rick Astley - Never Gonna Give You Up (Official Video) [4K Remaster]', 'Rick Astley', 213], ['9bZkp7q19f0', 'PSY - GANGNAM STYLE(강남스타일) M/V', 'officialpsy', 253], ['kJQP7kiw5Fk', 'Luis Fonsi - Despacito ft. Daddy Yankee', 'LuisFonsiVEVO', 282], ['fJ9rUzIMcZQ', 'Queen – Bohemian Rhapsody (Official Video Remastered)', 'Queen Official', 359], ['jfKfPfyJRdk', 'lofi hip hop radio - beats to relax/study to', 'Lofi Girl', 0], ['hTWKbfoikeg', 'Nirvana - Smells Like Teen Spirit (Official Music Video)', 'Nirvana - Topic', 301], ['60ItHLz5WEA', 'Alan Walker - Faded', 'Alan Walker', 212], ['2Vv-BfVoq4g', 'Ed Sheeran - Perfect (Official Music Video)', 'Ed Sheeran', 263], ['lTRiuFIWV54', '1 A.M Study Session [lofi hip hop - chill beats] 2 hours mix', 'Lofi Girl', 7200]];
const demoSearch = async (q) => {
  await new Promise((r) => setTimeout(r, 1400));
  return { ok: true, tracks: DEMO_VIDS.map(([id, title, artist, duration]) => ({ id: 'y_' + id, kind: 'yt', videoId: id, title, artist, album: 'YouTube', duration, cover: 'https://i.ytimg.com/vi/' + id + '/hqdefault.jpg' })) };
};

const mock = {
  platform: 'web',
  openExternal: (u) => { window.open(u, '_blank', 'noopener'); },
  net: {
    get: async (url) => { const r = await fetch(url); return { status: r.status, body: await r.text() }; },
    feed: async (url) => { const r = await fetch(url); return { status: r.status, body: await r.text() }; }, // a browser may refuse (CORS); the apps do not
  },
  track: { download: browserDownload, reveal() {} },
  win: { minimize() {}, maximize() {}, close() {}, onMaximized: noop },
  compact: { supported: false, open() {}, close() {}, pin() {}, moveTo() {}, onState: noop },
  player: {
    sendState() {},
    sendLevel() {},
    sendCommand() {},
    onState: (fn) => { if (DEMO && /compact/.test(location.pathname)) fn({ track: { title: 'Neon Skyline', artist: 'Aria Vale', cover: null }, playing: true, time: 74, duration: 200, volume: 0.8, loading: false }); return () => {}; },
    onLevel: noop,
    onCommand: noop,
    onResync: noop,
  },
  library: {
    load: async () => {
      try {
        return JSON.parse(localStorage.getItem('cm-library'));
      } catch {
        return null;
      }
    },
    save: async (d) => {
      try {
        localStorage.setItem('cm-library', JSON.stringify(d));
      } catch {}
      return true;
    },
  },
  files: { pick: pickBrowserFiles, pickFolder: pickBrowserFiles, readDropped: async () => [] },
  yt: {
    status: async () => ({ ok: DEMO }),
    install: async () => ({ ok: false, error: 'Only available in the desktop app' }),
    search: async (q) => (DEMO ? demoSearch(q) : { ok: false, error: 'Only available in the desktop app' }),
    playlist: async () => (DEMO ? { ok: true, title: 'Demo YouTube playlist', tracks: (await demoSearch('x')).tracks.slice(0, 5) } : { ok: false, error: 'Only available in the desktop app' }),
    stream: async () => ({ ok: false, error: 'Only available in the desktop app' }),
    prefetch: async () => true,
  },
};

// ---- phone / Android ---------------------------------------------------------------------------------------
// On a phone there is no separate mini-player window; media actions from the notification travel over a tiny in-process bus.
function makeBus() {
  const subs = { state: new Set(), level: new Set(), command: new Set(), resync: new Set(), compact: new Set(), close: new Set(), nav: new Set() };
  const on = (k) => (fn) => {
    subs[k].add(fn);
    return () => subs[k].delete(fn);
  };
  const emit = (k, v) => subs[k].forEach((f) => f(v));
  let open = false;
  return {
    player: {
      sendState: (s) => emit('state', s),
      sendLevel: (l) => emit('level', l),
      sendCommand: (c) => emit('command', c),
      onState: (fn) => {
        const off = on('state')(fn);
        setTimeout(() => emit('resync'), 0); 
        return off;
      },
      onLevel: on('level'),
      onCommand: on('command'),
      onResync: on('resync'),
    },
    compact: {
      supported: false,
      open: () => { open = true; emit('compact', true); emit('close', false); },
      close: () => { open = false; emit('compact', false); emit('close', true); },
      pin() {},
      moveTo() {},
      onState: (fn) => { const off = on('compact')(fn); fn(open); return off; },
      onGoBack: on('close'),
    },
    onNav: on('nav'),
    emit,
  };
}

export const bus = makeBus();

let native = null;
if (isAndroid) {
  native = registerPlugin('StarlightNative');
  native.addListener('mediaAction', (e) => bus.emit('command', { cmd: 'media', value: e.action }));
  // songs being copied into the app (Add your music): the sheet shows "Importing 12 / 340"
  native.addListener('importProgress', (e) => importState.progress(e && e.done, e && e.total));
  // edge-to-edge: the app draws behind the status / navigation bars and pads itself with their size
  const applyInsets = (i) => {
    const s = document.documentElement.style;
    s.setProperty('--safe-area-inset-top', (i.top || 0) + 'px');
    s.setProperty('--safe-area-inset-bottom', (i.bottom || 0) + 'px');
    s.setProperty('--safe-area-inset-left', (i.left || 0) + 'px');
    s.setProperty('--safe-area-inset-right', (i.right || 0) + 'px');
  };
  native.addListener('insets', applyInsets);
  // the first answer can be empty while the window is still being laid out, so ask a few more times
  const askInsets = () => native.getInsets().then((i) => i && (i.top || i.bottom) && applyInsets(i)).catch(() => {});
  [0, 400, 1200, 3000, 6000].forEach((ms) => setTimeout(askInsets, ms));
  document.addEventListener('visibilitychange', askInsets);
  window.addEventListener('resize', askInsets);
}

/** Turns a stored native track (app-private file path) into something the web view can play / show. */
export function hydrate(t) {
  if (!isAndroid || !t || t.kind !== 'local') return t;
  const out = { ...t };
  if (t.path) out.src = Capacitor.convertFileSrc('file://' + t.path);
  if (t.coverPath) out.cover = Capacitor.convertFileSrc('file://' + t.coverPath);
  return out;
}

const store = {
  load: async () => {
    try {
      const d = JSON.parse(localStorage.getItem('cm-library'));
      if (d && Array.isArray(d.library)) d.library = d.library.map(hydrate);
      if (d && Array.isArray(d.recent)) d.recent = d.recent.map(hydrate);
      return d;
    } catch {
      return null;
    }
  },
  save: async (d) => {
    try {
      localStorage.setItem('cm-library', JSON.stringify(d));
    } catch {}
    return true;
  },
};

const phone = {
  ...mock,
  platform: isAndroid ? 'android' : 'web',
  track: isAndroid
    ? {
        download: (t) =>
          native
            .downloadTrack({ videoId: t.kind === 'yt' ? t.videoId : '', path: t.kind === 'local' ? t.path || '' : '', title: t.title || '', artist: t.artist || '', cover: /^https?:/.test(t.cover || '') ? t.cover : '', duration: t.duration || 0 })
            .then((r) => (r && r.track ? { ...r, track: hydrate(r.track) } : r))
            .catch((e) => ({ ok: false, error: String((e && e.message) || e) })),
        reveal() {},
      }
    : { download: browserDownload, reveal() {} },
  win: mock.win,
  net: isAndroid ? { get: (url) => native.httpGet({ url }), feed: (url) => native.httpFeed({ url }) } : mock.net,
  openExternal: isAndroid ? (u) => { native.openUrl({ url: u }).catch(() => {}); } : mock.openExternal,
  player: bus.player,
  compact: bus.compact,
  library: store,
  files: isAndroid
    ? {
        pick: async () => { try { return ((await native.pickAudio()).tracks || []).map(hydrate); } finally { importState.end(); } },
        pickFolder: async () => { try { return ((await native.pickFolder()).tracks || []).map(hydrate); } finally { importState.end(); } },
        cancelImport: () => native.cancelImport().catch(() => {}),
        readDropped: async () => [],
        remove: (tracks) => native.removeFiles({ paths: tracks.map((t) => t.path).filter(Boolean) }).catch(() => {}),
      }
    : mock.files,
  // music folders the user added (remembered, scanned again at start) and the folder downloads go to
  locations: isAndroid
    ? {
        get: () => native.locGet().catch(() => ({ downloadDir: 'Music / Fox Music', isDefault: true, folders: [] })),
        pickDownloadDir: () => native.locPickDownloadDir().catch(() => ({})),
        resetDownloadDir: () => native.locResetDownloadDir().catch(() => ({})),
        addFolder: async () => { try { return ((await native.pickFolder()).tracks || []).map(hydrate); } finally { importState.end(); } },
        removeFolder: (uri) => native.locRemoveFolder({ uri }).catch(() => ({})),
        rescan: async () => { const r = await native.locRescan(); return { tracks: (r.tracks || []).map(hydrate), missing: [], offline: r.offline || 0 }; },
      }
    : undefined,
  yt: isAndroid
    ? {
        status: async () => ({ ok: true, version: 'NewPipe Extractor', fast: true }),
        install: async () => ({ ok: true }),
        // a search (not a pasted link) is ranked: real songs first, reactions / shorts / loops last
        search: (q) => native.ytSearch({ query: q })
          .then((r) => (r && r.ok && Array.isArray(r.tracks) && !/^https?:\/\//i.test(String(q).trim()) ? { ...r, tracks: rankTracks(r.tracks, q) } : r))
          .catch((e) => ({ ok: false, error: String(e.message || e) })),
        playlist: (link) => native.ytPlaylist({ url: link }).catch((e) => ({ ok: false, error: String(e.message || e) })),
        stream: (videoId, force) => native.ytStream({ videoId, force: !!force }).catch((e) => ({ ok: false, error: String(e.message || e) })),
        prefetch: (ids) => { native.ytPrefetch({ ids }).catch(() => {}); return Promise.resolve(true); },
      }
    : mock.yt,
  nowPlaying: isAndroid
    ? (info) => native.updateNowPlaying(info).catch(() => {})
    : () => {},
  stopPlayback: isAndroid ? () => native.stopPlaybackService().catch(() => {}) : () => {},
  // Android: the wake-up alarm opens the app at the set time, even when it is closed or the screen is locked
  wakeAlarm: isAndroid
    ? { schedule: (at) => (at ? native.scheduleWakeAlarm({ at }) : native.cancelWakeAlarm()).catch(() => {}) }
    : null,
  // Android: a native alarm that backs up the sleep timer (JS timers can be delayed while the phone dozes)
  sleepAlarm: isAndroid
    ? { set: (endsAt) => native.setSleepAlarm({ endsAt }).catch(() => {}), clear: () => native.clearSleepAlarm().catch(() => {}) }
    : null,
  // Android: battery optimisation can kill background playback; Settings uses these to ask for an exemption
  power: isAndroid
    ? { status: () => native.batteryStatus().catch(() => ({ unrestricted: true })), request: () => native.requestBatteryExemption().catch(() => {}) }
    : null,
};

export const isDesktop = typeof window !== 'undefined' && !!window.api;
export const api = (typeof window !== 'undefined' && window.api) || (isMobile ? phone : mock);

