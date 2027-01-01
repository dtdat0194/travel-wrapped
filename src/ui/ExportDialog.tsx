import { useEffect, useRef, useState } from 'react';
import { Download, Share2, TriangleAlert } from 'lucide-react';
import { useStore } from '../store/store.ts';
import { STAGE } from '../types.ts';
import { plural, saveBlob, spoken } from './format.ts';
import { Dialog, ICON, Segmented } from './kit.tsx';
import { getPlayer } from './player.ts';
import { useTimeline } from './Transport.tsx';

type Height = 720 | 1080 | 1440 | 2160;
type Phase =
  | { at: 'setup' }
  | { at: 'work'; ratio: number; stage: 'prepare' | 'render' | 'finish'; etaSec?: number }
  | { at: 'done'; blob: Blob; url: string; filename: string; note?: string }
  | { at: 'failed'; why: string };
const STAGES = { prepare: 'Loading map and music', render: 'Rendering frames', finish: 'Packing the video' };

export function ExportDialog({ onClose }: { onClose: () => void }) {
  const trip = useStore((s) => s.trip);
  const routes = useStore((s) => s.routes);
  const { duration } = useTimeline();
  const [height, setHeight] = useState<Height>(1080);
  const [fps, setFps] = useState<30 | 60>(30);
  const [phase, setPhase] = useState<Phase>({ at: 'setup' });
  const ctl = useRef<AbortController>(undefined);
  const { settings, stops } = trip;
  const [w, h] = STAGE[settings.ratio];
  const even = (n: number) => 2 * Math.round(n / 2);
  const px = (n: number) => even((n / Math.min(w, h)) * height);
  const waiting = routes.length < stops.length - 1 || routes.some((r) => !r);
  const songs = stops.filter((s) => s.music).length;
  const sound = !songs ? 'No tracks chosen' : settings.muted || !settings.volume ? 'Muted' : `On, ${plural(songs, 'track')}`;
  const working = phase.at === 'work';

  useEffect(() => { getPlayer()?.pause(); return () => ctl.current?.abort(); }, []);
  const url = phase.at === 'done' ? phase.url : '';
  useEffect(() => () => { if (url) URL.revokeObjectURL(url); }, [url]);
  useEffect(() => {
    if (!working) return;
    const warn = (e: BeforeUnloadEvent) => e.preventDefault();
    let lock: WakeLockSentinel | undefined;
    navigator.wakeLock?.request('screen').then((l) => { lock = l; }).catch(() => {});
    addEventListener('beforeunload', warn);
    return () => { removeEventListener('beforeunload', warn); void lock?.release(); };
  }, [working]);

  const start = async () => {
    const c = (ctl.current = new AbortController());
    setPhase({ at: 'work', ratio: 0, stage: 'prepare' });
    try {
      const { exportVideo } = await import('../engine/export.ts');
      const r = await exportVideo(trip, routes, { height, fps }, {
        signal: c.signal,
        onProgress: (p) => { if (!c.signal.aborted) setPhase({ at: 'work', ...p }); },
      });
      if (!c.signal.aborted) setPhase({ at: 'done', ...r, url: URL.createObjectURL(r.blob) });
    } catch (e) {
      if (c.signal.aborted) return;
      console.error(e);
      setPhase({ at: 'failed', why: navigator.onLine ? (height > 1080 ? 'Your device may not handle this quality. Try 1080p.' : 'Try again at 720p, or open this page in an up-to-date Chrome.') : 'You’re offline, so the map can’t load. Reconnect and try again.' });
    }
  };
  const cancel = () => { ctl.current?.abort(); setPhase({ at: 'setup' }); };

  const file = phase.at === 'done' ? new File([phase.blob], phase.filename, { type: phase.blob.type }) : null;
  const canShare = !!file && !!navigator.canShare?.({ files: [file] });
  const share = () => navigator.share({ files: [file!], title: trip.title }).catch((e: Error) => {
    if (e.name !== 'AbortError') useStore.getState().toast('Sharing didn’t open. Download the video instead.', { tone: 'error' });
  });

  return (
    <Dialog title={phase.at === 'done' ? 'Your video is ready' : 'Export video'} onClose={onClose} locked={working} className="dialog-export" footer={
      phase.at === 'setup' ? <button className="btn btn-primary" disabled={waiting || stops.length < 2} onClick={start}>{stops.length < 2 ? 'Add at least 2 stops' : waiting ? 'Finding roads…' : 'Start export'}</button>
        : phase.at === 'work' ? <button className="btn" onClick={cancel}>Cancel</button>
          : phase.at === 'failed' ? <><button className="btn" onClick={() => setPhase({ at: 'setup' })}>Change quality</button><button className="btn btn-primary" onClick={start}>Try again</button></>
            : <>{canShare && <button className="btn" onClick={share}><Share2 {...ICON} size={16} />Share</button>}
              <button className="btn btn-primary" onClick={() => saveBlob(phase.blob, phase.filename)}><Download {...ICON} size={16} />Download video</button></>
    }>
      {phase.at === 'setup' && (
        <>
          <div className="field"><span>Quality</span>
            <Segmented<Height> label="Quality" value={height} onChange={setHeight}
              options={[{ value: 720, label: '720p' }, { value: 1080, label: '1080p' }, { value: 1440, label: '1440p' }, { value: 2160, label: '4K' }]} /></div>
          <div className="field"><span>Frames per second</span>
            <Segmented<30 | 60> label="Frames per second" value={fps} onChange={setFps} options={[{ value: 30, label: '30' }, { value: 60, label: '60' }]} /></div>
          <dl className="facts">
            <div><dt>Size</dt><dd>{px(w)} × {px(h)} <small>{settings.ratio}</small></dd></div>
            <div><dt>Length</dt><dd>{spoken(duration)}</dd></div>
            <div><dt>Music</dt><dd>{sound}{songs > 0 && settings.muted && <button className="link" onClick={() => useStore.getState().setSettings({ muted: false })}>Turn on</button>}</dd></div>
          </dl>
          {height > 1080 && <p className="hint">{height === 2160 ? '4K' : '1440p'} needs a fast device and takes longer.</p>}
        </>
      )}
      {working && (
        <div className="working">
          <strong>{Math.round(phase.ratio * 100)}<small>%</small></strong>
          <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(phase.ratio * 100)} aria-label="Export progress"><i style={{ transform: `scaleX(${phase.ratio})` }} /></div>
          <p><span>{STAGES[phase.stage]}</span><span>{phase.etaSec !== undefined && phase.etaSec > 1 && `about ${spoken(phase.etaSec)} left`}</span></p>
          <p className="notice"><TriangleAlert {...ICON} size={16} />Keep this tab open and visible until it finishes.</p>
        </div>
      )}
      {phase.at === 'failed' && <div className="failed" role="alert"><b>The video wasn’t exported</b><p>{phase.why}</p></div>}
      {phase.at === 'done' && (
        <>
          <video src={phase.url} controls playsInline loop style={{ aspectRatio: w / h }} />
          <p className="hint">{[phase.note, `${(phase.blob.size / 1e6).toFixed(1).replace('.', ',')} MB`].filter(Boolean).join(' ')}</p>
        </>
      )}
    </Dialog>
  );
}
