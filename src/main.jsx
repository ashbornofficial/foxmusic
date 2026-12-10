import { createRoot } from 'react-dom/client';
import { PlayerProvider } from './store.jsx';
import App from './App.jsx';
import PluginRuntime from './components/PluginRuntime.jsx';
import './base.css';
import './app.css';
import './glass.css';

createRoot(document.getElementById('root')).render(
  <PlayerProvider>
    <App />
    <PluginRuntime />
  </PlayerProvider>
);

