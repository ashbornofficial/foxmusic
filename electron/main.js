const { app, BrowserWindow, ipcMain, dialog, protocol, net, session, screen, shell, Menu } = require('electron');
const path = require('node:path');
const fs = require('node:fs');
const crypto = require('node:crypto');
const { pathToFileURL } = require('node:url');
const { spawn } = require('node:child_process');

// The app was renamed (Companion Music -> Starlight FM -> Vanilla Music -> Fox Music): move the data folder (library, settings, yt-dlp) across so nothing is lost.
// Electron may already have created an empty "Fox Music" folder by now, so the test is "no library there yet", not "no folder".
// An old folder is moved when the new one does not exist, otherwise copied in (nothing in the new folder is overwritten, the old one stays as a backup).
try {
  const base = app.getPath('appData');
  const newDir = path.join(base, 'Fox Music');
  if (!fs.existsSync(path.join(newDir, 'library.json'))) {
    for (const oldName of ['Vanilla Music', 'Starlight FM', 'Companion Music']) {
      const oldDir = path.join(base, oldName);
      if (!fs.existsSync(oldDir)) continue;
      if (!fs.existsSync(newDir)) fs.renameSync(oldDir, newDir);
      else fs.cpSync(oldDir, newDir, { recursive: true, force: false, errorOnExist: false, filter: (src) => !/[\\/](Cache|Code Cache|GPUCache|DawnGraphiteCache|DawnWebGPUCache|GrShaderCache|ShaderCache|GPUPersistentCache)([\\/]|$)/.test(src) });
      break;
    }
  }
} catch {
  /* keep going with a fresh profile */
}

const isDev = process.env.NODE_ENV === 'development';
const DEV_URL = 'http://localhost:5173';

protocol.registerSchemesAsPrivileged([
  {
    scheme: 'media',
    privileges: { standard: true, secure: true, stream: true, supportFetchAPI: true, corsEnabled: true, bypassCSP: true },
  },
]);

let mainWin = null;
let compactWin = null;

const userData = () => app.getPath('userData');
const coversDir = () => path.join(userData(), 'covers');
const binDir = () => path.join(userData(), 'bin');
const libraryFile = () => path.join(userData(), 'library.json');
const mediaUrl = (p) => 'media://local/' + encodeURIComponent(p);

function loadPage(win, page) {
  if (isDev) win.loadURL(`${DEV_URL}/${page}`);
  else win.loadFile(path.join(__dirname, '..', 'dist', page));
}

