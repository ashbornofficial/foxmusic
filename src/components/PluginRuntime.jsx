import { useEffect } from 'react';
import { usePlayer } from '../store.jsx';
import { usePlugins } from '../lib/plugins';
import { emit, env, syncPlugins, trackForEvent } from '../lib/pluginHost';

/** Renders nothing. Keeps the plugin workers in step with the installed list and tells them what the player is doing. */
export default function PluginRuntime() {
  const p = usePlayer();
  const snap = usePlugins();
  env.player = p;

  // start / stop plugins when the list or an on/off switch changes
  const sig = snap.plugins.map((x) => x.id + ':' + x.enabled + ':' + (x.sha || x.installedAt)).join('|');
  useEffect(() => { syncPlugins(); }, [sig]);

  useEffect(() => { emit('track', trackForEvent(p.current)); }, [p.current && p.current.id]);
  useEffect(() => { emit('play', !!p.playing); }, [p.playing]);
  return null;
}
