// Shared audio engine + Web Audio graph (analyser, equalizer, volume normaliser).
//
// `audio` is a small facade over a pool of <audio> elements, so two songs can overlap (crossfade / gapless):
//  - "local" elements play app files / blob URLs / (desktop) YouTube streams and go through the Web Audio graph;
//  - on Android "remote" elements play YouTube stream URLs. googlevideo.com sends no CORS headers, so those
//    must not be routed through Web Audio (they would be silenced); there is no graph on Android at all.
// Only one element is "active" (its events reach the app); the other one is the spare used for the next song.
import { isAndroid } from './platform';

function makeEl(cors) {
  const a = new Audio();
  if (cors) a.crossOrigin = 'anonymous';
  a.preload = 'auto';
  a.setAttribute('playsinline', '');
  return a;
}

const pool = {
  local: [makeEl(true), makeEl(true)],
  remote: isAndroid ? [makeEl(false), makeEl(false)] : null,
};
const all = [...pool.local, ...(pool.remote || [])];
let active = pool.local[0];
let vol = 0.8;
let rate = 1;
let keepPitch = true;

const typeOf = (u) => {
  if (!pool.remote || !/^https?:/i.test(u)) return 'local';
  try {
    return new URL(u).origin !== location.origin ? 'remote' : 'local';
  } catch {
    return 'local';
  }
};
const spareFor = (type) => pool[type].find((e) => e !== active) || pool[type][0];

function applyRate(el) {
  el.playbackRate = rate;
  el.preservesPitch = keepPitch;
  el.webkitPreservesPitch = keepPitch;
  el.mozPreservesPitch = keepPitch;
}
all.forEach(applyRate);

const listeners = [];
const wrap = (fn) => (e) => {
  if (e.target === active) fn(e);
};

let fadeTimer = 0;
function finishFade(old) {
  clearInterval(fadeTimer);
  fadeTimer = 0;
  if (old && old !== active) {
    old.pause();
    old.volume = vol;
  }
  active.volume = vol;
}

export const audio = {
  get src() {
    return active.src;
  },
  set src(u) {
    finishFade(null);
    const type = typeOf(u);
    const next = pool[type].includes(active) ? active : pool[type][0];
    if (next !== active) {
      active.pause();
      active = next;
    }
    active.src = u;
    active.volume = vol;
    applyRate(active);
    connectEl(active);
  },
  /** Starts the next song on the spare element and fades between the two over `sec` seconds (crossfade / gapless). */
  crossTo(u, sec) {
    finishFade(null);
    const old = active;
    const nx = spareFor(typeOf(u));
    connectEl(nx);
    nx.src = u;
    applyRate(nx);
    nx.volume = 0;
    active = nx;
    nx.play().catch(() => {});
    const t0 = performance.now();
    const ms = Math.max(120, sec * 1000);
    fadeTimer = setInterval(() => {
      const k = Math.min(1, (performance.now() - t0) / ms);
      nx.volume = Math.max(0, Math.min(1, vol * Math.sin((k * Math.PI) / 2))); // equal-power curves keep the loudness steady
      if (old !== nx) old.volume = Math.max(0, Math.min(1, vol * Math.cos((k * Math.PI) / 2)));
      if (k >= 1) finishFade(old);
    }, 40);
  },
  get paused() {
    return active.paused;
  },
  get currentTime() {
    return active.currentTime;
  },
  set currentTime(t) {
    active.currentTime = t;
  },
  get duration() {
    return active.duration;
  },
  get volume() {
    return vol;
  },
  set volume(v) {
    vol = v;
    if (!fadeTimer) all.forEach((e) => { e.volume = v; });
    else active.volume = Math.min(active.volume, v);
  },
  get remote() {
    return !!pool.remote && pool.remote.includes(active);
  },
  play() {
    return active.play();
  },
  pause() {
    finishFade(null);
    active.pause();
  },
  addEventListener(type, fn) {
    const w = wrap(fn);
    listeners.push({ type, fn, w });
    all.forEach((e) => e.addEventListener(type, w));
  },
  removeEventListener(type, fn) {
    const i = listeners.findIndex((l) => l.type === type && l.fn === fn);
    if (i < 0) return;
    const { w } = listeners.splice(i, 1)[0];
    all.forEach((e) => e.removeEventListener(type, w));
  },
};

/** Playback speed (0.5 - 2). `keep` false = the pitch moves with the speed (nightcore / slowed). */
export function setRate(r, keep = true) {
  rate = Math.max(0.25, Math.min(3, r));
  keepPitch = keep;
  all.forEach(applyRate);
}

