import { MicVocal, PictureInPicture2, Bell, Sun, Moon, Crown } from 'lucide-react';
import { api } from '../lib/api';
import { usePlayer } from '../store.jsx';
import { useProfile } from '../lib/profile';
import SearchBox from './SearchBox.jsx';
import ProfileAvatar from './ProfileAvatar.jsx';

export default function TopBar({ query, setQuery, onSubmit, loading, theme, setTheme, onSettings }) {
  const p = usePlayer();
  const prof = useProfile();

  return (
    <header className="top drag">
      <SearchBox query={query} setQuery={setQuery} onSubmit={onSubmit} loading={loading} />

      <div className="top-actions">
        <button className="round" title="Lyrics (L)" onClick={() => p.setLyricsOpen(true)}><MicVocal size={19} /></button>
        {api.compact.supported && <button className="round" title="Mini player" onClick={() => api.compact.open()}><PictureInPicture2 size={19} /></button>}
        <button className="round" title="Notifications" onClick={() => p.notify("You're all caught up 🎉")}><Bell size={19} /></button>
        <button className="round" title={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>
          {theme === 'dark' ? <Sun size={19} /> : <Moon size={19} />}
        </button>
      </div>

      <button className="user" onClick={onSettings} title="Settings">
        <ProfileAvatar size={38} />
        <span><b>{prof.name.trim() || 'Profile'}</b>{prof.line.trim() ? <small>{prof.star && <Crown size={12} fill="currentColor" />} {prof.line}</small> : null}</span>
      </button>
    </header>
  );
}
