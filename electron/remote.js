// Remote control for the desktop app:
//  - "Jam": a web remote for phones on the same Wi-Fi + a small HTTP API (LAN address, ports 4120-4129, needs the secret key)
//  - an MCP server so AI assistants can control the player (this computer only, 127.0.0.1, ports 8800-8809)
// The player window pushes its state here ('remote:state'); commands go back to it through sendCommand().
const http = require('node:http');
const os = require('node:os');
const fs = require('node:fs');
const path = require('node:path');
const crypto = require('node:crypto');

const MAX_BODY = 64 * 1024;

function lanAddress() {
  for (const list of Object.values(os.networkInterfaces())) {
    for (const i of list || []) {
      if (i.family === 'IPv4' && !i.internal && /^(10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.)/.test(i.address)) return i.address;
    }
  }
  return '';
}

const isPrivate = (ip) => {
  const a = String(ip || '').replace(/^::ffff:/, '');
  return a === '::1' || /^127\./.test(a) || /^10\./.test(a) || /^192\.168\./.test(a) || /^172\.(1[6-9]|2\d|3[01])\./.test(a) || /^169\.254\./.test(a) || /^fe80:/i.test(a) || /^f[cd]/i.test(a);
};
const isLoopback = (ip) => /^(::1|127\.|::ffff:127\.)/.test(String(ip || ''));

function send(res, code, body, type = 'application/json; charset=utf-8', extra = {}) {
  const data = typeof body === 'string' || Buffer.isBuffer(body) ? body : JSON.stringify(body);
  res.writeHead(code, { 'Content-Type': type, 'Cache-Control': 'no-store', 'X-Content-Type-Options': 'nosniff', ...extra });
  res.end(data);
}

function readJson(req) {
  return new Promise((resolve, reject) => {
    let size = 0;
    const chunks = [];
    req.on('data', (c) => {
      size += c.length;
      if (size > MAX_BODY) { reject(new Error('too big')); req.destroy(); return; }
      chunks.push(c);
    });
    req.on('end', () => {
      if (!size) return resolve({});
      try { resolve(JSON.parse(Buffer.concat(chunks).toString('utf8'))); } catch { reject(new Error('bad json')); }
    });
    req.on('error', reject);
  });
}

function listenOn(server, host, ports) {
  return new Promise((resolve, reject) => {
    let i = 0;
    const next = () => {
      if (i >= ports.length) return reject(new Error('no free port'));
      const port = ports[i++];
      const onErr = () => next();
      server.once('error', onErr);
      server.listen(port, host, () => { server.removeListener('error', onErr); resolve(port); });
    };
    next();
  });
}

const range = (a, b) => Array.from({ length: b - a + 1 }, (_, k) => a + k);
const slimTrack = (t) => ({ videoId: t.videoId, title: t.title, artist: t.artist, duration: t.duration || 0, cover: t.cover || null });