function createMain() {
  mainWin = new BrowserWindow({
    width: 1500,
    height: 860,
    minWidth: 1180,
    minHeight: 680,
    // macOS: the native traffic lights, inset into the sidebar. Windows / Linux: the native minimise / maximise / close buttons drawn
    // over our top bar (always clickable, support snap layouts). The page leaves room for them (see --z / .top in app.css).
    titleBarStyle: process.platform === 'darwin' ? 'hiddenInset' : 'hidden',
    ...(process.platform === 'darwin' ? { trafficLightPosition: { x: 16, y: 16 } } : { titleBarOverlay: { color: '#121212', symbolColor: '#ffffff', height: 44 } }),
    backgroundColor: '#121212',
    title: 'Fox Music',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  loadPage(mainWin, 'index.html');
  // The UI is laid out for a 1672px-wide canvas; scale it to the window so it looks the same at any size.
  const fitZoom = () => {
    if (!mainWin || mainWin.isDestroyed()) return;
    const [w] = mainWin.getContentSize();
    const forced = parseFloat(process.env.STARLIGHT_ZOOM); // used when recording promo footage at an exact size
    const z = Number.isFinite(forced) ? forced : Math.max(0.68, Math.min(1.3, w / 1672));
    mainWin.webContents.setZoomFactor(z);
    if (process.platform !== 'darwin' && mainWin.setTitleBarOverlay) {
      try { mainWin.setTitleBarOverlay({ height: Math.max(36, Math.min(56, Math.round(62 * z))) }); } catch {}
    }
    // the page needs the zoom to keep room for the macOS traffic lights (they are not scaled)
    mainWin.webContents.executeJavaScript(`document.documentElement.style.setProperty('--z', '${z}')`).catch(() => {});
  };
  mainWin.webContents.on('did-finish-load', fitZoom);
  mainWin.on('resize', fitZoom);
  // Windows / Linux: the close button hides the window to the tray so the music keeps playing (Quit is in the tray menu)
  mainWin.on('close', (e) => {
    if (quitting || process.platform === 'darwin' || !trayCfg().closeToTray || !tray) return;
    e.preventDefault();
    mainWin.hide();
  });
  mainWin.on('closed', () => {
    mainWin = null;
    if (compactWin) compactWin.close();
    app.quit();
  });
  mainWin.on('maximize', () => mainWin.webContents.send('win:maximized', true));
  mainWin.on('unmaximize', () => mainWin.webContents.send('win:maximized', false));
}

// ---- tray icon (Windows / Linux) ---------------------------------------------------
let tray = null;
let quitting = false;
app.on('before-quit', () => { quitting = true; });
const trayFile = () => path.join(userData(), 'tray.json');
const trayCfg = () => {
  try { return { closeToTray: true, ...JSON.parse(fs.readFileSync(trayFile(), 'utf8')) }; } catch { return { closeToTray: true }; }
};
function showMain() {
  if (!mainWin || mainWin.isDestroyed()) return;
  if (mainWin.isMinimized()) mainWin.restore();
  mainWin.show();
  mainWin.focus();
}
function createTray() {
  if (process.platform === 'darwin' || tray) return;
  try {
    const { Tray, nativeImage } = require('electron');
    tray = new Tray(nativeImage.createFromPath(path.join(__dirname, 'tray.png')).resize({ width: 32, height: 32 }));
    tray.setToolTip('Fox Music');
    const send = (cmd) => mainWin?.webContents.send('player:command', { cmd });
    const build = () => Menu.buildFromTemplate([
      { label: 'Show Fox Music', click: showMain },
      { type: 'separator' },
      { label: 'Play / Pause', click: () => send('toggle') },
      { label: 'Next', click: () => send('next') },
      { label: 'Previous', click: () => send('prev') },
      { type: 'separator' },
      { label: 'Close button hides to tray', type: 'checkbox', checked: trayCfg().closeToTray, click: (item) => {
        try { fs.writeFileSync(trayFile(), JSON.stringify({ closeToTray: item.checked })); } catch { /* read-only profile */ }
      } },
      { label: 'Quit', click: () => app.quit() },
    ]);
    tray.setContextMenu(build());
    tray.on('click', () => (mainWin && mainWin.isVisible() ? mainWin.hide() : showMain()));
  } catch {
    tray = null; // no tray on this desktop: the close button then quits as before
  }
}

function openCompact() {
  if (compactWin) {
    compactWin.show();
    return;
  }
  const { workArea } = screen.getPrimaryDisplay();
  const w = 440;
  const h = 150;
  compactWin = new BrowserWindow({
    width: w,
    height: h,
    x: workArea.x + workArea.width - w - 24,
    y: workArea.y + workArea.height - h - 24,
    frame: false,
    transparent: true,
    resizable: false,
    alwaysOnTop: true,
    hasShadow: false,
    skipTaskbar: false,
    title: 'Fox Music - Mini player',
    webPreferences: {
      preload: path.join(__dirname, 'preload.js'),
      contextIsolation: true,
      nodeIntegration: false,
      backgroundThrottling: false,
    },
  });
  compactWin.setAlwaysOnTop(true, 'floating');
  loadPage(compactWin, 'compact.html');
  compactWin.webContents.on('did-finish-load', () => {
    // ask the player window to push the current state right away
    if (mainWin) mainWin.webContents.send('player:resync');
  });
  compactWin.on('closed', () => {
    compactWin = null;
    if (mainWin) {
      mainWin.show();
      mainWin.webContents.send('compact:state', false);
    }
  });
  if (mainWin) {
    mainWin.hide();
    mainWin.webContents.send('compact:state', true);
  }
}

function closeCompact() {
  if (compactWin) compactWin.close();
}

// ---- window controls -------------------------------------------------------
ipcMain.on('win:minimize', (e) => BrowserWindow.fromWebContents(e.sender)?.minimize());
ipcMain.on('win:maximize', (e) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w) return;
  if (process.platform === 'darwin') return w.setFullScreen(!w.isFullScreen());
  w.isMaximized() ? w.unmaximize() : w.maximize();
});
ipcMain.on('win:close', (e) => BrowserWindow.fromWebContents(e.sender)?.close());
ipcMain.on('win:overlay', (e, o) => {
  const w = BrowserWindow.fromWebContents(e.sender);
  if (!w || process.platform === 'darwin' || !w.setTitleBarOverlay || !o) return;
  try { w.setTitleBarOverlay({ color: String(o.color), symbolColor: String(o.symbolColor) }); } catch {}
});
ipcMain.on('compact:open', openCompact);
ipcMain.on('compact:close', closeCompact);
ipcMain.on('compact:moveTo', (_e, x, y) => {
  if (!compactWin || !Number.isFinite(x) || !Number.isFinite(y)) return;
  const b = compactWin.getBounds();
  compactWin.setBounds({ x: Math.round(x), y: Math.round(y), width: b.width, height: b.height });
});
ipcMain.on('compact:pin', (e, on) => compactWin?.setAlwaysOnTop(!!on, 'floating'));

// ---- player <-> companion sync --------------------------------------------
ipcMain.on('player:state', (_e, state) => compactWin?.webContents.send('player:state', state));
ipcMain.on('player:level', (_e, level) => compactWin?.webContents.send('player:level', level));
ipcMain.on('player:command', (_e, cmd) => mainWin?.webContents.send('player:command', cmd));

// ---- phone remote (Jam), HTTP API and MCP server (see remote.js) ----------------
const remoteCfgFile = () => path.join(userData(), 'remote.json');
const remote = require('./remote').createRemote({
  sendCommand: (c) => mainWin?.webContents.send('player:command', c),
  ytSearch: (q) => ytSearch(q),
  loadCfg: () => { try { return JSON.parse(fs.readFileSync(remoteCfgFile(), 'utf8')); } catch { return {}; } },
  saveCfg: (c) => { try { fs.writeFileSync(remoteCfgFile(), JSON.stringify(c)); } catch { /* read-only profile */ } },
});
ipcMain.on('remote:state', (_e, s) => remote.setState(s));
ipcMain.handle('remote:status', () => remote.status());
ipcMain.handle('remote:set', (_e, patch) => {
  const p = patch || {};
  return remote.apply({ jam: typeof p.jam === 'boolean' ? p.jam : undefined, mcp: typeof p.mcp === 'boolean' ? p.mcp : undefined, regenKey: p.regenKey === true });
});
app.on('before-quit', () => { remote.stop(); });

