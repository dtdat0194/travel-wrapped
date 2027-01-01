import { useEffect, useRef, useState } from 'react';
import { Download, Share2, TriangleAlert } from 'lucide-react';
import { useStore } from '../store/store.ts';
import { STAGE } from '../types.ts';
import { saveBlob, spoken } from './format.ts';
import { Dialog, ICON, Segmented } from './kit.tsx';
import { getPlayer } from './player.ts';
import { useTimeline } from './Transport.tsx';

type Height = 720 | 1080 | 1440 | 2160;
type Phase =
  | { at: 'setup' }
  | { at: 'work'; ratio: number; stage: 'prepare' | 'render' | 'finish'; etaSec?: number }
  | { at: 'done'; blob: Blob; url: string; filename: string; note?: string }
  | { at: 'failed'; why: string };
const STAGES = { prepare: 'Đang tải bản đồ và nhạc', render: 'Đang dựng hình', finish: 'Đang đóng gói video' };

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
  const sound = !songs ? 'Chưa chọn bài nào' : settings.muted || !settings.volume ? 'Đang tắt' : `Có, ${songs} bài`;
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
      setPhase({ at: 'failed', why: navigator.onLine ? (height > 1080 ? 'Máy có thể không đủ sức cho chất lượng này. Hãy thử 1080p.' : 'Hãy thử lại với 720p, hoặc mở trang bằng Chrome bản mới.') : 'Mất kết nối mạng nên không tải được bản đồ. Kết nối lại rồi thử lần nữa.' });
    }
  };
  const cancel = () => { ctl.current?.abort(); setPhase({ at: 'setup' }); };

  const file = phase.at === 'done' ? new File([phase.blob], phase.filename, { type: phase.blob.type }) : null;
  const canShare = !!file && !!navigator.canShare?.({ files: [file] });
  const share = () => navigator.share({ files: [file!], title: trip.title }).catch((e: Error) => {
    if (e.name !== 'AbortError') useStore.getState().toast('Không mở được bảng chia sẻ. Hãy tải video về máy.', { tone: 'error' });
  });

  return (
    <Dialog title={phase.at === 'done' ? 'Video đã xong' : 'Xuất video'} onClose={onClose} locked={working} className="dialog-export" footer={
      phase.at === 'setup' ? <button className="btn btn-primary" disabled={waiting || stops.length < 2} onClick={start}>{stops.length < 2 ? 'Cần ít nhất 2 điểm' : waiting ? 'Đang tìm đường…' : 'Bắt đầu xuất'}</button>
        : phase.at === 'work' ? <button className="btn" onClick={cancel}>Huỷ</button>
          : phase.at === 'failed' ? <><button className="btn" onClick={() => setPhase({ at: 'setup' })}>Đổi chất lượng</button><button className="btn btn-primary" onClick={start}>Thử lại</button></>
            : <>{canShare && <button className="btn" onClick={share}><Share2 {...ICON} size={16} />Chia sẻ</button>}
              <button className="btn btn-primary" onClick={() => saveBlob(phase.blob, phase.filename)}><Download {...ICON} size={16} />Tải video</button></>
    }>
      {phase.at === 'setup' && (
        <>
          <div className="field"><span>Chất lượng</span>
            <Segmented<Height> label="Chất lượng" value={height} onChange={setHeight}
              options={[{ value: 720, label: '720p' }, { value: 1080, label: '1080p' }, { value: 1440, label: '1440p' }, { value: 2160, label: '4K' }]} /></div>
          <div className="field"><span>Khung hình mỗi giây</span>
            <Segmented<30 | 60> label="Khung hình mỗi giây" value={fps} onChange={setFps} options={[{ value: 30, label: '30' }, { value: 60, label: '60' }]} /></div>
          <dl className="facts">
            <div><dt>Kích thước</dt><dd>{px(w)} × {px(h)} <small>{settings.ratio}</small></dd></div>
            <div><dt>Thời lượng</dt><dd>{spoken(duration)}</dd></div>
            <div><dt>Nhạc</dt><dd>{sound}{songs > 0 && settings.muted && <button className="link" onClick={() => useStore.getState().setSettings({ muted: false })}>Bật</button>}</dd></div>
          </dl>
          {height > 1080 && <p className="hint">{height === 2160 ? '4K' : '1440p'} cần máy mạnh và mất nhiều thời gian hơn.</p>}
        </>
      )}
      {working && (
        <div className="working">
          <strong>{Math.round(phase.ratio * 100)}<small>%</small></strong>
          <div className="bar" role="progressbar" aria-valuemin={0} aria-valuemax={100} aria-valuenow={Math.round(phase.ratio * 100)} aria-label="Tiến độ xuất video"><i style={{ transform: `scaleX(${phase.ratio})` }} /></div>
          <p><span>{STAGES[phase.stage]}</span><span>{phase.etaSec !== undefined && phase.etaSec > 1 && `còn khoảng ${spoken(phase.etaSec)}`}</span></p>
          <p className="notice"><TriangleAlert {...ICON} size={16} />Giữ thẻ này mở và hiện trên màn hình đến khi xong.</p>
        </div>
      )}
      {phase.at === 'failed' && <div className="failed" role="alert"><b>Chưa xuất được video</b><p>{phase.why}</p></div>}
      {phase.at === 'done' && (
        <>
          <video src={phase.url} controls playsInline loop style={{ aspectRatio: w / h }} />
          <p className="hint">{[phase.note, `${(phase.blob.size / 1e6).toFixed(1).replace('.', ',')} MB`].filter(Boolean).join(' ')}</p>
        </>
      )}
    </Dialog>
  );
}
