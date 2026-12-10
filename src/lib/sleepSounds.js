// Offline sleep sounds, generated with the Web Audio API (no files, no internet): rain, ocean, fan, white / pink noise.
let ctx = null;
let master = null;
let nodes = [];
let current = '';
let stopTimer = 0;

export const SOUNDS = [
  { id: 'rain', name: 'Rain', emoji: '🌧️' },
  { id: 'ocean', name: 'Ocean', emoji: '🌊' },
  { id: 'fan', name: 'Fan', emoji: '🌀' },
  { id: 'white', name: 'White', emoji: '⚪' },
  { id: 'pink', name: 'Pink', emoji: '🌸' },
];

function noise(c, type) {
  const len = c.sampleRate * 6;
  const buf = c.createBuffer(2, len, c.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = buf.getChannelData(ch);
    let b0 = 0, b1 = 0, b2 = 0, b3 = 0, b4 = 0, b5 = 0, b6 = 0, last = 0;
    for (let i = 0; i < len; i++) {
      const w = Math.random() * 2 - 1;
      if (type === 'white') d[i] = w * 0.5;
      else if (type === 'pink') {
        b0 = 0.99886 * b0 + w * 0.0555179; b1 = 0.99332 * b1 + w * 0.0750759; b2 = 0.969 * b2 + w * 0.153852;
        b3 = 0.8665 * b3 + w * 0.3104856; b4 = 0.55 * b4 + w * 0.5329522; b5 = -0.7616 * b5 - w * 0.016898;
        d[i] = (b0 + b1 + b2 + b3 + b4 + b5 + b6 + w * 0.5362) * 0.11; b6 = w * 0.115926;
      } else { // brown
        last = (last + 0.02 * w) / 1.02; d[i] = last * 3.2;
      }
    }
  }
  return buf;
}

function loop(c, type) {
  const s = c.createBufferSource();
  s.buffer = noise(c, type);
  s.loop = true;
  s.start();
  return s;
}

function build(c, id, out) {
  const filt = (type, f, q = 0.7) => { const n = c.createBiquadFilter(); n.type = type; n.frequency.value = f; n.Q.value = q; return n; };
  const list = [];
  if (id === 'rain') {
    const s = loop(c, 'pink'), hp = filt('highpass', 500), bp = filt('peaking', 2400, 0.6); bp.gain.value = 6;
    s.connect(hp); hp.connect(bp); bp.connect(out); list.push(s);
  } else if (id === 'ocean') {
    const s = loop(c, 'brown'), lp = filt('lowpass', 700), g = c.createGain(), lfo = c.createOscillator(), depth = c.createGain();
    g.gain.value = 0.55; lfo.frequency.value = 0.09; depth.gain.value = 0.45; lfo.connect(depth); depth.connect(g.gain); lfo.start();
    s.connect(lp); lp.connect(g); g.connect(out); list.push(s, lfo);
  } else if (id === 'fan') {
    const s = loop(c, 'brown'), lp = filt('lowpass', 320), p = loop(c, 'pink'), pg = c.createGain(), plp = filt('lowpass', 1500);
    pg.gain.value = 0.18; s.connect(lp); lp.connect(out); p.connect(plp); plp.connect(pg); pg.connect(out); list.push(s, p);
  } else {
    const s = loop(c, id === 'pink' ? 'pink' : 'white'); s.connect(out); list.push(s);
  }
  return list;
}

function stopNodes() {
  clearTimeout(stopTimer);
  nodes.forEach((n) => { try { n.stop(); } catch { /* already stopped */ } try { n.disconnect(); } catch { /* ignore */ } });
  nodes = [];
}

export const activeSound = () => current;

/** Starts a sound (fades in over 2 s). `vol` is 0..1. */
export function startSound(id, vol = 0.5) {
  stopNodes();
  const AC = window.AudioContext || window.webkitAudioContext;
  if (!AC) return false;
  if (!ctx) ctx = new AC();
  if (ctx.state === 'suspended') ctx.resume().catch(() => {});
  master = ctx.createGain();
  master.gain.value = 0;
  master.connect(ctx.destination);
  nodes = build(ctx, id, master);
  nodes.push(master);
  master.gain.setTargetAtTime(vol, ctx.currentTime, 0.8);
  current = id;
  return true;
}

export function setSoundVolume(v) {
  if (master && ctx) master.gain.setTargetAtTime(v, ctx.currentTime, 0.1);
}

/** Fades out over `fadeSec` and stops. */
export function stopSound(fadeSec = 3) {
  if (!master || !ctx) { current = ''; return; }
  master.gain.cancelScheduledValues(ctx.currentTime);
  master.gain.setTargetAtTime(0, ctx.currentTime, Math.max(0.05, fadeSec / 4));
  current = '';
  clearTimeout(stopTimer);
  stopTimer = setTimeout(stopNodes, fadeSec * 1000 + 300);
}