// ---- library ----------------------------------------------------------------
ipcMain.handle('library:load', () => {
  try {
    return JSON.parse(fs.readFileSync(libraryFile(), 'utf8'));
  } catch {
    return null;
  }
});
ipcMain.handle('library:save', (_e, data) => {
  try {
    fs.mkdirSync(userData(), { recursive: true });
    fs.writeFileSync(libraryFile(), JSON.stringify(data));
    return true;
  } catch {
    return false;
  }
});

const AUDIO_EXT = new Set(['.mp3', '.wav', '.flac', '.ogg', '.m4a', '.aac', '.opus', '.wma']);

function walk(dir, out = []) {
  let entries = [];
  try {
    entries = fs.readdirSync(dir, { withFileTypes: true });
  } catch {
    return out;
  }
  for (const ent of entries) {
    const full = path.join(dir, ent.name);
    if (ent.isDirectory()) walk(full, out);
    else if (AUDIO_EXT.has(path.extname(ent.name).toLowerCase())) out.push(full);
  }
  return out;
}

async function readTrack(filePath) {
  const base = {
    id: 'l_' + crypto.createHash('sha1').update(filePath).digest('hex').slice(0, 16),
    kind: 'local',
    path: filePath,
    src: mediaUrl(filePath),
    title: path.basename(filePath, path.extname(filePath)),
    artist: 'Unknown Artist',
    album: 'Unknown Album',
    duration: 0,
    cover: null,
  };
  try {
    const mm = await import('music-metadata');
    const meta = await mm.parseFile(filePath, { skipPostHeaders: true });
    const c = meta.common;
    if (c.title) base.title = c.title;
    if (c.artist) base.artist = c.artist;
    if (c.album) base.album = c.album;
    base.duration = meta.format.duration || 0;
    const pic = c.picture && c.picture[0];
    if (pic) {
      fs.mkdirSync(coversDir(), { recursive: true });
      const ext = pic.format && pic.format.includes('png') ? 'png' : 'jpg';
      const coverPath = path.join(coversDir(), base.id + '.' + ext);
      if (!fs.existsSync(coverPath)) fs.writeFileSync(coverPath, pic.data);
      base.cover = mediaUrl(coverPath);
    }
  } catch {
    /* keep fallback metadata */
  }
  return base;
}

async function readMany(files) {
  const out = [];
  for (const f of files) out.push(await readTrack(f));
  return out;
}

ipcMain.handle('files:pick', async () => {
  const r = await dialog.showOpenDialog(mainWin, {
    title: 'Add music files',
    properties: ['openFile', 'multiSelections'],
    filters: [{ name: 'Audio', extensions: [...AUDIO_EXT].map((e) => e.slice(1)) }],
  });
  if (r.canceled) return [];
  return readMany(r.filePaths);
});

ipcMain.handle('files:pickFolder', async () => {
  const r = await dialog.showOpenDialog(mainWin, { title: 'Add music folder', properties: ['openDirectory'] });
  if (r.canceled) return [];
  return readMany(walk(r.filePaths[0]));
});

ipcMain.handle('files:readPaths', async (_e, paths) => {
  const files = [];
  for (const p of paths) {
    try {
      if (fs.statSync(p).isDirectory()) walk(p, files);
      else if (AUDIO_EXT.has(path.extname(p).toLowerCase())) files.push(p);
    } catch {}
  }
  return readMany(files);
});

// ---- yt-dlp ------------------------------------------------------------------
const IS_WIN = process.platform === 'win32';
const IS_MAC = process.platform === 'darwin';
// Windows: the official "onedir" build (starts ~3x faster than the single-file exe, which unpacks itself on every run).
const ytdlpOnedir = () => path.join(binDir(), 'ytdlp', 'yt-dlp.exe');
// macOS / Linux: one self-contained binary downloaded next to the app data
const ytdlpUnix = () => path.join(binDir(), 'yt-dlp');
const hasYtdlp = () => (IS_WIN ? fs.existsSync(ytdlpOnedir()) || fs.existsSync(path.join(binDir(), 'yt-dlp.exe')) : fs.existsSync(ytdlpUnix()));
function ytdlpPath() {
  if (IS_WIN) {
    if (fs.existsSync(ytdlpOnedir())) return ytdlpOnedir();
    const local = path.join(binDir(), 'yt-dlp.exe');
    return fs.existsSync(local) ? local : 'yt-dlp';
  }
  if (fs.existsSync(ytdlpUnix())) return ytdlpUnix();
  // apps started from Finder don't inherit the shell PATH, so also look in the usual Homebrew locations
  for (const p of ['/opt/homebrew/bin/yt-dlp', '/usr/local/bin/yt-dlp']) if (fs.existsSync(p)) return p;
  return 'yt-dlp';
}