/** deps: { sendCommand(cmd), ytSearch(q), loadCfg(), saveCfg(cfg) } */
function createRemote(deps) {
  let state = null; // last state pushed by the player window
  let jam = null; // { server, port, host }
  let mcp = null; // { server, port }
  const sse = new Set();
  const found = new Map(); // videoId -> full track from the latest searches (the remote may only play what was searched)
  const cfg = deps.loadCfg();
  if (!cfg.key) { cfg.key = crypto.randomBytes(18).toString('base64url'); deps.saveCfg(cfg); }

  const keyOk = (k) => {
    const a = Buffer.from(String(k || ''));
    const b = Buffer.from(cfg.key);
    return a.length === b.length && crypto.timingSafeEqual(a, b);
  };

  // ---- the actions, shared by the HTTP API and MCP --------------------------------------------------
  const int = (v, min, max) => { const n = Math.floor(Number(v)); if (!Number.isFinite(n) || n < min || n > max) throw new Error('number out of range'); return n; };
  const cmd = (c) => { deps.sendCommand(c); return { ok: true }; };
  const fromSearch = (id) => {
    const t = found.get(String(id));
    if (!t) throw new Error('Unknown videoId. Search first, then use a videoId from the results.');
    return t;
  };
  const ACTIONS = {
    toggle: () => cmd({ cmd: 'toggle' }),
    play: () => cmd({ cmd: 'media', value: 'play' }),
    pause: () => cmd({ cmd: 'media', value: 'pause' }),
    next: () => cmd({ cmd: 'next' }),
    prev: () => cmd({ cmd: 'prev' }),
    seek: (b) => cmd({ cmd: 'seek', value: Math.max(0, Number(b.seconds) || 0) }),
    volume: (b) => cmd({ cmd: 'volume', value: int(b.percent, 0, 100) / 100 }),
    shuffle: (b) => cmd({ cmd: 'shuffle', value: !!b.on }),
    repeat: (b) => { if (!['off', 'all', 'one'].includes(b.mode)) throw new Error('mode must be off, all or one'); return cmd({ cmd: 'repeat', value: b.mode }); },
    jump: (b) => cmd({ cmd: 'jump', value: int(b.index, 0, 5000) }),
    remove: (b) => cmd({ cmd: 'removeAt', value: int(b.index, 0, 5000) }),
    clear: () => cmd({ cmd: 'clearQueue' }),
    play_track: (b) => cmd({ cmd: 'playTracks', tracks: [fromSearch(b.videoId)] }),
    enqueue: (b) => cmd({ cmd: 'enqueue', tracks: [fromSearch(b.videoId)] }),
    play_next: (b) => cmd({ cmd: 'playNext', tracks: [fromSearch(b.videoId)] }),
    move: (b) => cmd({ cmd: 'moveQueue', from: int(b.from, 0, 5000), to: int(b.to, 0, 5000) }),
    queue_next: (b) => cmd({ cmd: 'queueToNext', value: int(b.index, 0, 5000) }),
    like: () => cmd({ cmd: 'like' }),
    sleep: (b) => {
      if (b.mode === 'time') return cmd({ cmd: 'sleep', value: { mode: 'time', minutes: int(b.minutes, 1, 720) } });
      if (['song', 'queue', 'off'].includes(b.mode)) return cmd({ cmd: 'sleep', value: { mode: b.mode } });
      throw new Error('mode must be time, song, queue or off');
    },
  };

  // the phone remote can be added to the home screen: manifest + icons (served with the same key as the page)
  const ICONS = { '/icon-192.png': 'remote-icon-192.png', '/icon-512.png': 'remote-icon-512.png' };
  const manifest = (key) => ({
    name: 'Fox Music Remote', short_name: 'Fox Remote', start_url: `/?k=${key}`, scope: '/', display: 'standalone',
    background_color: '#0f0f12', theme_color: '#0f0f12',
    icons: [{ src: `/icon-192.png?k=${key}`, sizes: '192x192', type: 'image/png' }, { src: `/icon-512.png?k=${key}`, sizes: '512x512', type: 'image/png', purpose: 'any' }],
  });

  async function search(q) {
    const text = String(q || '').trim().slice(0, 200);
    if (!text) throw new Error('Type something to search for.');
    const r = await deps.ytSearch(text);
    if (!r.ok) throw new Error(r.error || 'Search failed');
    const tracks = r.tracks.slice(0, 12);
    tracks.forEach((t) => { found.set(String(t.videoId), t); });
    while (found.size > 300) found.delete(found.keys().next().value);
    return tracks.map(slimTrack);
  }

  function setState(s) {
    state = s && typeof s === 'object' ? s : null;
    if (!sse.size) return;
    const line = `event: state\ndata: ${JSON.stringify(state)}\n\n`;
    sse.forEach((res) => { try { res.write(line); } catch { sse.delete(res); } });
  }

  // ---- Jam: web remote + HTTP API ------------------------------------------------------------------------
  async function jamHandler(req, res) {
    if (!isPrivate(req.socket.remoteAddress)) return send(res, 403, { error: 'This remote only works on your home network.' });
    const u = new URL(req.url, 'http://x');
    const post = req.method === 'POST';
    const key = req.headers['x-key'] || (!post ? u.searchParams.get('k') : '');
    if (!keyOk(key)) return send(res, 401, { error: 'Missing or wrong key. Open the link from the Fox Music settings again.' });
    try {
      if (req.method === 'GET' && u.pathname === '/') {
        return send(res, 200, fs.readFileSync(path.join(__dirname, 'jam.html'), 'utf8'), 'text/html; charset=utf-8', {
          'Content-Security-Policy': "default-src 'none'; img-src 'self' https: data:; manifest-src 'self'; style-src 'unsafe-inline'; script-src 'unsafe-inline'; connect-src 'self'; base-uri 'none'; form-action 'none'",
        });
      }
      if (req.method === 'GET' && u.pathname === '/manifest.webmanifest') return send(res, 200, manifest(cfg.key), 'application/manifest+json; charset=utf-8');
      if (req.method === 'GET' && Object.prototype.hasOwnProperty.call(ICONS, u.pathname)) {
        return send(res, 200, fs.readFileSync(path.join(__dirname, ICONS[u.pathname])), 'image/png', { 'Cache-Control': 'private, max-age=86400' });
      }
      if (req.method === 'GET' && u.pathname === '/api/state') return send(res, 200, state || { track: null, playing: false });
      if (req.method === 'GET' && u.pathname === '/api/events') {
        res.writeHead(200, { 'Content-Type': 'text/event-stream', 'Cache-Control': 'no-store', Connection: 'keep-alive' });
        res.write(`event: state\ndata: ${JSON.stringify(state || { track: null, playing: false })}\n\n`);
        sse.add(res);
        req.on('close', () => sse.delete(res));
        return undefined;
      }
      if (req.method === 'GET' && u.pathname === '/api/search') return send(res, 200, { tracks: await search(u.searchParams.get('q')) });
      if (post && u.pathname.startsWith('/api/')) {
        const name = u.pathname.slice(5);
        const act = Object.prototype.hasOwnProperty.call(ACTIONS, name) ? ACTIONS[name] : null;
        if (!act) return send(res, 404, { error: 'Unknown action' });
        return send(res, 200, act(await readJson(req)));
      }
      return send(res, 404, { error: 'Not found' });
    } catch (e) {
      return send(res, 400, { error: e.message || 'Bad request' });
    }
  }

  // ---- MCP (JSON-RPC over HTTP POST, this computer only) -------------------------------------------------
  const obj = (props, required = []) => ({ type: 'object', properties: props, required });
  const TOOLS = [
    { name: 'now_playing', description: 'The song that is playing now, with play state, time, volume, shuffle and repeat.', inputSchema: obj({}) },
    { name: 'get_queue', description: 'The songs in the queue and which one is current.', inputSchema: obj({}) },
    { name: 'play_pause', description: 'Play, pause or toggle playback.', inputSchema: obj({ action: { type: 'string', enum: ['play', 'pause', 'toggle'] } }, ['action']) },
    { name: 'next', description: 'Skip to the next song.', inputSchema: obj({}) },
    { name: 'previous', description: 'Go to the previous song.', inputSchema: obj({}) },
    { name: 'seek', description: 'Jump to a position in the current song.', inputSchema: obj({ seconds: { type: 'number' } }, ['seconds']) },
    { name: 'set_volume', description: 'Set the volume (0-100).', inputSchema: obj({ percent: { type: 'integer', minimum: 0, maximum: 100 } }, ['percent']) },
    { name: 'set_shuffle', description: 'Turn shuffle on or off.', inputSchema: obj({ on: { type: 'boolean' } }, ['on']) },
    { name: 'set_repeat', description: 'Repeat mode.', inputSchema: obj({ mode: { type: 'string', enum: ['off', 'all', 'one'] } }, ['mode']) },
    { name: 'jump_to', description: 'Play the song at this queue position (starting at 0).', inputSchema: obj({ index: { type: 'integer', minimum: 0 } }, ['index']) },
    { name: 'clear_queue', description: 'Remove every song from the queue except the one playing.', inputSchema: obj({}) },
    { name: 'search', description: 'Search YouTube for songs. Use a returned videoId with play_track or add_to_queue.', inputSchema: obj({ query: { type: 'string' } }, ['query']) },
    { name: 'play_track', description: 'Play a song found by search, right now.', inputSchema: obj({ videoId: { type: 'string' } }, ['videoId']) },
    { name: 'add_to_queue', description: 'Add a song found by search to the end of the queue.', inputSchema: obj({ videoId: { type: 'string' } }, ['videoId']) },
  ];
  const summary = () => (state ? {
    track: state.track, playing: state.playing, loading: state.loading, timeSec: Math.round(state.time || 0), durationSec: Math.round(state.duration || 0),
    volumePercent: Math.round((state.volume || 0) * 100), shuffle: state.shuffle, repeat: state.repeat,
  } : { track: null, playing: false });

  async function callTool(name, a = {}) {
    switch (name) {
      case 'now_playing': return summary();
      case 'get_queue': return { index: state ? state.index : -1, queue: state ? state.queue || [] : [] };
      case 'play_pause': if (!['play', 'pause', 'toggle'].includes(a.action)) throw new Error('action must be play, pause or toggle'); return ACTIONS[a.action]();
      case 'next': return ACTIONS.next();
      case 'previous': return ACTIONS.prev();
      case 'seek': return ACTIONS.seek(a);
      case 'set_volume': return ACTIONS.volume(a);
      case 'set_shuffle': return ACTIONS.shuffle(a);
      case 'set_repeat': return ACTIONS.repeat(a);
      case 'jump_to': return ACTIONS.jump(a);
      case 'clear_queue': return ACTIONS.clear();
      case 'search': return { results: await search(a.query) };
      case 'play_track': return ACTIONS.play_track(a);
      case 'add_to_queue': return ACTIONS.enqueue(a);
      default: throw new Error('Unknown tool: ' + name);
    }
  }

  async function rpc(m) {
    const id = m && m.id;
    const ok = (result) => ({ jsonrpc: '2.0', id, result });
    const bad = (code, message) => ({ jsonrpc: '2.0', id, error: { code, message } });
    if (!m || m.jsonrpc !== '2.0' || typeof m.method !== 'string') return bad(-32600, 'Invalid request');
    if (id === undefined) return null; // a notification: nothing to answer
    switch (m.method) {
      case 'initialize':
        return ok({ protocolVersion: (m.params && m.params.protocolVersion) || '2025-03-26', capabilities: { tools: {} }, serverInfo: { name: 'vanilla-music', version: '1.0.0' }, instructions: 'Controls the Fox Music player on this computer.' });
      case 'ping': return ok({});
      case 'tools/list': return ok({ tools: TOOLS });
      case 'tools/call': {
        const p = m.params || {};
        try {
          return ok({ content: [{ type: 'text', text: JSON.stringify(await callTool(p.name, p.arguments || {})) }] });
        } catch (e) {
          return ok({ content: [{ type: 'text', text: e.message || 'Failed' }], isError: true });
        }
      }
      default: return bad(-32601, 'Method not found');
    }
  }

  async function mcpHandler(req, res) {
    // a web page in a browser must never be able to drive the player: refuse anything that carries an Origin, or another Host name
    if (req.headers.origin || !isLoopback(req.socket.remoteAddress) || !/^(127\.0\.0\.1|localhost|\[::1\])(:\d+)?$/i.test(String(req.headers.host || ''))) return send(res, 403, { error: 'forbidden' });
    if (new URL(req.url, 'http://x').pathname !== '/mcp') return send(res, 404, { error: 'Not found' });
    if (req.method !== 'POST') return send(res, 405, { error: 'Use POST' }, 'application/json', { Allow: 'POST' });
    try {
      const body = await readJson(req);
      if (Array.isArray(body)) {
        const out = (await Promise.all(body.map(rpc))).filter(Boolean);
        return out.length ? send(res, 200, out) : send(res, 202, '');
      }
      const out = await rpc(body);
      return out ? send(res, 200, out) : send(res, 202, '');
    } catch {
      return send(res, 400, { jsonrpc: '2.0', id: null, error: { code: -32700, message: 'Parse error' } });
    }
  }

  // ---- start / stop ------------------------------------------------------------------------------------------
  const closeServer = (s) => new Promise((r) => { try { s.close(() => r()); s.closeAllConnections && s.closeAllConnections(); } catch { r(); } });

  async function setJam(on) {
    if (on && !jam) {
      const host = lanAddress() || '127.0.0.1';
      const server = http.createServer(jamHandler);
      const port = await listenOn(server, host, range(4120, 4129));
      jam = { server, port, host };
    } else if (!on && jam) {
      sse.forEach((r) => { try { r.end(); } catch { /* gone */ } });
      sse.clear();
      await closeServer(jam.server);
      jam = null;
    }
  }
  async function setMcp(on) {
    if (on && !mcp) {
      const server = http.createServer(mcpHandler);
      mcp = { server, port: await listenOn(server, '127.0.0.1', range(8800, 8809)) };
    } else if (!on && mcp) {
      await closeServer(mcp.server);
      mcp = null;
    }
  }

  const status = () => ({
    jam: { on: !!jam, port: jam ? jam.port : 0, onLan: !!jam && jam.host !== '127.0.0.1', url: jam ? `http://${jam.host}:${jam.port}/?k=${cfg.key}` : '' },
    mcp: { on: !!mcp, port: mcp ? mcp.port : 0, url: mcp ? `http://127.0.0.1:${mcp.port}/mcp` : '' },
  });

  async function apply(patch = {}) {
    if (patch.regenKey) cfg.key = crypto.randomBytes(18).toString('base64url');
    let error = '';
    for (const [k, fn] of [['jam', setJam], ['mcp', setMcp]]) {
      if (typeof patch[k] === 'boolean') {
        cfg[k] = patch[k];
        try { await fn(patch[k]); } catch (e) { cfg[k] = false; error = `Could not start ${k === 'jam' ? 'the phone remote' : 'the MCP server'}: ${e.message}`; }
      }
    }
    deps.saveCfg(cfg);
    return { ...status(), error };
  }

  /** Called once at app start: brings back what was switched on last time. */
  async function boot() { await apply({ jam: !!cfg.jam, mcp: !!cfg.mcp }); }
  async function stop() { await Promise.all([setJam(false), setMcp(false)]); }

  return { setState, apply, status, boot, stop };
}

module.exports = { createRemote };
