import { useEffect, useRef, useSyncExternalStore } from 'react';
import { api } from './api';
import { prettyArtist, prettyTitle } from './titles';

// Discord status ("Listening to ..."), desktop only. The only setting on this device is the switch: { on }.
// Fox Music's own Discord application is built into the desktop app, so there is nothing to create or paste.
const KEY = 'vm-discord-v1';
let state = { on: false };
try { state = { on: !!(JSON.parse(localStorage.getItem(KEY)) || {}).on }; } catch { /* defaults */ }
const subs = new Set();
const subscribe = (f) => { subs.add(f); return () => subs.delete(f); };
const notify = () => subs.forEach((f) => f());

export const getDiscord = () => state;
export function setDiscord(patch) {
  state = { on: patch.on === undefined ? state.on : !!patch.on };
  try { localStorage.setItem(KEY, JSON.stringify(state)); } catch { /* private mode */ }
  notify();
}
export const useDiscord = () => useSyncExternalStore(subscribe, getDiscord, getDiscord);
export const discordAvailable = () => !!(api && api.discord);

// What the desktop app found: { status: 'off' | 'searching' | 'connected' | 'noid' | 'badid', user }
let info = { status: 'off', user: '' };
const infoSubs = new Set();
const setInfo = (s) => {
  if (!s || typeof s.status !== 'string') return;
  info = { status: s.status, user: typeof s.user === 'string' ? s.user : '' };
  infoSubs.forEach((f) => f());
};
const subscribeInfo = (f) => { infoSubs.add(f); return () => infoSubs.delete(f); };
export const useDiscordInfo = () => useSyncExternalStore(subscribeInfo, () => info, () => info);

/** Keeps Discord in step with the song that is playing. Call once from the app root. */
export function useDiscordPresence(p) {
  const d = useDiscord();
  const clock = useRef({ time: 0, duration: 0 });
  clock.current = { time: p.time, duration: p.duration };
  const id = p.current ? p.current.id : null;
  const cur = p.current;

  useEffect(() => {
    if (!api.discord) return undefined;
    api.discord.status().then(setInfo).catch(() => {});
    return api.discord.onStatus(setInfo);
  }, []);

  useEffect(() => {
    if (!api.discord) return;
    if (!d.on) { api.discord.set({ enabled: false }).then(setInfo).catch(() => {}); return; }
    let activity = null;
    if (cur && p.playing) {
      const { time, duration } = clock.current;
      const now = Date.now() / 1000;
      activity = {
        details: prettyTitle(cur.title),
        state: prettyArtist(cur.artist) !== 'YouTube' ? prettyArtist(cur.artist) : undefined,
        startTimestamp: now - time,
        endTimestamp: duration ? now - time + duration : undefined,
      };
    }
    api.discord.set({ enabled: true, activity }).then(setInfo).catch(() => {});
  }, [d.on, id, p.playing, p.duration > 0]); // the length of a song can arrive a moment after the song itself
}