// yt-dlp's own errors are long and technical: turn the common ones into a sentence that says what to do.
// After a "not a bot" check the background warm-up pauses for a while, so no extra requests go to YouTube.
let ytBlockedUntil = 0;
function friendlyYtError(raw) {
  const lines = String(raw || '').split('\n').map((l) => l.trim()).filter(Boolean);
  const msg = lines.reverse().find((l) => /^ERROR/i.test(l)) || lines[0] || 'yt-dlp failed';
  const all = String(raw || '');
  if (/not a bot|confirm you.?re not a bot|sign in to confirm/i.test(all) && !/age/i.test(msg)) {
    ytBlockedUntil = Date.now() + 10 * 60 * 1000;
    return 'YouTube is asking this internet connection to prove it is not a bot, so the song could not load. Turn off any VPN or proxy, try another network (for example a phone hotspot), or wait 15-30 minutes and try again.';
  }
  if (/HTTP Error 429|Too Many Requests/i.test(all)) {
    ytBlockedUntil = Date.now() + 10 * 60 * 1000;
    return 'YouTube says there were too many requests from this connection. Wait a few minutes and try again.';
  }
  if (/confirm your age|age.?restricted|inappropriate for some users/i.test(all)) return 'This video is age-restricted, so it cannot be played here.';
  if (/Video unavailable|Private video|This video is (not available|private)|has been removed|blocked it in your country|not made this video available/i.test(all)) return 'This video is not available (it may be private, removed or blocked in your country). Try another version of the song.';
  if (/live event will begin|Premieres in/i.test(all)) return 'This live stream or premiere has not started yet.';
  if (/Unable to download|getaddrinfo|ENOTFOUND|ETIMEDOUT|ECONNRESET|Network is unreachable|timed out|Temporary failure in name resolution/i.test(all)) return 'Could not reach YouTube. Check your internet connection and try again.';
  return msg.replace(/^ERROR:\s*(\[[^\]]*\]\s*)?(\S{6,}:\s*)?/i, '').slice(0, 200) || 'yt-dlp failed';
}

function runYtdlp(args, timeout = 45000) {
  return new Promise((resolve, reject) => {
    let out = '';
    let err = '';
    let proc;
    try {
      proc = spawn(ytdlpPath(), args, { windowsHide: true });
    } catch (e) {
      return reject(new Error('yt-dlp not found'));
    }
    const timer = setTimeout(() => {
      proc.kill();
      reject(new Error('yt-dlp timed out'));
    }, timeout);
    proc.stdout.on('data', (d) => (out += d));
    proc.stderr.on('data', (d) => (err += d));
    proc.on('error', () => {
      clearTimeout(timer);
      reject(new Error('yt-dlp not found'));
    });
    proc.on('close', (code) => {
      clearTimeout(timer);
      code === 0 ? resolve(out) : reject(new Error(friendlyYtError(err)));
    });
  });
}

const toYtTrack = (e) => ({
  id: 'y_' + e.id,
  kind: 'yt',
  videoId: e.id,
  title: e.title || 'Unknown',
  artist: e.channel || e.uploader || 'YouTube',
  album: 'YouTube',
  duration: e.duration || 0,
  cover: (e.thumbnails && e.thumbnails.length ? e.thumbnails[e.thumbnails.length - 1].url : null) || `https://i.ytimg.com/vi/${e.id}/hqdefault.jpg`,
});

// `--version` itself costs a process start, so share one result (the startup warm-up and the UI's check are the same call)
let ytStatus = null;
function getYtStatus(force = false) {
  if (force || !ytStatus) {
    ytStatus = runYtdlp(['--version'], 30000)
      .then((v) => ({ ok: true, version: v.trim(), fast: !IS_WIN || fs.existsSync(ytdlpOnedir()) }))
      .catch(() => {
        ytStatus = null; // allow a retry later (e.g. after installing)
        return { ok: false };
      });
  }
  return ytStatus;
}
ipcMain.handle('yt:status', () => getYtStatus());

ipcMain.handle('yt:install', () => installYtdlp());

// The Windows installer ships the official onedir build in <resources>/ytdlp: copy it next to the app data on the first start,
// so nobody has to install yt-dlp by hand. (macOS / Linux have no bundled copy and download it silently instead.)
const bundledYtdlpDir = () => path.join(process.resourcesPath || '', 'ytdlp');
function seedBundledYtdlp() {
  try {
    if (!IS_WIN || hasYtdlp() || !fs.existsSync(path.join(bundledYtdlpDir(), 'yt-dlp.exe'))) return false;
    fs.mkdirSync(binDir(), { recursive: true });
    fs.cpSync(bundledYtdlpDir(), path.join(binDir(), 'ytdlp'), { recursive: true });
    return hasYtdlp();
  } catch {
    return false;
  }
}

// Silent upkeep at start-up: make sure yt-dlp exists, then (at most once a day) swap in the newest release, because YouTube
// changes often and an old yt-dlp stops finding songs. Every failure is ignored: the installed copy keeps working.
async function ensureYtdlp() {
  try {
    if (!hasYtdlp() && !seedBundledYtdlp()) {
      const r = await installYtdlp();
      if (!r.ok) return;
    }
    const stamp = path.join(binDir(), 'ytdlp-checked.txt');
    let last = 0;
    try { last = Number(fs.readFileSync(stamp, 'utf8')) || 0; } catch { /* never checked */ }
    if (Date.now() - last < 24 * 3600 * 1000) return;
    const cur = (await getYtStatus()).version;
    const res = await net.fetch('https://api.github.com/repos/yt-dlp/yt-dlp/releases/latest', { headers: { 'User-Agent': 'FoxMusic', Accept: 'application/vnd.github+json' } });
    if (!res.ok) return;
    const latest = String((await res.json()).tag_name || '').trim();
    fs.writeFileSync(stamp, String(Date.now()));
    if (latest && cur && latest !== cur) await installYtdlp();
  } catch { /* offline or rate limited: try again on the next start */ }
}

