import { create } from 'zustand';
import type { Player } from '../engine/player.ts';
import { MusicMixer } from '../audio/mixer.ts';
import { useStore } from '../store/store.ts';

/** What the stage is doing, reduced to what the interface needs to re-render for. */
interface Playback {
  status: 'loading' | 'ready' | 'failed';
  playing: boolean;
  exploring: boolean;
  stop: number; // -1 when not standing at a stop
  leg: number; // -1 when not travelling
}
export const usePlayback = create<Playback>()(() => ({ status: 'loading', playing: false, exploring: false, stop: -1, leg: -1 }));

let player: Player | null = null;
export const getPlayer = () => player;

const timeListeners = new Set<(t: number) => void>();
/** High-frequency time updates, kept out of React. */
export const onTime = (fn: (t: number) => void) => {
  timeListeners.add(fn);
  return () => { timeListeners.delete(fn); };
};

function track(t: number) {
  const segments = player?.timeline.segments ?? [];
  let stop = -1;
  let leg = -1;
  for (const s of segments) {
    if (t < s.start) break;
    if (t <= s.end) {
      stop = s.kind === 'hold' ? s.stop : -1;
      leg = s.kind === 'leg' ? s.leg : -1;
    }
  }
  const p = usePlayback.getState();
  if (p.stop !== stop || p.leg !== leg) usePlayback.setState({ stop, leg });
  timeListeners.forEach((fn) => fn(t));
}

export async function mountPlayer(container: HTMLElement, onMapClick: (p: [number, number]) => void) {
  usePlayback.setState({ status: 'loading' });
  const { Player } = await import('../engine/player.ts');
  if (!container.isConnected) return () => {};
  const p = new Player(container);
  player = p;
  const push = () => {
    const { trip, routes } = useStore.getState();
    p.setData(trip, routes);
    track(p.time);
  };
  const off = [
    p.on('time', track),
    p.on('state', (playing: boolean) => usePlayback.setState({ playing })),
    p.on('explore', (on: unknown) => usePlayback.setState({ exploring: on !== false })),
    p.on('mapclick', onMapClick),
    useStore.subscribe((s, prev) => { if (s.trip !== prev.trip || s.routes !== prev.routes) push(); }),
  ];
  push();
  usePlayback.setState({ status: 'ready' });
  return () => {
    off.forEach((f) => f());
    p.destroy();
    if (player === p) player = null;
  };
}

export function togglePlay() {
  if (!player || !useStore.getState().trip.stops.length) return;
  stopPreview();
  if (!player.playing && player.time >= player.timeline.duration - 0.05) player.seek(0);
  player.toggle();
}

/* One mixer just for listening to tracks in the picker. */
let previewMixer: MusicMixer | null = null;
/** Called straight from a tap so phones allow the sound. `onChange` gets null when the track ends. */
export function playPreview(id: string, onChange: (id: string | null) => void) {
  player?.pause();
  previewMixer ??= new MusicMixer();
  previewMixer.onPreviewChange = onChange;
  previewMixer.preview(id);
}
export const stopPreview = () => previewMixer?.stopPreview();
