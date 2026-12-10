# Writing a Fox Music plugin

A plugin is **one file**. Install it in *Settings > Plugins* (from a file, or from a link). Three working examples are in
[`plugins/examples`](../plugins/examples): `daily-mixes.js` (a Home row), `artist-counter.js` (events, storage, a button) and
`lrclib-lyrics.js` (a lyrics source that uses the network).

## The file

```js
/*!vm-plugin
{
  "id": "my-plugin",
  "name": "My Plugin",
  "version": "1.0.0",
  "author": "You",
  "description": "What it does, in one sentence.",
  "permissions": ["home"],
  "hosts": []
}
*/
api.home.setShelf({ id: 'a', title: 'Hello', items: [{ title: 'Chill', query: 'chill vibes playlist' }] });
```

Everything after the `*/` is your code. It runs as an `async` function with one argument, `api`, so top-level `await` works.
You can also ship a `.json` file: `{ "id": ..., "name": ..., "permissions": [...], "code": "..." }`.

| Field | Rules |
|---|---|
| `id` | 2-40 characters: lowercase letters, digits, dashes |
| `name` | up to 60 characters |
| `permissions` | any of the list below |
| `hosts` | websites the plugin may call (needs the `network` permission), e.g. `["lrclib.net"]`. Subdomains are included. No IP addresses |
| `apiVersion` | optional, currently `1` |

Limits: code up to 200 KB, 12 plugins installed, no `import` / `import()` (keep everything in one file).

## Permissions

The user sees this list before installing. A call without its permission fails with an error.

| Permission | Lets the plugin |
|---|---|
| `player.read` | read the playing state, and get `track` / `play` events |
| `player.control` | play, pause, toggle, next, prev, seek, set the volume |
| `queue` | play a song now (`player.playTrack`) and add songs to the queue |
| `search` | search YouTube |
| `network` | call the websites in `hosts` over https |
| `storage` | keep small notes (256 KB) that survive restarts |
| `lyrics` | register a lyrics source |
| `home` | put rows on the Home page |
| `commands` | add buttons to Settings > Plugins |

`api.notify(text)` needs no permission (one message per 1.2 seconds).

## The `api`

```js
api.notify(text)

api.player.getState()      // { playing, time, duration, volume, shuffle, repeat, track }          player.read
api.player.on('track', (t) => {})   // t = { id, title, artist, album, duration, kind, videoId } or null   player.read
api.player.on('play',  (playing) => {})                                                       // player.read
api.player.play() / pause() / toggle() / next() / prev()                                      // player.control
api.player.seek(seconds) / setVolume(0..100)                                                  // player.control
api.player.playTrack({ videoId, title, artist, cover, duration })   // plays it now, queue stays   queue
api.queue.add({ videoId, title, artist, cover, duration })                                    // queue

api.search('query')        // -> [{ videoId, title, artist, duration, cover }]                  search
api.http.fetch(url, { method, headers, body })   // -> { status, body (text) }                 network
api.storage.get(key) / set(key, value) / remove(key)                                          // storage

api.lyrics.register({ id, name, run(track) { ... } })   // see below                           lyrics
api.home.setShelf({ id, title, subtitle, items })        // see below                           home
api.commands.register({ id, label, run() { ... } })      // run may return a string to show    commands
```

**Songs** are always YouTube songs identified by `videoId`. Find one with `api.search()`, then pass its fields back.

**Lyrics source.** `run(track)` gets `{ title, artist, album, duration }` and returns
`{ synced: [{ t: seconds, text }] }`, or `{ plain: [line, ...] }`, or `null`. It is asked after the built-in sources have
nothing. It has 9 seconds.

**Home shelf.** `items` (up to 20): `{ title, subtitle, cover, videoId }` plays that song, `{ title, query }` plays the first
YouTube result of the search. Call `setShelf` again with the same `id` to update it, or with empty `items` to hide it.

**`api.http.fetch`** answers with `{ status, body }` as text (cut at 2 MB), https only, only the hosts listed in `hosts`
(checked again on every redirect). No cookies. Allowed request headers: `Accept`, `Accept-Language`, `Content-Type`,
`Authorization`, `X-...`. On Android the browser's CORS rules apply, so only sites that allow it will answer.

## How it is kept in a box (and what that does not promise)

* Each plugin runs in its own Web Worker. Inside it `fetch`, `XMLHttpRequest`, `WebSocket`, `EventSource`, `importScripts`,
  `Worker`, `indexedDB`, `caches`, `FontFace`, `eval` and the `Function` constructors are removed; timers refuse strings.
* The app answers every call only after checking the permission, the host list and the shape of the data. It does not
  trust anything a plugin sends. Songs are rebuilt from the `videoId`, so a plugin cannot start a local file.
* Plugins are limited to 100 calls per second.
* Cover pictures (`cover` in songs and shelf items) may only point at the usual cover-art websites (YouTube, Google, Cover Art
  Archive, Wikimedia) and at the websites in the plugin's own `hosts`. Anything else is dropped, because the app loads those
  pictures itself and an address with data in it would leak that data.

This stops accidents and makes every plugin say what it wants. **It is not a guarantee against deliberately hostile code**:
a plugin can still burn CPU, show misleading text, or send what it can see (the playing song, if it has `player.read`) to
a website it listed. Install plugins only from people you trust.

## Tips

* Write results to the user with `api.notify` or a command's return value; there is no console.
* Handlers that change shared notes should run one after another (see `artist-counter.js`).
* To update a plugin, install the newer file: the same `id` replaces the old one and keeps its on/off switch.
