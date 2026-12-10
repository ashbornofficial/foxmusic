import { Puzzle, Play } from 'lucide-react';
import { api } from '../lib/api';
import { usePlayer } from '../store.jsx';
import { usePlugins } from '../lib/plugins';

/** Rows on the Home page that plugins added (api.home.setShelf). Songs play on click; "query" items play the first YouTube result. */
export default function PluginShelves() {
  const p = usePlayer();
  const { shelves, plugins } = usePlugins();
  const live = shelves.filter((s) => s.items.length);
  if (!live.length) return null;

  const asTrack = (it) => ({ id: 'y_' + it.videoId, kind: 'yt', videoId: it.videoId, title: it.title, artist: it.subtitle || 'YouTube', album: 'YouTube', duration: it.duration || 0, cover: it.cover || `https://i.ytimg.com/vi/${it.videoId}/hqdefault.jpg` });

  const play = async (shelf, it) => {
    if (it.videoId) {
      const list = shelf.items.filter((x) => x.videoId).map(asTrack);
      return p.playTrack(asTrack(it), list);
    }
    p.notify(`Loading ${it.title}…`);
    const r = await api.yt.search(it.query);
    if (!r.ok || !r.tracks.length) return p.notify(r.error || 'Nothing found');
    p.playTrack(r.tracks[0], r.tracks);
  };

  return live.map((s) => {
    const owner = plugins.find((x) => x.id === s.pluginId);
    return (
      <section className="block shelf" key={s.pluginId + '/' + s.id}>
        <div className="shelf-head">
          <div>
            <h2><Puzzle size={19} className="accent" /> {s.title}</h2>
            <p>{s.subtitle || (owner ? 'From the plugin ' + owner.name : '')}</p>
          </div>
        </div>
        <div className="stations-row scroller">
          {s.items.map((it, i) => (
            <button key={i} className="plg-card" style={it.cover ? { backgroundImage: `linear-gradient(180deg, rgb(0 0 0 / .05), rgb(0 0 0 / .75)), url("${it.cover}")` } : undefined} onClick={() => play(s, it)}>
              <span><b>{it.title}</b><small>{it.subtitle}</small></span>
              <i><Play size={15} fill="currentColor" /></i>
            </button>
          ))}
        </div>
      </section>
    );
  });
}
