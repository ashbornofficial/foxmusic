export function fmt(sec) {
  if (!sec || !isFinite(sec)) return '0:00';
  const s = Math.floor(sec);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

export function totalMinutes(tracks) {
  return Math.ceil(tracks.reduce((n, t) => n + (t.duration || 0), 0) / 60);
}

/** Persistent UI settings shared by the main and companion windows (same origin -> same localStorage). */
const KEY = 'cm-settings';
export const defaultSettings = {
  alwaysOnTop: true,
};

export function loadSettings() {
  try {
    return { ...defaultSettings, ...JSON.parse(localStorage.getItem(KEY) || '{}') };
  } catch {
    return { ...defaultSettings };
  }
}

export function saveSettings(s) {
  try {
    localStorage.setItem(KEY, JSON.stringify(s));
  } catch {}
}
