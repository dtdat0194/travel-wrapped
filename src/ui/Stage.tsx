import { useEffect, useRef } from 'react';
import { MapPin, RotateCcw } from 'lucide-react';
import { reversePlace } from '../data/places.ts';
import { sampleTrip } from '../data/sample.ts';
import { useStore } from '../store/store.ts';
import { STAGE } from '../types.ts';
import { ICON } from './kit.tsx';
import { getPlayer, mountPlayer, usePlayback } from './player.ts';

async function addFromMap(p: [number, number]) {
  if (!useStore.getState().mapPick) return;
  const place = await reversePlace(p);
  const s = useStore.getState();
  s.addPlaces([place]);
  s.toast(`Đã thêm ${place.name}`, { action: { label: 'Hoàn tác', run: () => useStore.getState().undo() } });
}

export function Stage() {
  const host = useRef<HTMLDivElement>(null);
  const ratio = useStore((s) => s.trip.settings.ratio);
  const empty = useStore((s) => s.trip.stops.length === 0);
  const mapPick = useStore((s) => s.mapPick);
  const { status, exploring, playing } = usePlayback();
  const [w, h] = STAGE[ratio];

  useEffect(() => {
    let dead = false;
    let cleanup: (() => void) | undefined;
    mountPlayer(host.current!, addFromMap)
      .then((c) => { if (dead) c(); else cleanup = c; })
      .catch((e) => { console.error(e); usePlayback.setState({ status: 'failed' }); });
    let raf = 0;
    const ro = new ResizeObserver(() => { cancelAnimationFrame(raf); raf = requestAnimationFrame(() => getPlayer()?.resize()); });
    ro.observe(host.current!);
    return () => { dead = true; ro.disconnect(); cancelAnimationFrame(raf); cleanup?.(); };
  }, []);

  useEffect(() => { if (mapPick) getPlayer()?.pause(); }, [mapPick]);

  return (
    <section className="stage-area" aria-label="Bản đồ hành trình">
      <div className="stage" data-pick={mapPick || undefined} style={{ '--ar': w / h } as React.CSSProperties}>
        <div ref={host} className="stage-host" />
        {status === 'failed' && (
          <div className="stage-card" role="alert">
            <p>Không mở được bản đồ. Trình duyệt cần bật WebGL.</p>
            <button className="btn" onClick={() => location.reload()}>Tải lại trang</button>
          </div>
        )}
        {mapPick && (
          <div className="stage-bar">
            <MapPin {...ICON} />
            <span>Bấm vào bản đồ để thêm điểm</span>
            <button onClick={() => useStore.getState().setMapPick(false)}>Xong</button>
          </div>
        )}
        {status !== 'failed' && empty && !mapPick && (
          <div className="stage-card stage-empty">
            <p>Nhập nơi đầu tiên bạn đã đến trong năm.</p>
            <button className="btn" onClick={() => useStore.getState().loadSample(sampleTrip())}>Xem hành trình mẫu</button>
          </div>
        )}
        {exploring && !playing && !empty && !mapPick && (
          <button className="btn stage-back" onClick={() => { const p = getPlayer(); p?.seek(p.time); usePlayback.setState({ exploring: false }); }}>
            <RotateCcw {...ICON} size={16} /> Về khung hình
          </button>
        )}
      </div>
    </section>
  );
}
