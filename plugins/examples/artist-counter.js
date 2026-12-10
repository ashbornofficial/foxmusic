/*!vm-plugin
{
  "id": "artist-counter",
  "name": "Artist Counter",
  "version": "1.0.0",
  "author": "Fox Music",
  "description": "Counts which artists you play and adds a button that shows your top three.",
  "permissions": ["player.read", "storage", "commands"]
}
*/
// Shows events (player.read), notes kept on this device (storage) and a button in Settings > Plugins (commands).
let queue = Promise.resolve(); // one update at a time, so quick changes never overwrite each other
api.player.on('track', (t) => {
  if (!t || !t.artist || t.artist === 'YouTube') return;
  queue = queue.then(async () => {
    const counts = (await api.storage.get('artists')) || {};
    counts[t.artist] = (counts[t.artist] || 0) + 1;
    await api.storage.set('artists', counts);
  });
});

api.commands.register({
  id: 'top',
  label: 'Show my top artists',
  run: async () => {
    const counts = (await api.storage.get('artists')) || {};
    const top = Object.entries(counts).sort((a, b) => b[1] - a[1]).slice(0, 3);
    return top.length ? 'Top: ' + top.map(([name, n]) => name + ' (' + n + ')').join(', ') : 'Nothing counted yet. Play some songs first.';
  },
});
