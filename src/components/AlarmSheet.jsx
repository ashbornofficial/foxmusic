import { useEffect, useState } from 'react';
import { AlarmClock, X, Sun, BellOff, Moon } from 'lucide-react';
import { usePlayer } from '../store.jsx';
import { useAlarm, setAlarm, nextRing, DAYS } from '../lib/alarm';
import { isAndroid } from '../lib/platform';

const FADES = [{ v: 30, l: '30 s' }, { v: 90, l: '1.5 min' }, { v: 180, l: '3 min' }, { v: 300, l: '5 min' }];

const when = (t) => {
  if (!t) return '';
  const d = new Date(t);
  const diff = t - Date.now();
  const h = Math.floor(diff / 3600000), m = Math.floor((diff % 3600000) / 60000);
  return `${d.toLocaleDateString(undefined, { weekday: 'short' })} ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })} · in ${h ? h + ' h ' : ''}${m} min`;
};

/** Wake-up alarm settings + the full-screen "ringing" screen with Snooze and Stop. */
export default function AlarmSheet() {
  return (
    <>
      <Ring />
      <Sheet />
    </>
  );
}

function Ring() {
  const p = usePlayer();
  const [now, setNow] = useState(new Date());
  const snooze = useAlarm().snoozeMin;
  useEffect(() => {
    if (!p.ringing) return undefined;
    const id = setInterval(() => setNow(new Date()), 1000);
    return () => clearInterval(id);
  }, [p.ringing]);
  if (!p.ringing) return null;
  const c = p.current;
  return (
    <div className="alm-ring" role="alertdialog" aria-label="Alarm">
      <i className="alm-sun" />
      <div className="alm-clock">
        <small>Good morning</small>
        <b>{now.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}</b>
        <span>{now.toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</span>
      </div>
      <div className="alm-song"><Sun size={18} /> {c ? c.title : 'Wake-up music'}{c && c.artist ? ' · ' + c.artist : ''}</div>
      <div className="alm-btns">
        <button className="snooze" onClick={p.snoozeAlarm}><Moon size={18} /> Snooze {snooze} min</button>
        <button className="stop" onClick={() => p.stopAlarm(false)}><BellOff size={18} /> Stop</button>
        <button className="keep" onClick={() => p.stopAlarm(true)}>I'm up - keep playing</button>
      </div>
    </div>
  );
}

function Sheet() {
  const p = usePlayer();
  const a = useAlarm();
  const open = p.alarmOpen;
  useEffect(() => {
    if (!open) return undefined;
    const esc = (e) => e.key === 'Escape' && p.setAlarmOpen(false);
    window.addEventListener('keydown', esc);
    return () => window.removeEventListener('keydown', esc);
  }, [open]);
  if (!open) return null;
  const close = () => p.setAlarmOpen(false);
  const toggleDay = (d) => setAlarm({ days: a.days.includes(d) ? a.days.filter((x) => x !== d) : [...a.days, d] });
  const next = nextRing(a);

  return (
    <div className="slp-bg" onClick={close}>
      <div className="slp alm" role="dialog" aria-label="Wake-up alarm" onClick={(e) => e.stopPropagation()}>
        <button className="slp-x" onClick={close} aria-label="Close"><X size={18} /></button>
        <div className="slp-head">
          <span className={'slp-moon' + (a.on ? ' on' : '')}><AlarmClock size={26} /></span>
          <div>
            <h3>Wake-up alarm</h3>
            <p>{a.on && next ? 'Next: ' + when(next) : 'Wake up to your own music.'}</p>
          </div>
        </div>

        <div className="snd-row">
          <div><b>Alarm</b><small>{a.on ? 'On' : 'Off'}</small></div>
          <button className={'tog' + (a.on ? ' on' : '')} role="switch" aria-checked={a.on} aria-label="Alarm on or off" onClick={() => setAlarm({ on: !a.on })} />
        </div>

        <input className="alm-time" type="time" value={a.time} onChange={(e) => e.target.value && setAlarm({ time: e.target.value, on: true })} aria-label="Alarm time" />

        <div className="slp-label">Repeat</div>
        <div className="alm-days">
          {[1, 2, 3, 4, 5, 6, 0].map((d) => (
            <button key={d} className={a.days.includes(d) ? 'on' : ''} onClick={() => toggleDay(d)}>{DAYS[d]}</button>
          ))}
        </div>

        <div className="slp-label">Wake me with</div>
        <div className="alm-src">
          <select value={a.source} onChange={(e) => setAlarm({ source: e.target.value })} aria-label="Alarm music">
            <option value="liked">My liked songs</option>
            <option value="recent">Recently played</option>
            <option value="all">My whole library</option>
            {p.playlists.map((pl) => <option key={pl.id} value={'playlist:' + pl.id}>Playlist: {pl.name}</option>)}
            <option value="auto">YouTube morning songs</option>
          </select>
        </div>

        <div className="slp-label">Volume rises over</div>
        <div className="slp-seg">
          {FADES.map((f) => <button key={f.v} className={a.fadeSec === f.v ? 'on' : ''} onClick={() => setAlarm({ fadeSec: f.v })}>{f.l}</button>)}
        </div>

        <div className="slp-label">Snooze</div>
        <div className="slp-seg">
          {[5, 10, 15, 20].map((m) => <button key={m} className={a.snoozeMin === m ? 'on' : ''} onClick={() => setAlarm({ snoozeMin: m })}>{m} min</button>)}
        </div>

        <p className="slp-hint">
          {isAndroid
            ? 'On Android the alarm can open the app even when it is closed or the screen is locked. Turn the phone volume up.'
            : 'Keep Fox Music open (it can be minimized) - the alarm rings from the app. Turn the PC volume up.'}
        </p>
      </div>
    </div>
  );
}