async function installYtdlp() {
  try {
    fs.mkdirSync(binDir(), { recursive: true });
    if (!IS_WIN) {
      const asset = IS_MAC ? 'yt-dlp_macos' : 'yt-dlp_linux';
      const r = await net.fetch(`https://github.com/yt-dlp/yt-dlp/releases/latest/download/${asset}`);
      if (!r.ok) throw new Error('Download failed (' + r.status + ')');
      fs.writeFileSync(ytdlpUnix(), Buffer.from(await r.arrayBuffer()));
      fs.chmodSync(ytdlpUnix(), 0o755);
      getYtStatus(true);
      return { ok: true };
    }
    const res = await net.fetch('https://github.com/yt-dlp/yt-dlp/releases/latest/download/yt-dlp_win.zip');
    if (!res.ok) throw new Error('Download failed (' + res.status + ')');
    const zip = path.join(binDir(), 'yt-dlp_win.zip');
    const dest = path.join(binDir(), 'ytdlp');
    fs.writeFileSync(zip, Buffer.from(await res.arrayBuffer()));
    fs.rmSync(dest, { recursive: true, force: true });
    fs.mkdirSync(dest, { recursive: true });
    // Windows 10+ ships bsdtar, which can unpack zip archives
    await new Promise((resolve, reject) => {
      const p = spawn('tar', ['-xf', zip, '-C', dest], { windowsHide: true });
      p.on('error', () => reject(new Error('Could not unpack yt-dlp (tar missing)')));
      p.on('close', (code) => (code === 0 ? resolve() : reject(new Error('Could not unpack yt-dlp'))));
    });
    fs.rmSync(zip, { force: true });
    if (!fs.existsSync(ytdlpOnedir())) throw new Error('yt-dlp.exe not found in the download');
    getYtStatus(true);
    return { ok: true };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

ipcMain.handle('yt:search', (_e, query) => ytSearch(query));
async function ytSearch(query) {
  const isUrl = /^https?:\/\//i.test(query);
  if (!isUrl) {
    // fast path: YouTube's web API answers in about a second (yt-dlp needs ~5 s); yt-dlp is the fallback
    try {
      const found = await ytFast.search(query, (u, o) => net.fetch(u, o));
      if (found.length) return { ok: true, tracks: found.map(toYtTrack) };
    } catch { /* fall through to yt-dlp */ }
  }
  try {
    const args = isUrl
      ? ['-J', '--no-playlist', '--flat-playlist', query]
      : ['-J', '--flat-playlist', `ytsearch25:${query}`];
    const json = JSON.parse(await runYtdlp(args, 60000));
    const entries = (json.entries ? json.entries : [json]).filter((e) => e && e.id);
    // a search is ranked like the fast path (real songs first); a pasted link is left as it is
    return { ok: true, tracks: (isUrl ? entries : ytFast.rankBy(entries, query, ytFast.fromYtdlp)).map(toYtTrack) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
}

// A YouTube playlist link -> its songs (first 300). Only the playlist id is taken from the link, and the address that is
// handed to yt-dlp is rebuilt from it, so this cannot be used to make yt-dlp open some other website.
ipcMain.handle('yt:playlist', async (_e, link) => {
  try {
    let u;
    try { u = new URL(String(link).trim()); } catch { return { ok: false, error: 'That is not a web address.' }; }
    const id = u.searchParams.get('list');
    const host = u.hostname.toLowerCase();
    if (u.protocol !== 'https:' || !(/^((www|m|music)\.)?youtube\.com$/.test(host) || host === 'youtu.be') || !/^[\w-]{10,64}$/.test(id || '')) {
      return { ok: false, error: 'Paste a YouTube playlist link (the address has "list=" in it).' };
    }
    const json = JSON.parse(await runYtdlp(['-J', '--flat-playlist', '--playlist-end', '300', `https://www.youtube.com/playlist?list=${id}`], 120000));
    const tracks = (json.entries || []).filter((e) => e && e.id).map(toYtTrack);
    if (!tracks.length) return { ok: false, error: 'No songs found. Is the playlist private?' };
    return { ok: true, title: String(json.title || 'YouTube playlist').slice(0, 80), tracks };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});

// Resolving a stream URL spawns yt-dlp (several seconds), so results are cached until the URL expires,
// concurrent requests for the same video share one process, and likely-next tracks are prefetched.
const streamCache = new Map(); // videoId -> { url, exp }
const streamInflight = new Map(); // videoId -> Promise<string>

// the links are also kept on disk, so a song played earlier (even before a restart) starts without waiting for yt-dlp
const streamFile = () => path.join(app.getPath('userData'), 'stream-cache.json');
let streamSaveTimer = null;
function loadStreamCache() {
  try {
    const j = JSON.parse(fs.readFileSync(streamFile(), 'utf8'));
    for (const [id, v] of Object.entries(j)) {
      if (/^[\w-]{11}$/.test(id) && v && typeof v.url === 'string' && v.url.startsWith('https://') && v.exp > Date.now()) streamCache.set(id, v);
    }
  } catch { /* no file yet */ }
}
function saveStreamCacheSoon() {
  clearTimeout(streamSaveTimer);
  streamSaveTimer = setTimeout(() => {
    const live = [...streamCache.entries()].filter(([, v]) => v.exp > Date.now()).slice(-300);
    fs.writeFile(streamFile(), JSON.stringify(Object.fromEntries(live)), () => {});
  }, 3000);
}
app.whenReady().then(loadStreamCache);

function resolveStream(videoId, force = false) {
  const hit = streamCache.get(videoId);
  if (!force && hit && hit.exp > Date.now()) return Promise.resolve(hit.url);
  if (streamInflight.has(videoId)) return streamInflight.get(videoId);
  const p = runYtdlp(
    ['-f', 'bestaudio[ext=m4a]/bestaudio', '-g', '--no-playlist', '--no-warnings', '--socket-timeout', '10', `https://www.youtube.com/watch?v=${videoId}`],
    45000
  )
    .then((out) => {
      const url = out.trim().split('\n')[0];
      if (!url) throw new Error('No audio stream found');
      const m = /[?&]expire=(\d+)/.exec(url);
      const exp = m ? Number(m[1]) * 1000 - 10 * 60 * 1000 : Date.now() + 60 * 60 * 1000;
      streamCache.set(videoId, { url, exp });
      saveStreamCacheSoon();
      return url;
    })
    .finally(() => streamInflight.delete(videoId));
  streamInflight.set(videoId, p);
  return p;
}

ipcMain.handle('yt:stream', async (_e, videoId, force) => {
  try {
    return { ok: true, url: await resolveStream(videoId, !!force) };
  } catch (e) {
    return { ok: false, error: e.message };
  }
});

// fire-and-forget warm-up, one at a time so it never competes with a track the user just started
// two lanes: the top search results are ready about twice as fast, and a song the user just clicked still gets its own process at once
const prefetchLanes = [Promise.resolve(), Promise.resolve()];
let prefetchNext = 0;
ipcMain.handle('yt:prefetch', (_e, ids) => {
  if (Date.now() < ytBlockedUntil) return false; // YouTube just refused this connection: no warm-up requests for a while
  for (const id of (ids || []).slice(0, 5)) {
    const lane = prefetchNext++ % prefetchLanes.length;
    prefetchLanes[lane] = prefetchLanes[lane].then(() => resolveStream(id).catch(() => {}));
  }
  return true;
});

// ---- download the current song ------------------------------------------------------
const safeName = (s) => String(s || '').replace(/[<>:"/\\|?*\u0000-\u001f]/g, '_').replace(/\s+/g, ' ').trim().slice(0, 120);
const trackFileBase = (t) => safeName([t.artist && t.artist !== 'Unknown Artist' && t.artist !== 'YouTube' ? t.artist : '', t.title || 'track'].filter(Boolean).join(' - ')) || 'track';

// plain GET for the lyrics sources that have no CORS headers (only a few known hosts)
const NET_HOSTS = new Set(['music.163.com', 'api.lyrics.ovh', 'lrclib.net', 'musicbrainz.org', 'en.wikipedia.org']);
ipcMain.handle('net:get', async (_e, url) => {
  const u = new URL(url);
  if (u.protocol !== 'https:' || !NET_HOSTS.has(u.hostname)) throw new Error('host not allowed');
  const headers = { 'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) Chrome/124 Safari/537.36' };
  if (u.hostname === 'music.163.com') headers.Referer = 'https://music.163.com/';
  if (u.hostname === 'musicbrainz.org') headers['User-Agent'] = 'FoxMusic/1.9 ( https://github.com/ashbornofficial/foxmusic )'; // MusicBrainz asks apps to identify themselves
  const r = await net.fetch(url, { headers });
  return { status: r.status, body: await r.text() };
});

// Podcasts (src/lib/podcasts.js): a podcast's feed can live on any website, so this fetches any https address - but only to read
// text: never an IP address or localhost, redirects are followed by the network stack, the wait is 12 s and the answer is cut at 6 MB.
ipcMain.handle('net:feed', async (_e, url) => {
  const u = new URL(String(url));
  const h = u.hostname.toLowerCase();
  if (u.protocol !== 'https:' || /^[\d.]+$/.test(h) || h.includes(':') || h === 'localhost' || h.endsWith('.local') || h.endsWith('.internal')) throw new Error('not allowed');
  const r = await net.fetch(u.href, { headers: { 'User-Agent': 'FoxMusic-Podcasts/1.0', Accept: 'application/rss+xml, application/xml, text/xml, application/json;q=0.9, */*;q=0.5' }, signal: AbortSignal.timeout(12000) });
  const buf = Buffer.from(await r.arrayBuffer()).subarray(0, 6 * 1024 * 1024);
  return { status: r.status, body: buf.toString('utf8') };
});

// Network access for plugins (src/lib/pluginHost.js): https only, only the websites the plugin listed (checked again on every
// redirect), never an IP address or localhost, answers cut at 2 MB
ipcMain.handle('net:plugin', async (_e, req) => {
  const { url, method, headers, body, hosts } = req || {};
  const allowed = (h) => Array.isArray(hosts) && hosts.length <= 8 && hosts.some((x) => typeof x === 'string' && (h === x || h.endsWith('.' + x)));
  const hdr = { 'User-Agent': 'FoxMusic-Plugin/1.0' };
  for (const [k, v] of Object.entries(headers && typeof headers === 'object' ? headers : {})) if (typeof v === 'string' && v.length < 400 && /^[\w-]{1,40}$/.test(k)) hdr[k] = v;
  let cur = String(url);
  for (let hop = 0; hop < 4; hop++) {
    const u = new URL(cur);
    const h = u.hostname.toLowerCase();
    if (u.protocol !== 'https:' || /^[\d.]+$/.test(h) || h.includes(':') || h === 'localhost' || !allowed(h)) throw new Error('not allowed');
    const r = await net.fetch(u.href, {
      method: method === 'POST' ? 'POST' : 'GET', headers: hdr, body: method === 'POST' && typeof body === 'string' ? body : undefined,
      redirect: 'manual', signal: AbortSignal.timeout(10000),
    });
    const loc = r.headers.get('location');
    if (r.status >= 300 && r.status < 400 && loc) { cur = new URL(loc, u).href; continue; }
    return { status: r.status, body: Buffer.from(await r.arrayBuffer()).subarray(0, 2000000).toString('utf8') };
  }
  throw new Error('too many redirects');
});

// Discord status: the page sends { enabled, activity }, discord.js shows it through the local Discord app and reports whether Discord was found
const discord = require('./discord');
const ytFast = require('./youtube');
ipcMain.handle('discord:set', (_e, cfg) => { discord.set(cfg); return discord.getStatus(); });
ipcMain.handle('discord:status', () => discord.getStatus());
discord.onStatus((s) => { if (mainWin && !mainWin.isDestroyed()) mainWin.webContents.send('discord:status', s); });
app.on('before-quit', () => discord.close());

// ListenBrainz scrobbling: only two fixed endpoints of one host, so the page cannot use this to reach anything else
const LB_PATHS = new Set(['submit-listens', 'validate-token']);
ipcMain.handle('net:lb', async (_e, req) => {
  const { method, path: p, token, body } = req || {};
  if (!LB_PATHS.has(p) || (method !== 'GET' && method !== 'POST') || typeof token !== 'string' || token.length > 100) throw new Error('not allowed');
  const r = await net.fetch('https://api.listenbrainz.org/1/' + p, {
    method,
    headers: { Authorization: 'Token ' + token, 'Content-Type': 'application/json' },
    body: method === 'POST' ? JSON.stringify(body || {}) : undefined,
  });
  return { status: r.status, body: await r.text() };
});

// Downloaded songs live in <Music>/Fox Music (the old <Music>/Vanilla Music folder is still scanned). They are added to the library automatically (and found again on the next start).
const downloadsDir = () => {
  const d = path.join(app.getPath('music'), 'Fox Music');
  fs.mkdirSync(d, { recursive: true });
  return d;
};

ipcMain.handle('track:download', async (e, track) => {
  const win = BrowserWindow.fromWebContents(e.sender);
  try {
    const base = trackFileBase(track || {});
    if (track.kind === 'local' && track.path) {
      const ext = path.extname(track.path) || '.mp3';
      const r = await dialog.showSaveDialog(win, {
        title: 'Save a copy of this song',
        defaultPath: path.join(downloadsDir(), base + ext),
        filters: [{ name: 'Audio', extensions: [ext.slice(1)] }],
      });
      if (r.canceled || !r.filePath) return { ok: false, canceled: true };
      fs.copyFileSync(track.path, r.filePath);
      return { ok: true, path: r.filePath };
    }
    if (track.kind === 'yt' && track.videoId) {
      if (!hasYtdlp()) return { ok: false, error: 'Install yt-dlp first (Settings -> YouTube) to download from YouTube.' };
      const dir = downloadsDir();
      const stem = base;
      await runYtdlp(
        ['-f', 'bestaudio[ext=m4a]/bestaudio', '--no-playlist', '--no-warnings', '--socket-timeout', '15', '-o', path.join(dir, stem + '.%(ext)s'), `https://www.youtube.com/watch?v=${track.videoId}`],
        10 * 60 * 1000
      );
      const found = fs.readdirSync(dir).find((f) => f.startsWith(stem + '.') && !f.endsWith('.part') && !f.endsWith('.ytdl'));
      if (!found) return { ok: false, error: 'The download finished but the file was not found.' };
      const full = path.join(dir, found);
      // the file has no tags: use what we know about the song, and keep the YouTube thumbnail as the cover
      const lib = await readTrack(full);
      lib.title = track.title || lib.title;
      lib.artist = track.artist && track.artist !== 'YouTube' ? track.artist : lib.artist;
      lib.album = 'Downloads';
      if (!lib.cover && track.cover) lib.cover = track.cover;
      return { ok: true, path: full, track: lib };
    }
    return { ok: false, error: 'This song cannot be downloaded.' };
  } catch (err) {
    return { ok: false, error: err.message || String(err) };
  }
});

// every audio file in the downloads folder (the renderer adds the ones it does not know yet)
ipcMain.handle('downloads:scan', async (_e, known) => {
  try {
    const dir = downloadsDir();
    const skip = new Set(Array.isArray(known) ? known : []);
    const oldDir = path.join(app.getPath('music'), 'Vanilla Music');
    const files = [...walk(dir), ...(fs.existsSync(oldDir) ? walk(oldDir) : [])].filter((f) => !skip.has(f)).slice(0, 2000);
    const out = [];
    for (const f of files) {
      const t = await readTrack(f);
      t.album = t.album === 'Unknown Album' ? 'Downloads' : t.album;
      if (!t.cover) { /* leave empty: the UI shows a placeholder */ }
      // "Artist - Title" file names (how downloads are saved) give a better title than the bare file name
      if (t.title === path.basename(f, path.extname(f))) {
        const m = /^(.+?) - (.+)$/.exec(t.title);
        if (m) { t.artist = t.artist === 'Unknown Artist' ? m[1] : t.artist; t.title = m[2]; }
      }
      out.push(t);
    }
    return out;
  } catch {
    return [];
  }
});
// newest-version file kept on the website; FOX_UPDATE_URL lets a test point at another address
ipcMain.handle('update:check', async () => {
  const url = process.env.FOX_UPDATE_URL || 'https://foxmusic.in/version.json';
  const ctl = new AbortController();
  const t = setTimeout(() => ctl.abort(), 8000);
  try {
    const r = await net.fetch(url + (url.includes('?') ? '&' : '?') + 't=' + Date.now(), { cache: 'no-store', signal: ctl.signal });
    if (!r.ok) return { ok: false };
    return { ok: true, info: await r.json() };
  } catch {
    return { ok: false };
  } finally { clearTimeout(t); }
});
ipcMain.on('shell:open', (_e, u) => {
  if (typeof u === 'string' && /^https:\/\//.test(u)) shell.openExternal(u).catch(() => {});
});
ipcMain.on('shell:show', (_e, p) => {
  try { shell.showItemInFolder(p); } catch {}
});
// ---- app lifecycle -------------------------------------------------------------
app.whenReady().then(() => {
  // open the connections to YouTube now, so the first search and the first song do not pay for the handshake
  try { for (const u of ['https://www.youtube.com', 'https://i.ytimg.com']) session.defaultSession.preconnect({ url: u, numSockets: 2 }); } catch { /* optional */ }
  remote.boot().catch(() => {}); // brings back the phone remote / MCP server if they were on last time
  protocol.handle('media', async (request) => {
    try {
      const u = new URL(request.url);
      const filePath = decodeURIComponent(u.pathname.slice(1));
      const size = (await fs.promises.stat(filePath)).size;
      const ext = path.extname(filePath).toLowerCase();
      const types = { '.mp3': 'audio/mpeg', '.wav': 'audio/wav', '.flac': 'audio/flac', '.ogg': 'audio/ogg', '.opus': 'audio/ogg', '.m4a': 'audio/mp4', '.aac': 'audio/aac', '.png': 'image/png', '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.gif': 'image/gif', '.webp': 'image/webp', '.vrm': 'model/gltf-binary', '.glb': 'model/gltf-binary', '.gltf': 'model/gltf+json' };
      const headers = {
        'Access-Control-Allow-Origin': '*',
        'Accept-Ranges': 'bytes',
        'Content-Type': types[ext] || 'application/octet-stream',
      };
      // Chromium needs byte ranges to seek inside <audio>, so serve them ourselves.
      const m = /^bytes=(\d*)-(\d*)$/.exec(request.headers.get('range') || '');
      let start = 0;
      let end = size - 1;
      let status = 200;
      if (m && (m[1] || m[2])) {
        if (m[1]) {
          start = parseInt(m[1], 10);
          if (m[2]) end = Math.min(end, parseInt(m[2], 10));
        } else {
          start = Math.max(0, size - parseInt(m[2], 10));
        }
        if (start > end) return new Response(null, { status: 416, headers: { ...headers, 'Content-Range': `bytes */${size}` } });
        status = 206;
        headers['Content-Range'] = `bytes ${start}-${end}/${size}`;
      }
      headers['Content-Length'] = String(end - start + 1);
      if (request.method === 'HEAD' || size === 0) return new Response(null, { status, headers });
      const stream = require('node:stream').Readable.toWeb(fs.createReadStream(filePath, { start, end }));
      return new Response(stream, { status, headers });
    } catch {
      return new Response('Not found', { status: 404 });
    }
  });

  // let the analyser read cross-origin audio (YouTube streams, podcast episodes) without silencing: only <audio> / <video>
  // requests (resourceType "media") get the header, every other request is passed through untouched
  session.defaultSession.webRequest.onHeadersReceived({ urls: ['https://*/*', 'http://*/*'] }, (details, cb) => {
    if (details.resourceType !== 'media') return cb({});
    const h = { ...details.responseHeaders };
    delete h['access-control-allow-origin'];
    delete h['Access-Control-Allow-Origin'];
    h['Access-Control-Allow-Origin'] = ['*'];
    cb({ responseHeaders: h });
  });

  // menu: macOS gets the standard app / edit / window menus (Cmd+Q, Cmd+C, Cmd+M ...); Windows / Linux have no menu bar
  if (process.platform === 'darwin') {
    Menu.setApplicationMenu(Menu.buildFromTemplate([{ role: 'appMenu' }, { role: 'editMenu' }, { role: 'viewMenu' }, { role: 'windowMenu' }]));
  } else {
    Menu.setApplicationMenu(null);
  }
  createMain();
  createTray();
  // pay yt-dlp's cold-start cost (antivirus scan of the exe) now, not on the first click
  if (hasYtdlp() || seedBundledYtdlp()) getYtStatus();
  ensureYtdlp().then(() => getYtStatus(true));
  app.on('activate', () => {
    if (BrowserWindow.getAllWindows().length === 0) createMain();
  });
});

app.on('window-all-closed', () => {
  if (process.platform !== 'darwin') app.quit();
});

