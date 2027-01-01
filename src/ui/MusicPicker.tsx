import { useEffect, useRef, useState, type RefObject } from 'react';
import { Check, Play, Sparkles, Square, Trash2, Upload, X } from 'lucide-react';
import { TRACKS, suggestTrack } from '../audio/library.ts';
import { addUserTrack, removeUserTrack } from '../audio/userTracks.ts';
import { useStore } from '../store/store.ts';
import type { Stop } from '../types.ts';
import { clock } from './format.ts';
import { ICON, Popover } from './kit.tsx';
import { refreshUserTracks, USER_COLOR, useUserTracks } from './music.ts';
import { playPreview, stopPreview } from './player.ts';

interface Item { id: string; name: string; sub: string; color: string; own?: boolean }

export function MusicPicker({ stop, index, anchor, onClose }: { stop: Stop; index: number; anchor: RefObject<HTMLElement | null>; onClose: () => void }) {
  const own = useUserTracks((s) => s.tracks);
  const [playing, setPlaying] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const file = useRef<HTMLInputElement>(null);
  const { updateStop, toast } = useStore.getState();
  const suggested = suggestTrack(stop, index);
  const suggestedName = TRACKS.find((t) => t.id === suggested)?.name;

  useEffect(() => () => stopPreview(), []);

  const pick = (music: string | undefined) => { updateStop(stop.id, { music }); onClose(); };
  const listen = (id: string) => {
    if (playing === id) { stopPreview(); setPlaying(null); return; }
    setPlaying(id);
    playPreview(id, setPlaying);
  };
  const upload = async (f: File | undefined) => {
    if (!f) return;
    setBusy(true);
    try {
      const t = await addUserTrack(f);
      await refreshUserTracks();
      pick(t.id);
    } catch (e) {
      toast(e instanceof Error && e.message ? e.message : 'This file couldn’t be read. Try an mp3.', { tone: 'error' });
      setBusy(false);
    }
  };
  const remove = async (id: string) => {
    if (playing === id) { stopPreview(); setPlaying(null); }
    await removeUserTrack(id);
    await refreshUserTracks();
    for (const s of useStore.getState().trip.stops) if (s.music === id) updateStop(s.id, { music: undefined });
  };

  const row = (t: Item) => (
    <li key={t.id} data-on={stop.music === t.id || undefined}>
      <button className="track-play" aria-label={playing === t.id ? `Stop ${t.name}` : `Preview ${t.name}`} onClick={() => listen(t.id)}>
        {playing === t.id ? <Square size={12} fill="currentColor" strokeWidth={0} aria-hidden /> : <Play size={14} fill="currentColor" strokeWidth={0} aria-hidden />}
      </button>
      <button className="track-pick" aria-pressed={stop.music === t.id} onClick={() => pick(t.id)}>
        <i style={{ background: t.color }} />
        <span className="two"><b>{t.name}</b><small>{t.sub}</small></span>
        {stop.music === t.id && <Check {...ICON} />}
      </button>
      {t.own && <button className="btn-icon" aria-label={`Delete ${t.name} from this browser`} onClick={() => remove(t.id)}><Trash2 {...ICON} size={16} /></button>}
    </li>
  );

  return (
    <Popover anchor={anchor} onClose={onClose} label={`Music for ${stop.name}`} className="pop-music">
      <header className="pop-head">
        <div className="two"><b>Music on arrival in {stop.name}</b><small>Plays until the next stop with music</small></div>
        <button className="btn-icon" aria-label="Close" onClick={onClose}><X {...ICON} /></button>
      </header>
      {suggestedName && suggested !== stop.music && (
        <button className="suggest" data-autofocus onClick={() => pick(suggested)}>
          <Sparkles {...ICON} /><span>Suggested here: <b>{suggestedName}</b></span>
        </button>
      )}
      <div className="tracks">
        {own.length > 0 && <><h3>Your music</h3><ul>{own.map((t) => row({ id: t.id, name: t.name, sub: clock(t.duration), color: USER_COLOR, own: true }))}</ul></>}
        {own.length > 0 && <h3>Built in</h3>}
        <ul>{TRACKS.map((t) => row({ id: t.id, name: t.name, sub: `${t.mood} · ${clock(t.duration)}`, color: t.color }))}</ul>
      </div>
      <footer className="pop-foot">
        <button className="btn" disabled={busy} onClick={() => file.current?.click()}><Upload {...ICON} size={16} />{busy ? 'Reading file…' : 'Upload your music'}</button>
        {stop.music && <button className="btn btn-quiet" onClick={() => pick(undefined)}>Remove music</button>}
        <input ref={file} type="file" accept="audio/*,.mp3,.m4a,.aac,.wav,.ogg,.flac" hidden onChange={(e) => { void upload(e.target.files?.[0]); e.target.value = ''; }} />
      </footer>
    </Popover>
  );
}

