import { CheckCircle2, UploadCloud } from 'lucide-react';
import { usePlayer } from '../store.jsx';

export function Toast() {
  const { toast } = usePlayer();
  if (!toast) return null;
  return (
    <div className="toast" key={toast.id} role="status">
      <CheckCircle2 size={16} /> {toast.msg}
    </div>
  );
}

export function DropOverlay({ show }) {
  if (!show) return null;
  return (
    <div className="drop">
      <div>
        <UploadCloud size={40} />
        <b>Drop music here</b>
        <span>Files or whole folders — MP3, WAV, FLAC, OGG, M4A</span>
      </div>
    </div>
  );
}
