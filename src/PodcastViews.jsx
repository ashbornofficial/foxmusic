import { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowLeft, Check, Loader2, Mic2, Pause, Play, Plus, Podcast, Search } from 'lucide-react';
import { usePlayer } from './store.jsx';
import { fmt } from './lib/format';
import { isMobile } from './lib/platform';
import { episodeTrack, isSubscribed, loadShow, markSeen, newestOf, podDone, podProgress, searchPodcasts, subscribeTo, unsubscribe, usePodPositions, useSubs } from './lib/podcasts';

const IDEAS = ['News', 'Comedy', 'Technology', 'Cricket', 'Hindi stories', 'Business', 'Science', 'True crime'];

// shows already read in this session, so opening one twice (or the "new" check) does not download its feed again
const cache = new Map();
async function show(feedUrl) {
  const hit = cache.get(feedUrl);
  if (hit && Date.now() - hit.t < 15 * 60 * 1000) return hit.v;
  const v = await loadShow(feedUrl);
  cache.set(feedUrl, { t: Date.now(), v });
  return v;
}

const Art = ({ src, size = 120, title = '' }) => (src
  ? <img className="pod-art" src={src} alt="" width={size} height={size} loading="lazy" draggable={false} onError={(e) => { e.currentTarget.style.visibility = 'hidden'; }} />
  : <span className="pod-art ph" style={{ width: size, height: size }} aria-label={title}><Mic2 size={Math.round(size * 0.4)} /></span>);

const dateText = (t) => (t ? new Date(t).toLocaleDateString(undefined, { day: 'numeric', month: 'short', year: 'numeric' }) : '');

function ShowCard({ s, fresh, onOpen, onToggle, subscribed }) {
  return (
    <div className="podc" role="button" tabIndex={0} onClick={onOpen} onKeyDown={(e) => { if (e.key === 'Enter' && e.target === e.currentTarget) onOpen(); }} aria-label={`Open ${s.title}`}>
      <div className="podc-art">
        <Art src={s.image} size={200} title={s.title} />
        {fresh && <i className="podc-new">New</i>}
      </div>
      <b title={s.title}>{s.title}</b>
      <small>{s.author || s.genre || ''}</small>
      {onToggle && (
        <button className={'btn sm podc-sub' + (subscribed ? ' on' : '')} onClick={(e) => { e.stopPropagation(); onToggle(); }}>
          {subscribed ? <><Check size={13} /> Subscribed</> : <><Plus size={13} /> Subscribe</>}
        </button>
      )}
    </div>
  );
}

function ShowPage({ feedUrl, onBack }) {
  const p = usePlayer();
  const subs = useSubs();
  usePodPositions(); // re-draw when the place in an episode changes
  const [data, setData] = useState(null);
  const [err, setErr] = useState('');
  const [oldest, setOldest] = useState(false);
  const subscribed = subs.some((s) => s.feedUrl === feedUrl);

  useEffect(() => {
    let alive = true;
    setData(null);
    setErr('');
    show(feedUrl).then((v) => { if (alive) { setData(v); markSeen(feedUrl, newestOf(v)); } }).catch((e) => alive && setErr(e.message || 'Could not load this podcast.'));
    return () => { alive = false; };
  }, [feedUrl]);

  const eps = useMemo(() => (data ? (oldest ? [...data.episodes].reverse() : data.episodes) : []), [data, oldest]);
  const playFrom = (i) => {
    const list = eps.slice(i).map((e) => episodeTrack(data, e));
    p.playTrack(list[0], list);
  };

  if (err) return <div className="lv"><button className="btn sm back" onClick={onBack}><ArrowLeft size={14} /> Podcasts</button><div className="empty-big lv-empty"><Podcast size={40} /><h3>Could not open this podcast</h3><p>{err}</p></div></div>;
  if (!data) return <div className="lv"><button className="btn sm back" onClick={onBack}><ArrowLeft size={14} /> Podcasts</button><div className="empty-note"><Loader2 className="spin" size={18} /> Loading episodes…</div></div>;

  return (
    <div className="lv pod-page">
      <button className="btn sm back" onClick={onBack}><ArrowLeft size={14} /> Podcasts</button>
      <div className="pl-hero">
        <Art src={data.image} size={isMobile ? 120 : 176} title={data.title} />
        <div className="pl-hero-t">
          <span className="kicker">Podcast</span>
          <h2>{data.title}</h2>
          <p>{[data.author, `${data.episodes.length} episodes`].filter(Boolean).join(' · ')}</p>
          {data.description && <p className="pod-desc">{data.description}</p>}
          <div className="pl-hero-btns">
            <button className="btn primary sm" disabled={!eps.length} onClick={() => playFrom(0)}><Play size={14} fill="currentColor" /> {oldest ? 'Play first' : 'Play latest'}</button>
            <button className={'btn sm' + (subscribed ? ' on' : '')} onClick={() => (subscribed ? unsubscribe(feedUrl) : subscribeTo({ ...data, seen: newestOf(data) }))}>
              {subscribed ? <><Check size={14} /> Subscribed</> : <><Plus size={14} /> Subscribe</>}
            </button>
            <button className="btn sm" onClick={() => setOldest(!oldest)}>{oldest ? 'Oldest first' : 'Newest first'}</button>
          </div>
        </div>
      </div>
      <div className="pod-eps">
        {eps.map((e, i) => {
          const t = episodeTrack(data, e);
          const cur = p.current && p.current.id === t.id;
          const prog = podProgress(e.key);
          const done = podDone(e.key);
          return (
            <div key={e.key} className={'pod-ep' + (cur ? ' cur' : '') + (done ? ' done' : '')}>
              <button className="pod-play" aria-label={(cur && p.playing ? 'Pause ' : 'Play ') + e.title} onClick={() => (cur ? p.toggle() : playFrom(i))}>
                {cur && p.loading ? <Loader2 size={18} className="spin" /> : cur && p.playing ? <Pause size={18} fill="currentColor" /> : <Play size={18} fill="currentColor" />}
              </button>
              <div className="pod-ep-t">
                <b title={e.title}>{e.title}</b>
                <small>{[dateText(e.date), e.duration ? fmt(e.duration) : '', done ? 'Played' : ''].filter(Boolean).join(' · ')}</small>
                {e.summary && <p>{e.summary}</p>}
                {prog > 0 && !done && <i className="pod-prog"><u style={{ width: Math.round(prog * 100) + '%' }} /></i>}
              </div>
              <button className="icon-btn" title="Add to queue" aria-label="Add to queue" onClick={() => p.addToQueue(t)}><Plus size={18} /></button>
            </div>
          );
        })}
      </div>
    </div>
  );
}

