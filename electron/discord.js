// Discord "Listening to ..." status. Talks to the Discord app on this computer over its local IPC pipe (no network, no extra packages).
// Discord can only show an activity for a registered application, so Fox Music's own Application ID is built in below:
// nobody who uses the app has to make one. Discord shows the application's name ("Fox Music") on the profile.
const net = require('node:net');
const path = require('node:path');

const APP_ID = '1569737220762640415';
const ID_OK = /^\d{15,25}$/;
const RETRY_MS = 12000; // while switched on, look for Discord this often

const appId = () => {
  const v = String(process.env.FOX_DISCORD_APP_ID || APP_ID).trim();
  return ID_OK.test(v) ? v : '';
};

let sock = null;
let ready = false;
let connecting = false;
let buf = Buffer.alloc(0);
let enabled = false;
let wanted = null; // the activity to show (null = none)
let timer = null;
let status = 'off'; // off | noid | badid | searching | connected
let user = '';
const listeners = new Set();

const snapshot = () => ({ status, user });
function setStatus(next, who = '') {
  if (next === status && who === user) return;
  status = next;
  user = who;
  for (const f of listeners) { try { f(snapshot()); } catch { /* a listener must never break the connection */ } }
}

const pipe = (i) => {
  if (process.env.FOX_DISCORD_PIPE_BASE) return process.env.FOX_DISCORD_PIPE_BASE + i;
  if (process.platform === 'win32') return `\\\\?\\pipe\\discord-ipc-${i}`;
  const base = process.env.XDG_RUNTIME_DIR || process.env.TMPDIR || process.env.TMP || process.env.TEMP || '/tmp';
  return path.join(base, `discord-ipc-${i}`);
};

const pack = (op, data) => {
  const j = Buffer.from(JSON.stringify(data));
  const h = Buffer.alloc(8);
  h.writeInt32LE(op, 0);
  h.writeInt32LE(j.length, 4);
  return Buffer.concat([h, j]);
};

function send() {
  if (!sock || !ready) return;
  sock.write(pack(1, { cmd: 'SET_ACTIVITY', args: { pid: process.pid, activity: wanted || undefined }, nonce: String(Date.now()) + Math.random() }));
}

function drop() {
  ready = false;
  connecting = false;
  if (sock) { try { sock.destroy(); } catch { /* already closed */ } }
  sock = null;
  buf = Buffer.alloc(0);
  if (enabled && status !== 'badid' && status !== 'noid') setStatus('searching');
}

function connect(i = 0) {
  if (!enabled || sock) return;
  const id = appId();
  if (!id) { setStatus('noid'); return; }
  if (i === 0) {
    if (connecting) return;
    connecting = true;
  }
  if (i > 9) { connecting = false; if (status !== 'badid') setStatus('searching'); return; } // Discord is not running: the timer tries again
  const s = net.createConnection(pipe(i));
  s.once('connect', () => {
    sock = s;
    s.write(pack(0, { v: 1, client_id: id }));
  });
  s.on('data', (d) => {
    buf = Buffer.concat([buf, d]);
    while (buf.length >= 8) {
      const op = buf.readInt32LE(0);
      const len = buf.readInt32LE(4);
      if (buf.length < 8 + len) break;
      let msg = null;
      try { msg = JSON.parse(buf.slice(8, 8 + len).toString()); } catch { /* ignore */ }
      buf = buf.slice(8 + len);
      if (op === 2) { // CLOSE
        if (msg && msg.code === 4000) setStatus('badid'); // Discord does not know this Application ID: do not keep asking
        return drop();
      }
      if (op === 3) s.write(pack(4, msg || {})); // PING -> PONG
      if (msg && msg.evt === 'READY') {
        ready = true;
        connecting = false;
        const u = msg.data && msg.data.user;
        setStatus('connected', u && typeof u.username === 'string' ? u.username.slice(0, 40) : '');
        send();
      }
    }
  });
  s.once('error', () => {
    if (sock === s) return drop();
    connect(i + 1); // that pipe is not there: try the next one
  });
  s.once('close', () => { if (sock === s) drop(); });
}

function tick() {
  if (enabled && !sock && !connecting && status !== 'badid') connect();
}

function close() {
  enabled = false;
  wanted = null;
  if (timer) { clearInterval(timer); timer = null; }
  if (ready) { send(); const s = sock; setTimeout(() => { if (sock === s) drop(); }, 150); } else drop();
  setStatus('off');
}

/** Turn the status on/off and set what to show. cfg = { enabled, activity: { details, state, startTimestamp, endTimestamp } | null }. */
function set(cfg) {
  if (!cfg || !cfg.enabled) return close();
  if (!enabled) {
    enabled = true;
    if (status === 'badid') status = 'off'; // a new try after the switch was turned off and on again
    if (!timer) { timer = setInterval(tick, RETRY_MS); timer.unref(); }
  }
  const a = cfg.activity;
  const cut = (s, n) => (typeof s === 'string' ? s.slice(0, n) : undefined);
  wanted = a ? {
    type: 2, // "Listening to"
    details: cut(a.details, 120) || undefined,
    state: cut(a.state, 120) || undefined,
    timestamps: Number.isFinite(a.startTimestamp) && Number.isFinite(a.endTimestamp) ? { start: Math.floor(a.startTimestamp), end: Math.floor(a.endTimestamp) } : undefined,
  } : null;
  if (!appId()) return setStatus('noid');
  if (status === 'badid') return;
  if (ready) return send();
  if (status === 'off') setStatus('searching');
  connect();
}

const getStatus = snapshot;
const onStatus = (f) => { listeners.add(f); return () => listeners.delete(f); };

module.exports = { set, close, getStatus, onStatus };