// ---- Web Audio graph (desktop): elements -> 10-band equalizer -> compressor (normaliser) -> analyser -> speakers ----
export const EQ_FREQS = [32, 64, 125, 250, 500, 1000, 2000, 4000, 8000, 16000];
let ctx = null;
let analyser = null;
let bins = null;
let eqIn = null;
let eqBands = [];
let comp = null;
let makeup = null;
const srcs = new Map();
let pendingEq = { on: false, gains: EQ_FREQS.map(() => 0) };
let pendingNorm = false;

// Android: an element handed to Web Audio is muted while the context is suspended, so songs only go through the graph once
// the context really runs (until then they play directly, exactly as before) - and only when the equalizer / normaliser is on.
let ready = !isAndroid;
function tryReady() {
  if (ready || !ctx) return;
  ctx.resume().then(() => {
    if (ctx.state === 'running') {
      ready = true;
      pool.local.forEach(connectEl);
    }
  }).catch(() => {});
}

function connectEl(el) {
  if (!ctx || !ready || srcs.has(el) || !pool.local.includes(el)) return;
  const s = ctx.createMediaElementSource(el);
  s.connect(eqIn);
  srcs.set(el, s);
}

export function ensureGraph() {
  if (isAndroid && !ctx && !pendingEq.on && !pendingNorm) return; // nothing to process: keep the plain element
  if (!ctx) {
    ctx = new (window.AudioContext || window.webkitAudioContext)();
    eqIn = ctx.createGain();
    let prev = eqIn;
    eqBands = EQ_FREQS.map((f, i) => {
      const b = ctx.createBiquadFilter();
      b.type = i === 0 ? 'lowshelf' : i === EQ_FREQS.length - 1 ? 'highshelf' : 'peaking';
      b.frequency.value = f;
      b.Q.value = 1.1;
      b.gain.value = 0;
      prev.connect(b);
      prev = b;
      return b;
    });
    comp = ctx.createDynamicsCompressor();
    makeup = ctx.createGain();
    analyser = ctx.createAnalyser();
    analyser.fftSize = 256;
    analyser.smoothingTimeConstant = 0.82;
    bins = new Uint8Array(analyser.frequencyBinCount);
    prev.connect(comp);
    comp.connect(makeup);
    makeup.connect(analyser);
    analyser.connect(ctx.destination);
    setEq(pendingEq);
    setNormalize(pendingNorm);
  }
  tryReady();
  pool.local.forEach(connectEl);
}

/** Equalizer: `on` + ten gains in dB (-12..12). Off = flat. */
export function setEq({ on, gains }) {
  pendingEq = { on, gains };
  if (!ctx) {
    if (isAndroid && on) ensureGraph(); // Android builds the graph only once it is needed
    return;
  }
  eqBands.forEach((b, i) => b.gain.setTargetAtTime(on ? Math.max(-12, Math.min(12, gains[i] || 0)) : 0, ctx.currentTime, 0.03));
}

/** Volume normaliser: a gentle compressor that evens out loud and quiet songs. */
export function setNormalize(on) {
  pendingNorm = on;
  if (!ctx) return;
  const t = ctx.currentTime;
  comp.threshold.setTargetAtTime(on ? -26 : 0, t, 0.05);
  comp.knee.setTargetAtTime(on ? 24 : 0, t, 0.05);
  comp.ratio.setTargetAtTime(on ? 5 : 1, t, 0.05);
  comp.attack.value = 0.004;
  comp.release.value = 0.22;
  makeup.gain.setTargetAtTime(on ? 1.5 : 1, t, 0.05);
}

export async function resumeCtx() {
  if (ctx && ctx.state === 'suspended') await ctx.resume();
}

/** Latest frequency bins (0-255), or null before playback starts (or on Android). */
export function getBins() {
  if (!analyser || !pool.local.includes(active)) return null;
  analyser.getByteFrequencyData(bins);
  return bins;
}

/** Bass-weighted loudness, 0..1. */
export function getLevel() {
  if (isAndroid) {
    // no analyser on Android: a gentle pulse
    if (active.paused) return 0;
    const t = performance.now() / 1000;
    return Math.max(0, Math.min(1, 0.42 + 0.22 * Math.sin(t * 7.3) + 0.14 * Math.sin(t * 3.1 + 1)));
  }
  const b = getBins();
  if (!b) return 0;
  let sum = 0;
  for (let i = 0; i < 8; i++) sum += b[i];
  return Math.min(1, (sum / 8 / 255) * 1.25);
}