export function PodcastsView() {
  const subs = useSubs();
  const [q, setQ] = useState('');
  const [results, setResults] = useState(null); // null = not searched
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [open, setOpen] = useState('');
  const [fresh, setFresh] = useState({}); // feedUrl -> true when there is an episode the user has not looked at
  const searchId = useRef(0);

  // look for new episodes of the subscribed shows (four at a time, once in a while)
  useEffect(() => {
    let alive = true;
    const todo = subs.slice(0, 40);
    let i = 0;
    const worker = async () => {
      while (alive && i < todo.length) {
        const s = todo[i++];
        try {
          const v = await show(s.feedUrl);
          if (alive) setFresh((f) => ({ ...f, [s.feedUrl]: !!s.seen && newestOf(v) !== s.seen }));
        } catch { /* offline or the show is gone: no badge */ }
      }
    };
    Promise.all([worker(), worker(), worker(), worker()]);
    return () => { alive = false; };
  }, [subs.length]);

  const run = async (text) => {
    const term = (text ?? q).trim();
    if (!term) { setResults(null); return; }
    setQ(term);
    const id = ++searchId.current;
    setBusy(true);
    setErr('');
    try {
      const r = await searchPodcasts(term);
      if (id === searchId.current) setResults(r);
    } catch (e) {
      if (id === searchId.current) { setResults([]); setErr('Could not search right now. Check your internet connection.'); }
    }
    if (id === searchId.current) setBusy(false);
  };

  if (open) return <ShowPage feedUrl={open} onBack={() => setOpen('')} />;

  return (
    <div className="lv">
      <div className="lv-head">
        <span className="lv-ico" style={{ background: 'linear-gradient(135deg, #a14dff, #ff5e9d)' }}><Podcast size={24} /></span>
        <div className="lv-t"><h2>Podcasts</h2><p>{subs.length ? `${subs.length} show${subs.length === 1 ? '' : 's'}` : 'Find shows and listen anywhere'}</p></div>
      </div>

      <form className="pod-find" onSubmit={(e) => { e.preventDefault(); run(); }}>
        <label className="lv-find">
          <Search size={16} />
          <input value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setResults(null); }} placeholder="Search podcasts" aria-label="Search podcasts" />
        </label>
        <button className="btn primary sm" disabled={busy || !q.trim()}>{busy ? <Loader2 size={14} className="spin" /> : <Search size={14} />} Search</button>
      </form>

      {results === null ? (
        <>
          {subs.length > 0 ? (
            <section>
              <h3 className="pod-h">Your shows</h3>
              <div className="podc-grid">
                {subs.map((s) => <ShowCard key={s.feedUrl} s={s} fresh={fresh[s.feedUrl]} onOpen={() => setOpen(s.feedUrl)} subscribed onToggle={() => unsubscribe(s.feedUrl)} />)}
              </div>
            </section>
          ) : (
            <div className="empty-big lv-empty">
              <Podcast size={40} />
              <h3>No podcasts yet</h3>
              <p>Search for a show, press Subscribe, and its episodes are always one tap away. Where you stop is remembered.</p>
            </div>
          )}
          <section>
            <h3 className="pod-h">Try searching</h3>
            <div className="lv-chips pod-ideas">{IDEAS.map((i) => <button key={i} onClick={() => run(i)}>{i}</button>)}</div>
          </section>
        </>
      ) : (
        <section>
          <h3 className="pod-h">{busy ? 'Searching…' : `${results.length} show${results.length === 1 ? '' : 's'} for “${q}”`}</h3>
          {err && <p className="ctheme-msg bad">{err}</p>}
          {!busy && !err && results.length === 0 && <div className="empty-note">No podcasts found. Try another word.</div>}
          <div className="podc-grid">
            {results.map((s) => <ShowCard key={s.feedUrl} s={s} onOpen={() => setOpen(s.feedUrl)} subscribed={isSubscribed(s.feedUrl)} onToggle={() => (isSubscribed(s.feedUrl) ? unsubscribe(s.feedUrl) : subscribeTo(s))} />)}
          </div>
        </section>
      )}
    </div>
  );
}
