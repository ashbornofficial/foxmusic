// Runs INSIDE a plugin's Web Worker (loaded as text by pluginHost.js). It takes away everything that could reach the
// network or run new code, then gives the plugin one object, `api`. Every call goes to the app, which checks the
// plugin's permissions. The app treats every message from here as untrusted.
(function () {
  'use strict';
  const post = self.postMessage.bind(self);
  const listen = self.addEventListener.bind(self);
  const Fn = Object.getPrototypeOf(async function () {}).constructor; // compiles the plugin (an async function, so top-level await works); used before it is taken away

  const FnProto = Function.prototype; // read now: the name `Function` is removed from the plugin's world in lock()
  const pending = new Map();
  const handlers = new Map(); // "lyrics:id" / "cmd:id" -> function
  const listeners = { track: [], play: [] };
  let nextId = 1;

  const call = (method, args) =>
    new Promise((resolve, reject) => {
      const id = nextId++;
      pending.set(id, { resolve, reject });
      post({ t: 'call', id, method, args: args || [] });
    });

  const reg = (kind, spec) => {
    if (!spec || typeof spec.id !== 'string' || typeof spec.run !== 'function') throw new Error('register() needs { id, ... } and a run function');
    handlers.set(kind + ':' + spec.id, spec.run);
    return call('register', [kind, { id: spec.id, name: String(spec.name || spec.label || spec.id) }]);
  };

  const api = Object.freeze({
    apiVersion: 1,
    notify: (text) => call('notify', [String(text)]),
    player: Object.freeze({
      getState: () => call('player.getState'),
      play: () => call('player.control', ['play']),
      pause: () => call('player.control', ['pause']),
      toggle: () => call('player.control', ['toggle']),
      next: () => call('player.control', ['next']),
      prev: () => call('player.control', ['prev']),
      seek: (sec) => call('player.control', ['seek', Number(sec)]),
      setVolume: (percent) => call('player.control', ['volume', Number(percent)]),
      playTrack: (t) => call('player.playTrack', [t]),
      on: (name, fn) => {
        if (!listeners[name] || typeof fn !== 'function') throw new Error('Unknown event: ' + name);
        listeners[name].push(fn);
        return call('events.subscribe', [name]);
      },
    }),
    queue: Object.freeze({ add: (t) => call('queue.add', [t]) }),
    search: (query) => call('search', [String(query)]),
    http: Object.freeze({ fetch: (url, opts) => call('http.fetch', [String(url), opts || {}]) }),
    storage: Object.freeze({
      get: (key) => call('storage.get', [String(key)]),
      set: (key, value) => call('storage.set', [String(key), value]),
      remove: (key) => call('storage.remove', [String(key)]),
    }),
    lyrics: Object.freeze({
      /** register({ id, name, run(track) -> { synced: [{t, text}] } | { plain: [line] } | null }) */
      register: (spec) => reg('lyrics', spec),
    }),
    home: Object.freeze({
      /** setShelf({ id, title, subtitle, items: [{ title, subtitle, cover, videoId | query }] }) */
      setShelf: (shelf) => call('home.setShelf', [shelf]),
    }),
    commands: Object.freeze({
      /** register({ id, label, run() }) - shown in Settings > Plugins */
      register: (spec) => reg('cmd', spec),
    }),
  });

  listen('message', (e) => {
    const m = e.data;
    if (!m || typeof m !== 'object') return;
    if (m.t === 'ret') {
      const p = pending.get(m.id);
      if (!p) return;
      pending.delete(m.id);
      if (m.ok) p.resolve(m.value);
      else p.reject(new Error(String(m.error || 'failed')));
    } else if (m.t === 'event') {
      (listeners[m.name] || []).forEach((fn) => { try { fn(m.data); } catch (err) { post({ t: 'err', message: String((err && err.message) || err) }); } });
    } else if (m.t === 'invoke') {
      const h = handlers.get(m.target);
      Promise.resolve()
        .then(() => { if (!h) throw new Error('no such handler'); return h.apply(null, m.args || []); })
        .then((value) => post({ t: 'ret', id: m.id, ok: true, value: value === undefined ? null : value }))
        .catch((err) => post({ t: 'ret', id: m.id, ok: false, error: String((err && err.message) || err) }));
    } else if (m.t === 'init') {
      start(m.code);
    }
  });

  function lock() {
    // 1) everything that can send data out, start code somewhere else, or keep data
    const BLOCK = ['fetch', 'XMLHttpRequest', 'WebSocket', 'EventSource', 'importScripts', 'Worker', 'SharedWorker', 'WebTransport', 'RTCPeerConnection', 'RTCDataChannel',
      'FontFace', 'indexedDB', 'IDBFactory', 'caches', 'CacheStorage', 'BroadcastChannel', 'eval', 'Function'];
    for (const name of BLOCK) {
      let o = self;
      while (o) {
        try {
          if (Object.prototype.hasOwnProperty.call(o, name)) {
            delete o[name];
            if (Object.prototype.hasOwnProperty.call(o, name)) Object.defineProperty(o, name, { value: undefined, writable: false, configurable: false });
          }
        } catch (e) { /* not removable: the rest of the lock still holds */ }
        o = Object.getPrototypeOf(o);
      }
    }
    // 2) no way back to the Function constructors (they could compile code that uses import())
    const dead = { value: undefined, writable: false, configurable: false };
    [FnProto, Object.getPrototypeOf(async function () {}), Object.getPrototypeOf(function* () {}), Object.getPrototypeOf(async function* () {})]
      .forEach((p) => { try { Object.defineProperty(p, 'constructor', dead); } catch (e) { /* already locked */ } });
    // 3) timers must not run strings as code
    for (const name of ['setTimeout', 'setInterval']) {
      const real = self[name].bind(self);
      self[name] = (fn, ...rest) => {
        if (typeof fn !== 'function') throw new TypeError(name + ' needs a function');
        return real(fn, ...rest);
      };
    }
  }

  function start(code) {
    let fn;
    try {
      fn = new Fn('api', '"use strict";\n' + String(code));
    } catch (err) {
      return post({ t: 'err', message: 'Syntax error: ' + (err && err.message), fatal: true });
    }
    lock();
    try {
      Promise.resolve(fn(api)).then(() => post({ t: 'ready' }), (err) => post({ t: 'err', message: String((err && err.message) || err), fatal: true }));
    } catch (err) {
      post({ t: 'err', message: String((err && err.message) || err), fatal: true });
    }
  }

  listen('unhandledrejection', (e) => post({ t: 'err', message: String((e.reason && e.reason.message) || e.reason) }));
  listen('error', (e) => post({ t: 'err', message: String(e.message) }));
  post({ t: 'boot' });
})();
