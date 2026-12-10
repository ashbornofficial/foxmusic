import { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { api } from './lib/api';
import { resolveHd } from './lib/cover';
import { podPos } from './lib/podcasts';
import { isAndroid } from './lib/platform';
import { audio, ensureGraph, resumeCtx } from './lib/engine';
import { getSound } from './lib/sound';
import { getPick, setPick } from './lib/streamPick';
import { cleanTitle } from './lib/lyrics';
import * as stats from './lib/stats';
import * as scrobble from './lib/scrobble';
import { getAlarm, nextRing, useAlarm } from './lib/alarm';
import { startSound as startSleepSound, stopSound as stopSleepSound, setSoundVolume } from './lib/sleepSounds';

if (import.meta.env && import.meta.env.DEV && typeof window !== 'undefined') window.__audio = audio; // dev-only handle for debugging
const Ctx = createContext(null);
export const usePlayer = () => useContext(Ctx);

const uid = () => Math.random().toString(36).slice(2, 10);

export function PlayerProvider({ children }) {
  const [library, setLibrary] = useState([]);
  const [playlists, setPlaylists] = useState([{ id: 'default', name: 'My Playlist', trackIds: [] }]);
  const [activePlaylistId, setActivePlaylistId] = useState('default');
  const [queue, setQueue] = useState([]);
  const [index, setIndex] = useState(-1);
  const [playing, setPlaying] = useState(false);
  const [time, setTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [volume, setVolumeState] = useState(0.8);
  const [shuffle, setShuffle] = useState(false);
  const [repeat, setRepeat] = useState('off'); // off | all | one
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState(null);
  const [ready, setReady] = useState(false);
  const [compactOpen, setCompactOpen] = useState(false); // mini-player window (desktop)
  const [lyricsOpen, setLyricsOpen] = useState(false); // full-screen lyrics
  const [sleep, setSleep] = useState(null); // sleep timer (see startSleep)
  const [sleepLeft, setSleepLeft] = useState(0); // ms left in 'time' mode
  const [sleepOpen, setSleepOpen] = useState(false); // sleep timer sheet
  const [soundOpen, setSoundOpen] = useState(false); // sound sheet (equalizer, speed, crossfade)
  const [alarmOpen, setAlarmOpen] = useState(false); // wake-up alarm sheet
  const [streamOpen, setStreamOpen] = useState(false); // "wrong version?" sheet
  const [vizOpen, setVizOpen] = useState(false); // full-screen visualizer
  const [ringing, setRinging] = useState(null); // the wake-up alarm is ringing: { since, fadeMs }
  const alarmCfg = useAlarm();
  const snoozeAt = useRef(0);
  const nextAtRef = useRef(0);
  const baseVol = useRef(null); // volume to restore after a sleep-timer fade
  const [sleepSound, setSleepSound] = useState(''); // id of the sleep sound that is playing ('' = none)
  const [soundVol, setSoundVol] = useState(() => { try { const v = parseFloat(localStorage.getItem('vm-sleep-sound-vol')); return v >= 0 && v <= 1 ? v : 0.5; } catch { return 0.5; } });
  const soundVolRef = useRef(soundVol);
  const [liked, setLiked] = useState([]); // track ids
  const [recent, setRecent] = useState([]); // most recent first, full track objects
  const [downloading, setDownloading] = useState([]); // ids of songs being saved right now
  const [downloadingList, setDownloadingList] = useState([]); // the same songs with title / artist / cover, for the Downloads page
  const dlInfo = useRef(new Map());

  // Mirror of state for audio event handlers (avoids stale closures).
  const S = useRef({});
  S.current = { queue, index, shuffle, repeat, library, compactOpen, playlists, liked, recent, volume, sleep: S.current.sleep };

  const [toast, setToast] = useState(null);
  const toastTimer = useRef(0);
  const notify = useCallback((msg) => {
    clearTimeout(toastTimer.current);
    setToast({ id: Date.now(), msg });
    toastTimer.current = setTimeout(() => setToast(null), 2200);
  }, []);
  const loadToken = useRef(0);
  const dlBusy = useRef(new Set());
  const retried = useRef(null);
  const failSkips = useRef(0);
  const removedPaths = useRef([]); // downloaded files the user removed from the library (do not re-add them on the next scan)
  const history = useRef([]);
  const planned = useRef(null); // the song picked for the crossfade: next() must use the same one
  const nextBlock = useRef({ from: -2, n: 0 }); // "Play next" songs queued right after song `from`: several presses keep their order
  const crossing = useRef(false); // a crossfade / gapless switch is in progress
  const resumeAt = useRef(0); // seek here when the restored song is played (resume where I left)
  const autoDjBusy = useRef(false);
  const listen = useRef({ id: null, last: 0, sec: 0, counted: false }); // listening time of the current song (stats)

  const current = index >= 0 ? queue[index] || null : null;
  // the 1280x720 picture of the current song (lock screen, media overlay, mini player), once it is confirmed to load
  const [hdCover, setHdCover] = useState('');
  useEffect(() => {
    let alive = true;
    setHdCover('');
    if (current) resolveHd(current).then((u) => { if (alive && u) setHdCover(u); });
    return () => { alive = false; };
  }, [current && current.id]);

  // true while the song that is playing is the last one a song-based sleep timer allows
  const isLastSong = (sl) =>
    sl.mode === 'song' || (sl.mode === 'songs' && sl.songsLeft <= 1) || (sl.mode === 'queue' && S.current.index >= S.current.queue.length - 1 && S.current.repeat !== 'all');

  // ---- persistence ----------------------------------------------------------
  const slim = (t) => ({ id: t.id, kind: t.kind, videoId: t.videoId, title: t.title, artist: t.artist, album: t.album, duration: t.duration, cover: t.cover && t.cover.length < 400 ? t.cover : null, path: t.path, src: t.kind === 'local' ? t.src : undefined, coverPath: t.coverPath, added: t.added, dl: t.dl || undefined, ytId: t.ytId || undefined, pod: t.pod || undefined, podKey: t.podKey, feedUrl: t.feedUrl });
  const saveNow = useCallback(() => {
    if (window.__vmRestoring) return; // a backup is being restored: do not write the old state over it on the way out
    const s = S.current;
    api.library.save({
      library: s.library, playlists: s.playlists, volume: s.volume, shuffle: s.shuffle, repeat: s.repeat, liked: s.liked, recent: s.recent,
      removedPaths: removedPaths.current,
      session: s.queue.length && s.index >= 0 ? { queue: s.queue.slice(0, 150).map(slim), index: Math.min(s.index, 149), time: audio.currentTime || 0 } : null,
    });
  }, []);
  useEffect(() => {
    (async () => {
      const saved = await api.library.load();
      if (saved) {
        if (Array.isArray(saved.library)) setLibrary(saved.library);
        if (Array.isArray(saved.playlists) && saved.playlists.length) setPlaylists(saved.playlists);
        if (typeof saved.volume === 'number') {
          setVolumeState(saved.volume);
          audio.volume = saved.volume;
        }
        if (typeof saved.shuffle === 'boolean') setShuffle(saved.shuffle);
        if (saved.repeat) setRepeat(saved.repeat);
        if (Array.isArray(saved.liked)) setLiked(saved.liked);
        if (Array.isArray(saved.recent)) setRecent(saved.recent);
        if (Array.isArray(saved.removedPaths)) removedPaths.current = saved.removedPaths;
        // resume where I left: the queue and the position come back (paused)
        const ss = saved.session;
        if (ss && Array.isArray(ss.queue) && ss.queue.length && ss.index >= 0 && ss.index < ss.queue.length) {
          setQueue(ss.queue);
          setIndex(ss.index);
          S.current.queue = ss.queue;
          S.current.index = ss.index;
          setTime(ss.time || 0);
          setDuration(ss.queue[ss.index].duration || 0);
          resumeAt.current = ss.time || 0;
        }
      } else {
        audio.volume = 0.8;
      }
      setReady(true);
    })();
  }, []);

  useEffect(() => {
    if (!ready) return;
    const t = setTimeout(saveNow, 500);
    return () => clearTimeout(t);
  }, [ready, library, playlists, volume, shuffle, repeat, liked, recent, index, queue]);

  // the playing position is saved every few seconds (not on every tick), so 'resume where I left' is accurate
  useEffect(() => {
    if (!ready) return undefined;
    const id = setInterval(() => !audio.paused && saveNow(), 6000);
    const hide = () => document.visibilityState === 'hidden' && saveNow();
    document.addEventListener('visibilitychange', hide);
    window.addEventListener('pagehide', saveNow);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', hide);
      window.removeEventListener('pagehide', saveNow);
    };
  }, [ready]);

  // ---- loading / playback ----------------------------------------------------
  const loadAndPlay = useCallback(async (track, cross = 0) => {
    const token = ++loadToken.current;
    listen.current = { id: track.id, last: 0, sec: 0, counted: false };
    retried.current = null;
    setError(null);
    setLoading(track.kind === 'yt'); // also clears a spinner left by a superseded YouTube load
    setRecent((r) => [track, ...r.filter((t) => t.id !== track.id)].slice(0, 40));
    scrobble.nowPlaying(track);
    let src = track.src;
    if (track.kind === 'yt') {
      // Android, app in the background / screen off: do NOT pause while the next stream is being resolved - a pause lets the
      // phone drop the wake lock and freeze the web view, and the music would never come back. (The old track has ended anyway.)
      const hidden = typeof document !== 'undefined' && document.visibilityState === 'hidden';
      if (!(isAndroid && hidden) && !cross) audio.pause(); // crossfading: the old song keeps playing while the next one loads
      const vid = (getPick(track.id) || track).videoId; // the version the user chose, if any
      let r = await api.yt.stream(vid);
      if (token !== loadToken.current) return;
      if (!r.ok) r = await api.yt.stream(vid, true); // one more try with a fresh lookup
      if (token !== loadToken.current) return;
      setLoading(false);
      if (!r.ok) {
        crossing.current = false;
        setError(r.error || 'Could not load stream');
        // while listening in the background, skip a song that cannot be loaded instead of stopping the whole queue
        if (hidden && failSkips.current < 3 && S.current.queue.length > 1) {
          failSkips.current += 1;
          setTimeout(() => next(true), 400);
        }
        return;
      }
      failSkips.current = 0;
      src = r.url;
    }
    setTime(0);
    setDuration((track.kind === 'yt' && getPick(track.id)?.duration) || track.duration || 0);
    try {
      ensureGraph();
      resumeCtx().catch(() => {}); // never block playback on the audio context
      if (cross > 0 && !audio.paused) {
        audio.crossTo(src, cross); // two songs overlap for a moment
      } else {
        audio.src = src;
        if (resumeAt.current > 1) {
          // 'resume where I left': jump to the saved position of the restored song
          const at = resumeAt.current;
          resumeAt.current = 0;
          audio.currentTime = at;
          setTime(at);
        } else if (track.pod) {
          // a podcast episode starts where it was stopped last time
          const at = podPos(track.podKey);
          if (at > 5) { audio.currentTime = at; setTime(at); }
        }
        await audio.play();
      }
    } catch (e) {
      if (token === loadToken.current) setError('Playback failed: ' + (e.message || e));
    } finally {
      crossing.current = false;
    }
  }, []);

  /** Play the current YouTube song from another video (`cand`), or from its original one with null. Remembered for next time. */
  const chooseStream = useCallback((cand) => {
    const cur = S.current.queue[S.current.index];
    if (!cur || cur.kind !== 'yt') return;
    setPick(cur.id, cand ? { videoId: cand.videoId, duration: cand.duration || 0 } : null);
    loadAndPlay(cur);
  }, [loadAndPlay]);

  const playAt = useCallback(
    (i, list, fromPrev = false, cross = 0) => {
      const q = list || S.current.queue;
      if (i < 0 || i >= q.length) return;
      planned.current = null;
      nextBlock.current = { from: i, n: 0 };
      if (!cross) crossing.current = false;
      if (!fromPrev && S.current.index >= 0 && S.current.index !== i) history.current.push(S.current.index);
      if (list) {
        setQueue(list);
        S.current.queue = list;
      }
      setIndex(i);
      S.current.index = i;
      loadAndPlay(q[i], cross);
    },
    [loadAndPlay]
  );

  /** Plays a song right now: it goes right after the current one and the rest of the queue stays. */
  const playNow = useCallback((track) => {
    const at = S.current.index + 1;
    const q = S.current.queue.slice();
    q.splice(at, 0, track);
    playAt(at, q);
  }, [playAt]);

  const playTrack = useCallback(
    (track, list) => {
      const l = list && list.length ? list : [track];
      history.current = [];
      playAt(
        Math.max(0, l.findIndex((t) => t.id === track.id)),
        l
      );
    },
    [playAt]
  );

  /** Index of the song that follows, or null at the end of the queue (the same pick is reused by crossfade and next()). */
  const pickNext = useCallback((auto) => {
    const { queue: q, index: i, shuffle: sh, repeat: rp } = S.current;
    if (!q.length) return null;
    const pl = planned.current;
    if (pl && pl.from === i && pl.qlen === q.length) return pl.n;
    // songs the user queued with "Play next" come first, also while shuffle is on
    const nb = nextBlock.current;
    if (sh && nb.from === i && nb.n > 0 && i + 1 < q.length) return i + 1;
    let n;
    if (sh && q.length > 1) {
      do n = Math.floor(Math.random() * q.length);
      while (n === i);
    } else n = i + 1;
    if (n >= q.length) {
      if (rp === 'all' || !auto) n = 0;
      else return null;
    }
    return n;
  }, []);

  /** Auto-DJ: the queue ended - look up more songs like the current one on YouTube and keep going. */
  const autoDj = useCallback(async () => {
    const cur = S.current.queue[S.current.index];
    if (!cur || autoDjBusy.current) return false;
    autoDjBusy.current = true;
    try {
      const artist = cur.artist && !['YouTube', 'Unknown Artist'].includes(cur.artist) ? cleanTitle(cur.artist) : '';
      const r = await api.yt.search(artist ? artist + ' songs' : cleanTitle(cur.title) + ' similar songs');
      if (!r || !r.ok || !r.tracks || !r.tracks.length) return false;
      const have = new Set(S.current.queue.map((t) => t.id));
      const fresh = r.tracks.filter((t) => !have.has(t.id) && (t.duration || 0) < 900).slice(0, 12);
      if (!fresh.length) return false;
      const nq = [...S.current.queue, ...fresh];
      setQueue(nq);
      S.current.queue = nq;
      notify('Auto-DJ: ' + fresh.length + ' more songs added');
      playAt(S.current.index + 1);
      return true;
    } catch {
      return false;
    } finally {
      autoDjBusy.current = false;
    }
  }, [playAt, notify]);

  const next = useCallback(
    (auto = false) => {
      const q = S.current.queue;
      if (!q.length) return;
      const n = pickNext(auto);
      if (n == null) {
        // end of the queue
        const stop = () => {
          audio.pause();
          audio.currentTime = 0;
        };
        if (getSound().autoplay) autoDj().then((ok) => !ok && stop());
        else stop();
        return;
      }
      playAt(n);
    },
    [playAt, pickNext, autoDj]
  );

  const prev = useCallback(() => {
    const { queue: q, index: i } = S.current;
    if (!q.length) return;
    if (audio.currentTime > 3) {
      audio.currentTime = 0;
      return;
    }
    const h = history.current.pop();
    if (h !== undefined && h < q.length) playAt(h, undefined, true);
    else playAt(i > 0 ? i - 1 : q.length - 1, undefined, true);
  }, [playAt]);

  const toggle = useCallback(() => {
    const { queue: q, library: lib } = S.current;
    if (!audio.src || (S.current.index < 0 && !q.length)) {
      if (S.current.index >= 0 && q[S.current.index]) {
        loadAndPlay(q[S.current.index]); // the song restored by 'resume where I left'
        return;
      }
      if (lib.length) playTrack(lib[0], lib);
      return;
    }
    if (audio.paused) {
      ensureGraph();
      resumeCtx();
      audio.play().catch(() => {});
    } else audio.pause();
  }, [playTrack, loadAndPlay]);

  const seek = useCallback((t) => {
    if (!isFinite(t)) return;
    audio.currentTime = t;
    setTime(t);
  }, []);

  const setVolume = useCallback((v) => {
    const x = Math.max(0, Math.min(1, v));
    if (baseVol.current != null) baseVol.current = x; // a sleep-timer fade is running: change the level it fades from
    else audio.volume = x;
    setVolumeState(x);
  }, []);

  // ---- sleep timer ---------------------------------------------------------------
  // modes: 'time' (N minutes, fade-out), 'song' (end of this song), 'songs' (after N songs), 'queue' (end of the queue).
  // For the song / queue modes the LAST song fades out gently (s.fadeSec, max 15 s). Optional sleep sound plays next to the music.
  const restoreVolume = useCallback(() => {
    if (baseVol.current != null) {
      audio.volume = baseVol.current;
      baseVol.current = null;
    }
  }, []);

  const clearSleep = useCallback(() => {
    S.current.sleep = null;
    setSleep(null);
    setSleepLeft(0);
  }, []);

  /** The timer ran out: pause, put the volume back, fade the sleep sound out. */
  const finishSleep = useCallback(
    (pause = true) => {
      if (pause) audio.pause();
      restoreVolume();
      stopSleepSound(6);
      setSleepSound('');
      clearSleep();
      notify('Sleep timer: good night');
    },
    [notify, restoreVolume, clearSleep]
  );

  const cancelSleep = useCallback(() => {
    restoreVolume();
    clearSleep();
  }, [restoreVolume, clearSleep]);

  const startSleep = useCallback(
    (o) => {
      restoreVolume();
      const fadeSec = o.fadeSec == null ? 30 : o.fadeSec;
      let s;
      if (o.mode === 'time') {
        const ms = Math.max(1, Math.round(o.minutes)) * 60000;
        s = { mode: 'time', endsAt: Date.now() + ms, total: ms, fadeSec: Math.min(fadeSec, Math.floor(ms / 2000)) };
        notify(`Sleep timer: music stops in ${Math.round(ms / 60000)} min`);
      } else if (o.mode === 'songs') {
        s = { mode: 'songs', songsLeft: o.songs, songsTotal: o.songs, fadeSec: Math.min(fadeSec, 15) };
        notify(`Sleep timer: stops after ${o.songs} songs`);
      } else if (o.mode === 'queue') {
        s = { mode: 'queue', fadeSec: Math.min(fadeSec, 15) };
        notify('Sleep timer: stops at the end of the queue');
      } else {
        s = { mode: 'song', fadeSec: Math.min(fadeSec, 15) };
        notify('Sleep timer: stops when this song ends');
      }
      try { localStorage.setItem('vm-sleep-last', JSON.stringify({ mode: o.mode, minutes: o.minutes, songs: o.songs })); } catch { /* private mode */ }
      S.current.sleep = s;
      setSleep(s);
      setSleepLeft(s.mode === 'time' ? s.total : 0);
    },
    [notify, restoreVolume]
  );

  const extendSleep = useCallback(
    (min) => {
      const s = S.current.sleep;
      if (!s || s.mode !== 'time') return;
      restoreVolume();
      const n = { ...s, endsAt: Math.max(s.endsAt, Date.now()) + min * 60000, total: s.total + min * 60000 };
      S.current.sleep = n;
      setSleep(n);
      notify(`+${min} min added`);
    },
    [notify, restoreVolume]
  );

  const playSleepSound = useCallback((id) => {
    if (!id) { stopSleepSound(2); setSleepSound(''); return; }
    startSleepSound(id, soundVolRef.current);
    setSleepSound(id);
  }, []);

  const changeSoundVol = useCallback((v) => {
    soundVolRef.current = v;
    setSoundVol(v);
    setSoundVolume(v);
    try { localStorage.setItem('vm-sleep-sound-vol', String(v)); } catch { /* private mode */ }
  }, []);

  // countdown + fade-out. Uses a deadline (not a counter), so it stays right while the app sleeps in the background.
  useEffect(() => {
    if (!sleep || sleep.mode !== 'time') return undefined;
    const tick = () => {
      const left = sleep.endsAt - Date.now();
      setSleepLeft(Math.max(0, left));
      if (left <= 0) {
        finishSleep();
        return;
      }
      const fade = sleep.fadeSec * 1000;
      if (fade && left < fade && !audio.paused) {
        if (baseVol.current == null) baseVol.current = audio.volume;
        audio.volume = baseVol.current * Math.pow(left / fade, 1.6); // gentle curve, like a real fade
      }
    };
    tick();
    const id = setInterval(tick, sleep.fadeSec ? 250 : 1000);
    const vis = () => document.visibilityState === 'visible' && tick();
    document.addEventListener('visibilitychange', vis);
    return () => {
      clearInterval(id);
      document.removeEventListener('visibilitychange', vis);
    };
  }, [sleep, finishSleep]);
  // ---- wake-up alarm -------------------------------------------------------------
  // At the set time: pick songs (liked / recent / a playlist / everything / YouTube "morning songs"), start them silent and
  // raise the volume slowly. "Snooze" pauses and rings again later; "Stop" ends it.
  const ringAlarm = useCallback(async () => {
    const a = getAlarm();
    const s = S.current;
    let list = [];
    if (a.source === 'liked') list = s.library.filter((t) => s.liked.includes(t.id));
    else if (a.source === 'recent') list = s.recent.slice(0, 30);
    else if (a.source.startsWith('playlist:')) {
      const pl = s.playlists.find((p) => p.id === a.source.slice(9));
      const byId = new Map(s.library.map((t) => [t.id, t]));
      if (pl) list = pl.trackIds.map((id) => byId.get(id)).filter(Boolean);
    } else if (a.source === 'all') list = s.library.slice();
    if (!list.length && a.source !== 'auto') list = s.library.slice();
    if (!list.length) {
      try {
        const r = await api.yt.search('good morning songs happy playlist');
        if (r && r.ok && r.tracks) list = r.tracks.filter((t) => (t.duration || 0) < 900).slice(0, 15);
      } catch { /* offline */ }
    }
    if (!list.length) return notify('Alarm: add some songs first');
    list = list.slice().sort(() => Math.random() - 0.5);
    if (baseVol.current == null) baseVol.current = audio.volume || 0.8;
    audio.volume = 0; // starts silent, the volume rises in the effect below
    setRinging({ since: Date.now(), fadeMs: Math.max(5, a.fadeSec) * 1000 });
    playTrack(list[0], list);
  }, [notify, playTrack]);

  const stopAlarm = useCallback(
    (keep) => {
      restoreVolume();
      setRinging(null);
      snoozeAt.current = 0;
      if (!keep) audio.pause();
    },
    [restoreVolume]
  );

  const snoozeAlarm = useCallback(() => {
    const min = getAlarm().snoozeMin || 10;
    restoreVolume();
    setRinging(null);
    audio.pause();
    snoozeAt.current = Date.now() + min * 60000;
    notify('Snoozed for ' + min + ' min');
  }, [restoreVolume, notify]);

  // the next time to ring (recomputed when the settings change)
  useEffect(() => {
    nextAtRef.current = nextRing(alarmCfg);
    if (api.wakeAlarm) api.wakeAlarm.schedule(nextAtRef.current);
  }, [alarmCfg]);

  useEffect(() => {
    const id = setInterval(() => {
      const now = Date.now();
      if (ringing) return;
      if (snoozeAt.current && now >= snoozeAt.current) {
        snoozeAt.current = 0;
        ringAlarm();
      } else if (nextAtRef.current && now >= nextAtRef.current) {
        const missed = now - nextAtRef.current > 5 * 60000; // the app was asleep: do not ring hours late
        nextAtRef.current = nextRing(getAlarm(), now + 1000);
        if (api.wakeAlarm) api.wakeAlarm.schedule(nextAtRef.current);
        if (!missed) ringAlarm();
      }
    }, 1000);
    return () => clearInterval(id);
  }, [ringing, ringAlarm]);

  // slow volume rise while the alarm rings
  useEffect(() => {
    if (!ringing) return undefined;
    const id = setInterval(() => {
      const k = Math.min(1, (Date.now() - ringing.since) / ringing.fadeMs);
      if (baseVol.current != null) audio.volume = baseVol.current * Math.pow(k, 1.4);
      if (k >= 1) {
        restoreVolume();
        clearInterval(id);
      }
    }, 250);
    return () => clearInterval(id);
  }, [ringing, restoreVolume]);

  // audio element events
  useEffect(() => {
    const onPlay = () => setPlaying(true);
    const onPause = () => setPlaying(false);
    const lastSong = isLastSong;
    const onTime = () => {
      setTime(audio.currentTime);
      // listening stats: add the time that really passed (ignores seeks and pauses)
      const ls = listen.current;
      const cur = audio.currentTime;
      if (ls.id && !audio.paused) {
        const d = cur - ls.last;
        if (d > 0 && d < 2.5) {
          ls.sec += d;
          const trk = S.current.queue[S.current.index];
          if (trk && trk.id === ls.id) {
            stats.tick(trk, d);
            if (!ls.counted && ls.sec >= Math.min(30, (audio.duration || 60) / 2)) {
              ls.counted = true;
              stats.play(trk);
              scrobble.submit(trk, Date.now() / 1000 - ls.sec);
            }
          }
        }
      }
      ls.last = cur;
      // crossfade / gapless: start the next song a little before this one ends
      const so = getSound();
      if ((so.crossfade > 0 || so.gapless) && !crossing.current && !audio.paused && S.current.repeat !== 'one') {
        const d = audio.duration;
        const sl0 = S.current.sleep;
        if (isFinite(d) && d > 6 && !(sl0 && sl0.mode !== 'time' && isLastSong(sl0))) {
          const win = so.crossfade > 0 ? Math.min(so.crossfade, d / 3) : 0.3;
          const left = d - cur;
          if (left > 0 && left <= win + 0.12) {
            const n = pickNext(true);
            if (n != null) {
              planned.current = { from: S.current.index, n, qlen: S.current.queue.length };
              crossing.current = true;
              playAt(n, undefined, false, win);
            }
          }
        }
      }
      const sl = S.current.sleep;
      if (sl && sl.mode !== 'time' && sl.fadeSec > 0 && lastSong(sl)) {
        const d = audio.duration;
        const left = d - audio.currentTime;
        if (isFinite(d) && d > 0 && left < sl.fadeSec) {
          if (baseVol.current == null) baseVol.current = audio.volume;
          audio.volume = baseVol.current * Math.pow(Math.max(0, left) / sl.fadeSec, 1.6); // last song: fade out while it ends
        }
      }
    };
    const onMeta = () => isFinite(audio.duration) && setDuration(audio.duration);
    const onEnded = () => {
      if (crossing.current) return; // the next song is already on its way (crossfade)
      const sl = S.current.sleep;
      if (sl && sl.mode !== 'time' && lastSong(sl)) {
        // sleep timer: this was the last song - stop here instead of moving on
        finishSleep(false);
        return;
      }
      if (sl && sl.mode === 'songs') {
        const n = { ...sl, songsLeft: sl.songsLeft - 1 };
        S.current.sleep = n;
        setSleep(n);
      }
      if (S.current.repeat === 'one') {
        audio.currentTime = 0;
        audio.play();
      } else next(true);
    };
    const onErr = async () => {
      if (!audio.src) return;
      // YouTube stream URLs expire: re-resolve once and carry on from the same position
      const t = S.current.queue[S.current.index];
      if (t && t.kind === 'yt' && retried.current !== t.id) {
        retried.current = t.id;
        const pos = audio.currentTime;
        const r = await api.yt.stream(t.videoId, true);
        if (r.ok && S.current.queue[S.current.index]?.id === t.id) {
          audio.src = r.url;
          audio.currentTime = pos;
          audio.play().catch(() => {});
          return;
        }
      }
      setError('Could not play this track');
    };
    audio.addEventListener('play', onPlay);
    audio.addEventListener('pause', onPause);
    audio.addEventListener('timeupdate', onTime);
    audio.addEventListener('loadedmetadata', onMeta);
    audio.addEventListener('ended', onEnded);
    audio.addEventListener('error', onErr);
    return () => {
      audio.removeEventListener('play', onPlay);
      audio.removeEventListener('pause', onPause);
      audio.removeEventListener('timeupdate', onTime);
      audio.removeEventListener('loadedmetadata', onMeta);
      audio.removeEventListener('ended', onEnded);
      audio.removeEventListener('error', onErr);
    };
  }, [next, finishSleep, pickNext, playAt]);

  // warm up the next YouTube track so "next" / auto-advance starts instantly
  useEffect(() => {
    if (!current) return;
    // instant play: the next three YouTube songs are looked up in advance
    const ids = queue.slice(index + 1, index + 4).filter((t) => t.kind === 'yt').map((t) => t.videoId);
    if (ids.length) api.yt.prefetch(ids);
  }, [current?.id, queue.length, index]);

  // ---- library / playlists / queue -----------------------------------------
  const addTracks = useCallback((tracks, silent) => {
    if (!tracks || !tracks.length) return;
    const have = new Set(S.current.library.map((t) => t.id));
    const fresh = tracks.filter((t) => !have.has(t.id));
    if (!silent) notify(fresh.length ? `Added ${fresh.length} track${fresh.length > 1 ? 's' : ''} to library` : 'Already in your library');
    const now = Date.now();
    setLibrary((lib) => {
      const h = new Set(lib.map((t) => t.id));
      // "added" is what Library -> Recently added sorts by
      return [...lib, ...tracks.filter((t) => !h.has(t.id)).map((t) => (t.added ? t : { ...t, added: now }))];
    });
  }, [notify]);

  // songs downloaded earlier (or in another session) appear in Library > Local files on their own
  useEffect(() => {
    if (!ready || !api.track.scan) return;
    const known = [...S.current.library.map((t) => t.path).filter(Boolean), ...removedPaths.current];
    api.track.scan(known).then((tracks) => tracks && tracks.length && addTracks(tracks, true)).catch(() => {});
  }, [ready]);

  // music folders the user added: songs put there later show up on their own
  useEffect(() => {
    if (!ready || !api.locations || !api.locations.rescan) return;
    const known = [...S.current.library.map((t) => t.path).filter(Boolean), ...removedPaths.current];
    api.locations.rescan(known).then((r) => {
      const n = r && r.tracks ? r.tracks.length : 0;
      if (n) { addTracks(r.tracks, true); notify(`Found ${n} new song${n > 1 ? 's' : ''} in your music folders`); }
    }).catch(() => {});
  }, [ready]);

  const removeTrack = useCallback((id) => {
    const gone = S.current.library.find((t) => t.id === id);
    if (gone && gone.kind === 'local' && gone.path) {
      if (api.files.remove) api.files.remove([gone]);
      else removedPaths.current = [...removedPaths.current, gone.path].slice(-500);
    }
    setLibrary((lib) => lib.filter((t) => t.id !== id));
    setPlaylists((pl) => pl.map((p) => ({ ...p, trackIds: p.trackIds.filter((x) => x !== id) })));
  }, []);

  const toggleLike = useCallback(
    (track) => {
      if (!track) return;
      if (!S.current.library.some((t) => t.id === track.id)) setLibrary((lib) => [...lib, track]);
      const was = S.current.liked.includes(track.id);
      setLiked((l) => (was ? l.filter((x) => x !== track.id) : [...l, track.id]));
      notify(was ? 'Removed from Liked Songs' : 'Added to Liked Songs');
    },
    [notify]
  );

  /** Saves a copy of a song (the current one by default): Save dialog on desktop, Music / Fox Music on Android. */
  const download = useCallback(
    async (track) => {
      const t = track || S.current.queue[S.current.index];
      if (!t) return notify('Play a song first');
      if (dlBusy.current.has(t.id)) return;
      dlBusy.current.add(t.id);
      dlInfo.current.set(t.id, { id: t.id, kind: t.kind, videoId: t.videoId, title: t.title, artist: t.artist, cover: t.cover });
      setDownloading([...dlBusy.current]);
      setDownloadingList([...dlInfo.current.values()]);
      if (t.kind === 'yt') notify('Downloading ' + t.title + '...');
      let r;
      try {
        r = await api.track.download(t);
      } catch (e) {
        r = { ok: false, error: e.message };
      }
      dlBusy.current.delete(t.id);
      dlInfo.current.delete(t.id);
      setDownloading([...dlBusy.current]);
      setDownloadingList([...dlInfo.current.values()]);
      if (r && r.ok) {
        // downloaded songs go straight into the library (Library -> Downloaded), ready to play offline
        if (r.track) {
          const saved = { ...r.track, dl: true, ytId: t.kind === 'yt' ? t.videoId : undefined, added: r.track.added || Date.now() };
          setLibrary((lib) => (lib.some((x) => x.id === saved.id) ? lib : [...lib, saved]));
          notify('Downloaded - find it in Library > Downloaded');
        } else notify(isAndroid ? 'Saved to ' + (r.path ? r.path.replace(/\/[^/]*$/, '') : 'Music / Fox Music') : 'Saved: ' + (r.path || ''));
      }
      else if (r && !r.canceled) notify((r && r.error) || 'Download failed');
    },
    [notify]
  );

  /** Shuffle-play from `list` (defaults to the library); returns false when there is nothing to play. */
  const playRandom = useCallback(
    (list) => {
      const l = list && list.length ? list : S.current.library;
      if (!l.length) return false;
      const shuffled = [...l].sort(() => Math.random() - 0.5);
      history.current = [];
      playAt(0, shuffled);
      return true;
    },
    [playAt]
  );

  const createPlaylist = useCallback((name) => {
    const p = { id: uid(), name: name || 'New Playlist', trackIds: [], created: Date.now() };
    setPlaylists((pl) => [...pl, p]);
    setActivePlaylistId(p.id);
    return p;
  }, []);

  const deletePlaylist = useCallback((id) => {
    setPlaylists((pl) => {
      const rest = pl.filter((p) => p.id !== id);
      return rest.length ? rest : [{ id: 'default', name: 'My Playlist', trackIds: [] }];
    });
    setActivePlaylistId((a) => (a === id ? 'default' : a));
  }, []);

  const addToPlaylist = useCallback(
    (pid, track) => {
      if (!S.current.library.some((t) => t.id === track.id)) setLibrary((lib) => [...lib, track]);
      const target = S.current.playlists.find((p) => p.id === pid);
      notify(target ? `Added to “${target.name}”` : 'Added to playlist');
      setPlaylists((pl) =>
        pl.map((p) => (p.id === pid && !p.trackIds.includes(track.id) ? { ...p, trackIds: [...p.trackIds, track.id] } : p))
      );
    },
    [notify]
  );

  const removeFromPlaylist = useCallback((pid, tid) => {
    setPlaylists((pl) => pl.map((p) => (p.id === pid ? { ...p, trackIds: p.trackIds.filter((x) => x !== tid) } : p)));
  }, []);

  const renamePlaylist = useCallback((pid, name) => {
    const n = String(name || '').trim().slice(0, 60);
    if (!n) return;
    setPlaylists((pl) => pl.map((p) => (p.id === pid ? { ...p, name: n } : p)));
  }, []);

  /** Moves one song inside a playlist (drag and drop / move up / move down). */
  const movePlaylistTrack = useCallback((pid, from, to) => {
    setPlaylists((pl) => pl.map((p) => {
      if (p.id !== pid || from === to || from < 0 || to < 0 || from >= p.trackIds.length || to >= p.trackIds.length) return p;
      const ids = [...p.trackIds];
      const [x] = ids.splice(from, 1);
      ids.splice(to, 0, x);
      return { ...p, trackIds: ids };
    }));
  }, []);

  /** Puts a playlist in a folder ('' = no folder). Folders are just names; one with no playlists disappears. */
  const setPlaylistFolder = useCallback((pid, folder) => {
    const f = String(folder || '').trim().slice(0, 40);
    setPlaylists((pl) => pl.map((p) => (p.id === pid ? { ...p, folder: f } : p)));
  }, []);

  /** A playlist read from a file (see lib/playlistIO): its songs join the library, and a new playlist holds them. */
  const importPlaylist = useCallback((data) => {
    const have = new Set(S.current.library.map((t) => t.id));
    // YouTube songs are added to the library; local songs only link to a song that is already here (their file path is never taken from the file)
    const usable = data.tracks.filter((t) => t.kind === 'yt' || have.has(t.id));
    const skipped = (data.skipped || 0) + (data.tracks.length - usable.length);
    setLibrary((lib) => {
      const h = new Set(lib.map((t) => t.id));
      return [...lib, ...usable.filter((t) => t.kind === 'yt' && !h.has(t.id))];
    });
    const pl = { id: uid(), name: data.name, folder: data.folder || '', trackIds: [...new Set(usable.map((t) => t.id))] };
    setPlaylists((all) => [...all, pl]);
    notify(`Imported “${pl.name}” (${pl.trackIds.length} songs${skipped ? `, ${skipped} skipped` : ''})`);
    return { pl, added: usable.filter((t) => !have.has(t.id)).length };
  }, [notify]);

  /** The queue as it is now becomes a new playlist (named by date and time). */
  const saveQueueAsPlaylist = useCallback(() => {
    const q = S.current.queue;
    if (!q.length) { notify('The queue is empty'); return null; }
    const name = 'Queue ' + new Date().toLocaleString(undefined, { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
    return importPlaylist({ name, folder: '', tracks: q.slice(0, 500), skipped: 0 });
  }, [importPlaylist, notify]);

  const toList = (tracks) => (Array.isArray(tracks) ? tracks : [tracks]).filter((t) => t && t.id);
  const nothingPlaying = () => S.current.index < 0 || !S.current.queue[S.current.index];

  /** Adds songs to the end of the queue. Songs already in the queue are skipped; with nothing playing the first new song starts. */
  const addToQueue = useCallback((tracks) => {
    const arr = toList(tracks);
    if (!arr.length) return;
    const have = new Set(S.current.queue.map((t) => t.id));
    const fresh = arr.filter((t) => !have.has(t.id) && have.add(t.id));
    if (!fresh.length) { notify(arr.length > 1 ? 'Those songs are already in the queue' : 'Already in the queue'); return; }
    const idle = nothingPlaying();
    const start = S.current.queue.length;
    const nq = [...S.current.queue, ...fresh];
    planned.current = null;
    setQueue(nq);
    S.current.queue = nq;
    if (idle) { playAt(start, nq); return; }
    const skipped = arr.length - fresh.length;
    notify(fresh.length > 1 ? `Added ${fresh.length} songs to the queue${skipped ? ` (${skipped} already there)` : ''}` : 'Added to the queue');
  }, [notify, playAt]);

  /** Queues songs right after the current one. Pressing it again keeps the order (first pressed plays first); a song that was
   *  already further down the queue is moved up instead of being added twice. */
  const playNext = useCallback((tracks) => {
    const arr = toList(tracks);
    if (!arr.length) return;
    if (nothingPlaying()) { addToQueue(arr); return; }
    const { queue: cq, index: ci } = S.current;
    const b = nextBlock.current.from === ci ? nextBlock.current.n : 0;
    const taken = new Set(cq.slice(ci, ci + 1 + b).map((t) => t.id)); // the playing song and the ones already queued next
    const fresh = arr.filter((t) => !taken.has(t.id) && taken.add(t.id));
    if (!fresh.length) { notify('Already playing or next'); return; }
    const ids = new Set(fresh.map((t) => t.id));
    const q = cq.filter((t, k) => k <= ci || !ids.has(t.id)); // later copies move up; earlier copies (history) stay
    q.splice(ci + 1 + b, 0, ...fresh);
    planned.current = null;
    setQueue(q);
    S.current.queue = q;
    nextBlock.current = { from: ci, n: b + fresh.length };
    notify(fresh.length > 1 ? `${fresh.length} songs play next` : 'Plays next');
  }, [notify, addToQueue]);

  const removeFromQueue = useCallback((i) => {
    const { queue: q, index: ci } = S.current;
    if (i < 0 || i >= q.length || i === ci) return;
    const nq = q.filter((_, k) => k !== i);
    planned.current = null;
    setQueue(nq);
    S.current.queue = nq;
    if (i < ci) { setIndex(ci - 1); S.current.index = ci - 1; history.current = history.current.filter((h) => h !== i).map((h) => (h > i ? h - 1 : h)); nextBlock.current = { from: ci - 1, n: nextBlock.current.n }; }
    else {
      history.current = history.current.filter((h) => h !== i).map((h) => (h > i ? h - 1 : h));
      const nb = nextBlock.current;
      if (nb.from === ci && i <= ci + nb.n) nextBlock.current = { from: ci, n: nb.n - 1 };
    }
  }, []);

  /** Drag-and-drop / "play next" in the queue panel: moves the song at `from` so it ends up at position `to`. */
  const moveInQueue = useCallback((from, to) => {
    const { queue: q, index: ci } = S.current;
    if (from === to || from < 0 || to < 0 || from >= q.length || to >= q.length) return;
    const nq = q.slice();
    const [t] = nq.splice(from, 1);
    nq.splice(to, 0, t);
    const pos = (k) => (k === from ? to : from < k && k <= to ? k - 1 : to <= k && k < from ? k + 1 : k);
    const ni = pos(ci);
    planned.current = null;
    history.current = history.current.map(pos);
    setQueue(nq);
    S.current.queue = nq;
    setIndex(ni);
    S.current.index = ni;
    nextBlock.current = { from: ni, n: 0 };
  }, []);

  /** "Play next" for a song that is already in the queue: it jumps to right after the current one. */
  const queueToNext = useCallback((i) => {
    const ci = S.current.index;
    if (i === ci) return;
    moveInQueue(i, i > ci ? ci + 1 : ci);
    notify('Plays next');
  }, [moveInQueue, notify]);

  const clearQueue = useCallback(() => {
    const { queue: q, index: i } = S.current;
    planned.current = null;
    history.current = [];
    nextBlock.current = { from: -2, n: 0 };
    if (i >= 0 && q[i]) {
      setQueue([q[i]]);
      setIndex(0);
    } else {
      setQueue([]);
      setIndex(-1);
    }
  }, []);

  // ---- mini-player window sync -------------------------------------------------
  useEffect(() => api.compact.onState(setCompactOpen), []);

  const pushState = useCallback(() => {
    api.player.sendState({
      track: current ? { id: current.id, kind: current.kind, videoId: current.videoId, title: current.title, artist: current.artist, cover: hdCover || current.cover } : null,
      playing,
      time,
      duration,
      volume,
      loading,
    });
  }, [current, hdCover, playing, time, duration, volume, loading]);

  const pushRef = useRef(pushState);
  pushRef.current = pushState;
  useEffect(() => {
    if (compactOpen) pushState();
  }, [compactOpen, pushState]);
  useEffect(() => api.player.onResync(() => pushRef.current()), []);

  useEffect(() => {
    return api.player.onCommand((c) => {
      if (c.cmd === 'toggle') toggle();
      else if (c.cmd === 'media') {
        // notification / lock-screen / headset buttons (Android)
        if (c.value === 'play') { if (audio.paused) toggle(); }
        else if (c.value === 'pause') { if (!audio.paused) toggle(); }
        else if (c.value === 'next') next(false);
        else if (c.value === 'prev') prev();
        else if (typeof c.value === 'string' && c.value.startsWith('seek:')) seek(parseFloat(c.value.slice(5)));
        else if (c.value === 'sleep+10') extendSleep(10);
        else if (c.value === 'alarm') ringAlarm();
        else if (c.value === 'sleep-end') {
          // native alarm backstop: only act if the JS timer did not already stop the music
          const sl = S.current.sleep;
          if (sl && sl.mode === 'time' && Date.now() >= sl.endsAt - 3000) finishSleep();
        }
      }
      else if (c.cmd === 'next') next(false);
      else if (c.cmd === 'prev') prev();
      else if (c.cmd === 'seek') seek(c.value);
      else if (c.cmd === 'volume') setVolume(c.value);
      // phone remote / HTTP API / MCP (desktop)
      else if (c.cmd === 'shuffle') setShuffle(!!c.value);
      else if (c.cmd === 'repeat' && ['off', 'all', 'one'].includes(c.value)) setRepeat(c.value);
      else if (c.cmd === 'jump') playAt(c.value);
      else if (c.cmd === 'removeAt') { if (c.value !== S.current.index) removeFromQueue(c.value); }
      else if (c.cmd === 'clearQueue') clearQueue();
      else if (c.cmd === 'enqueue' && Array.isArray(c.tracks)) addToQueue(c.tracks);
      else if (c.cmd === 'playNext' && Array.isArray(c.tracks)) playNext(c.tracks);
      else if (c.cmd === 'moveQueue' && Number.isInteger(c.from) && Number.isInteger(c.to)) moveInQueue(c.from, c.to);
      else if (c.cmd === 'queueToNext' && Number.isInteger(c.value)) queueToNext(c.value);
      else if (c.cmd === 'like') toggleLike(S.current.queue[S.current.index]);
      else if (c.cmd === 'sleep') {
        // phone remote: { mode: 'time', minutes } | { mode: 'song' } | { mode: 'queue' } | { mode: 'off' }
        const v = c.value || {};
        if (v.mode === 'off') cancelSleep();
        else if (v.mode === 'time' && Number.isFinite(v.minutes) && v.minutes >= 1 && v.minutes <= 720) startSleep({ mode: 'time', minutes: v.minutes });
        else if (v.mode === 'song' || v.mode === 'queue') startSleep({ mode: v.mode });
      }
      else if (c.cmd === 'playTracks' && Array.isArray(c.tracks) && c.tracks[0]) {
        // play now: the song goes right after the current one, the rest of the queue stays
        const at = S.current.index + 1;
        const q = S.current.queue.slice();
        q.splice(at, 0, c.tracks[0]);
        playAt(at, q);
      }
    });
  }, [toggle, next, prev, seek, setVolume, extendSleep, finishSleep, ringAlarm, playAt, removeFromQueue, clearQueue, addToQueue, playNext, moveInQueue, queueToNext, toggleLike, startSleep, cancelSleep]);

  // the phone remote / MCP server (desktop) shows what is playing: push a small snapshot when something changes, and once a second while playing
  const remoteRef = useRef(null);
  const playingRef = useRef(false);
  playingRef.current = playing;
  const httpsOnly = (u) => (typeof u === 'string' && /^https:\/\//.test(u) && u.length < 400 ? u : null);
  remoteRef.current = () => api.remote && api.remote.push({
    track: current ? { id: current.id, title: current.title, artist: current.artist, cover: httpsOnly(current.cover), videoId: current.videoId } : null,
    playing, loading, time, duration, volume, shuffle, repeat, index,
    liked: !!current && liked.includes(current.id),
    sleep: sleep ? (sleep.mode === 'time' ? Math.max(1, Math.ceil(sleepLeft / 60000)) + ' min left' : sleep.mode === 'song' ? 'after this song' : sleep.mode === 'queue' ? 'end of queue' : sleep.songsLeft + ' songs left') : '',
    queue: queue.slice(0, 100).map((t) => ({ title: t.title, artist: t.artist, duration: t.duration || 0, cover: httpsOnly(t.cover) })),
  });
  useEffect(() => { remoteRef.current && remoteRef.current(); }, [current, playing, loading, volume, shuffle, repeat, index, queue, liked, sleep]);
  useEffect(() => {
    if (!api.remote) return undefined;
    const id = setInterval(() => playingRef.current && remoteRef.current && remoteRef.current(), 1000);
    return () => clearInterval(id);
  }, []);

  // media keys / OS media overlay
  useEffect(() => {
    if (!('mediaSession' in navigator) || isAndroid) return; // Android: the native service owns the media notification
    const ms = navigator.mediaSession;
    ms.metadata = current
      ? new MediaMetadata({
          title: current.title,
          artist: current.artist,
          album: current.album,
          artwork: hdCover || current.cover ? [{ src: hdCover || current.cover, sizes: hdCover ? '1280x720' : undefined }] : [],
        })
      : null;
    ms.setActionHandler('play', toggle);
    ms.setActionHandler('pause', toggle);
    ms.setActionHandler('nexttrack', () => next(false));
    ms.setActionHandler('previoustrack', prev);
  }, [current, hdCover, toggle, next, prev]);

  // Android: foreground service + notification with the current track (position is only sent on state changes)
  const timeRef = useRef(0);
  timeRef.current = time;
  useEffect(() => {
    if (!api.nowPlaying) return;
    if (!current) { api.stopPlayback && api.stopPlayback(); return; }
    const push = () =>
      api.nowPlaying({
        title: current.title,
        artist: current.artist,
        // "loading" counts as playing so the service keeps its wake lock while the next song is being fetched
        playing: playing || loading,
        duration,
        position: timeRef.current,
        coverPath: current.coverPath || '',
        coverUrl: current.kind === 'yt' ? hdCover || current.cover || '' : '',
        sleepEndsAt: sleep && sleep.mode === 'time' ? sleep.endsAt : 0,
        sleepText: sleep && sleep.mode !== 'time' ? (sleep.mode === 'song' ? 'Sleep: after this song' : sleep.mode === 'queue' ? 'Sleep: end of queue' : 'Sleep: ' + sleep.songsLeft + ' songs left') : '',
      });
    push();
    // keep the lock-screen progress bar in sync (also after seeking)
    const id = playing ? setInterval(push, 8000) : 0;
    return () => clearInterval(id);
  }, [current?.id, playing, loading, duration, sleep && sleep.endsAt, sleep && sleep.mode, sleep && sleep.songsLeft]);

  // Android: a native alarm as a backstop for the timer (JS timers can be delayed while the phone dozes)
  useEffect(() => {
    if (!api.sleepAlarm) return;
    if (sleep && sleep.mode === 'time') api.sleepAlarm.set(sleep.endsAt);
    else api.sleepAlarm.clear();
  }, [sleep && sleep.mode, sleep && sleep.endsAt]);

  useEffect(() => {
    document.title = current && playing ? `${current.title} · ${current.artist}` : 'Fox Music';
  }, [current, playing]);

  const value = {
    library, playlists, activePlaylistId, setActivePlaylistId,
    queue, index, current, playing, time, duration, volume, shuffle, repeat, loading, error, ready, compactOpen, lyricsOpen, setLyricsOpen,
    streamOpen, setStreamOpen, chooseStream, playNow, vizOpen, setVizOpen, saveQueueAsPlaylist,
    sleep, sleepLeft, sleepOpen, setSleepOpen, soundOpen, setSoundOpen, alarmOpen, setAlarmOpen, ringing, stopAlarm, snoozeAlarm, startSleep, cancelSleep, extendSleep, sleepSound, soundVol, playSleepSound, changeSoundVol,
    setShuffle, setRepeat, setError, toast, notify,
    liked, recent, toggleLike, playRandom, download, downloading,
    playTrack, playAt, next, prev, toggle, seek, setVolume,
    addTracks, removeTrack, createPlaylist, deletePlaylist, addToPlaylist, removeFromPlaylist, setPlaylistFolder, importPlaylist, renamePlaylist, movePlaylistTrack, downloadingList,
    addToQueue, playNext, removeFromQueue, moveInQueue, queueToNext, clearQueue,
  };
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>;
}
