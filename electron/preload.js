const { contextBridge, ipcRenderer, webUtils } = require('electron');

const on = (channel) => (cb) => {
  const fn = (_e, ...args) => cb(...args);
  ipcRenderer.on(channel, fn);
  return () => ipcRenderer.removeListener(channel, fn);
};

contextBridge.exposeInMainWorld('api', {
  platform: process.platform === 'darwin' ? 'mac' : process.platform === 'win32' ? 'win' : 'linux',
  win: {
    minimize: () => ipcRenderer.send('win:minimize'),
    maximize: () => ipcRenderer.send('win:maximize'),
    close: () => ipcRenderer.send('win:close'),
    setOverlay: (o) => ipcRenderer.send('win:overlay', o),
    onMaximized: on('win:maximized'),
  },
  compact: {
    supported: true,
    open: () => ipcRenderer.send('compact:open'),
    close: () => ipcRenderer.send('compact:close'),
    pin: (v) => ipcRenderer.send('compact:pin', v),
    moveTo: (x, y) => ipcRenderer.send('compact:moveTo', x, y),
    onState: on('compact:state'),
  },
  player: {
    sendState: (s) => ipcRenderer.send('player:state', s),
    sendLevel: (l) => ipcRenderer.send('player:level', l),
    sendCommand: (c) => ipcRenderer.send('player:command', c),
    onState: on('player:state'),
    onLevel: on('player:level'),
    onCommand: on('player:command'),
    onResync: on('player:resync'),
  },
  library: {
    load: () => ipcRenderer.invoke('library:load'),
    save: (d) => ipcRenderer.invoke('library:save', d),
  },
  files: {
    pick: () => ipcRenderer.invoke('files:pick'),
    pickFolder: () => ipcRenderer.invoke('files:pickFolder'), 
    // dropped File objects -> tracks (files and folders)
    readDropped: (fileList) =>
      ipcRenderer.invoke('files:readPaths', Array.from(fileList).map((f) => webUtils.getPathForFile(f)).filter(Boolean)),
  },
  openExternal: (u) => ipcRenderer.send('shell:open', u),
  update: { check: () => ipcRenderer.invoke('update:check') },
  discord: {
    set: (cfg) => ipcRenderer.invoke('discord:set', cfg),
    status: () => ipcRenderer.invoke('discord:status'),
    onStatus: (cb) => { const f = (_e, s) => cb(s); ipcRenderer.on('discord:status', f); return () => ipcRenderer.removeListener('discord:status', f); },
  },
  remote: {
    push: (s) => ipcRenderer.send('remote:state', s),
    status: () => ipcRenderer.invoke('remote:status'),
    set: (patch) => ipcRenderer.invoke('remote:set', patch),
  },
  net: { get: (url) => ipcRenderer.invoke('net:get', url), feed: (url) => ipcRenderer.invoke('net:feed', url), lb: (req) => ipcRenderer.invoke('net:lb', req), plugin: (req) => ipcRenderer.invoke('net:plugin', req) },
  track: {
    download: (t) => ipcRenderer.invoke('track:download', t),
    scan: (known) => ipcRenderer.invoke('downloads:scan', known),
    reveal: (p) => ipcRenderer.send('shell:show', p),
  },
  yt: {
    status: () => ipcRenderer.invoke('yt:status'),
    install: () => ipcRenderer.invoke('yt:install'),
    search: (q) => ipcRenderer.invoke('yt:search', q),
    playlist: (link) => ipcRenderer.invoke('yt:playlist', link),
    stream: (id, force) => ipcRenderer.invoke('yt:stream', id, force),
    prefetch: (ids) => ipcRenderer.invoke('yt:prefetch', ids),
  },
});
