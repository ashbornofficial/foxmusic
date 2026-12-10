import { useSyncExternalStore } from 'react';

/** Android "Add your music": the sheet is opened with an event, and the import progress (a native event) is shared through this tiny store. */
export const openAddMusic = () => window.dispatchEvent(new Event('fox-add-music'));

let st = { busy: false, done: 0, total: 0 };
const subs = new Set();
const set = (p) => { st = { ...st, ...p }; subs.forEach((f) => f()); };

export const importState = {
  get: () => st,
  progress: (done, total) => set({ busy: true, done: done || 0, total: total || 0 }),
  end: () => set({ busy: false, done: 0, total: 0 }),
};

export const useImport = () => useSyncExternalStore((f) => { subs.add(f); return () => subs.delete(f); }, () => st, () => st);
