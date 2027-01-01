import { useRef, useState } from 'react';
import { Check, ChevronDown, Copy, FileDown, FileUp, Plus, Redo2, Trash2, Undo2, Video } from 'lucide-react';
import { useStore } from '../store/store.ts';
import type { Trip } from '../types.ts';
import { saveTripFile } from './format.ts';
import { Dialog, ICON, Popover } from './kit.tsx';

const Mark = () => (
  <span className="wordmark" role="img" aria-label="Tripwrap">
    <svg viewBox="0 0 28 28" aria-hidden><rect width="28" height="28" rx="6" fill="#FFC800" /><g fill="none" stroke="#14171A" strokeWidth="3.2"><path d="M8.5 21.5V15a5 5 0 0 1 5-5h7" /><path d="m16 5 5 5-5 5" /></g></svg>
    <span aria-hidden>Tripwrap</span>
  </span>
);

function TripsMenu() {
  const trips = useStore((s) => s.trips);
  const trip = useStore((s) => s.trip);
  const [open, setOpen] = useState(false);
  const [doomed, setDoomed] = useState<Trip | null>(null);
  const anchor = useRef<HTMLButtonElement>(null);
  const file = useRef<HTMLInputElement>(null);
  const s = useStore.getState();
  const act = (fn: () => void) => () => { setOpen(false); fn(); };

  const read = async (f: File | undefined) => {
    if (!f) return;
    let ok = false;
    try { ok = f.size < 20e6 && s.importTrip(JSON.parse(await f.text())); } catch { /* not JSON */ }
    s.toast(ok ? 'Đã mở hành trình từ tệp' : 'Tệp này không phải hành trình Tripwrap. Hãy chọn tệp .json đã tải từ đây.', ok ? undefined : { tone: 'error' });
  };

  return (
    <>
      <button ref={anchor} className="btn-icon" aria-label="Các hành trình" title="Các hành trình" aria-haspopup="menu" aria-expanded={open} onClick={() => setOpen(!open)}><ChevronDown {...ICON} /></button>
      {open && (
        <Popover anchor={anchor} onClose={() => setOpen(false)} label="Các hành trình" className="pop-menu pop-trips" align="start">
          <ul>
            {trips.map((t) => (
              <li key={t.id} data-on={t.id === trip.id || undefined}>
                <button onClick={act(() => { if (t.id !== trip.id) s.openTrip(t.id); })}>
                  <span className="two"><b>{t.title}</b><small>{t.year} · {t.stops.length} điểm</small></span>{t.id === trip.id && <Check {...ICON} size={16} />}
                </button>
                <button className="btn-icon" aria-label={`Xoá ${t.title}`} onClick={act(() => setDoomed(t))}><Trash2 {...ICON} size={16} /></button>
              </li>
            ))}
          </ul>
          <hr />
          <button onClick={act(s.newTrip)}><Plus {...ICON} size={16} />Hành trình mới</button>
          <button onClick={act(s.duplicateTrip)}><Copy {...ICON} size={16} />Nhân bản hành trình này</button>
          <hr />
          <button onClick={act(() => saveTripFile(trip))}><FileDown {...ICON} size={16} />Tải tệp hành trình</button>
          <button onClick={act(() => file.current?.click())}><FileUp {...ICON} size={16} />Mở tệp hành trình</button>
        </Popover>
      )}
      <input ref={file} type="file" accept="application/json,.json" hidden onChange={(e) => { void read(e.target.files?.[0]); e.target.value = ''; }} />
      {doomed && (
        <Dialog title="Xoá hành trình?" onClose={() => setDoomed(null)} className="dialog-small" footer={<>
          <button className="btn" onClick={() => setDoomed(null)}>Giữ lại</button>
          <button className="btn btn-danger" onClick={() => { s.deleteTrip(doomed.id); setDoomed(null); }}>Xoá hành trình</button>
        </>}>
          <p>“{doomed.title}” có {doomed.stops.length} điểm. Xoá rồi sẽ không lấy lại được.</p>
        </Dialog>
      )}
    </>
  );
}

export function TopBar({ onExport }: { onExport: () => void }) {
  const title = useStore((s) => s.trip.title);
  const year = useStore((s) => s.trip.year);
  const id = useStore((s) => s.trip.id);
  const canUndo = useStore((s) => s.past.length > 0);
  const canRedo = useStore((s) => s.future.length > 0);
  const ready = useStore((s) => s.trip.stops.length > 1);
  const { setTrip, undo, redo } = useStore.getState();
  const blurOnEnter = (e: React.KeyboardEvent<HTMLInputElement>) => { if (e.key === 'Enter' || e.key === 'Escape') e.currentTarget.blur(); };

  return (
    <header className="topbar">
      <Mark />
      <div className="trip-id">
        <input key={`${id}-${year}`} className="year" defaultValue={year} inputMode="numeric" maxLength={4} aria-label="Năm" onKeyDown={blurOnEnter} onFocus={(e) => e.target.select()}
          onBlur={(e) => { const y = Number(e.target.value); if (Number.isInteger(y) && y >= 1900 && y <= 2200) { if (y !== year) setTrip({ year: y }); } else e.target.value = String(year); }} />
        <span className="title" data-value={title || ' '}>
          <input value={title} maxLength={120} size={1} aria-label="Tên hành trình" title={title} onKeyDown={blurOnEnter} onChange={(e) => setTrip({ title: e.target.value })}
            onBlur={(e) => { if (!e.target.value.trim()) setTrip({ title: 'Hành trình của tôi' }); }} />
        </span>
        <TripsMenu />
      </div>
      <div className="top-actions">
        <button className="btn-icon" disabled={!canUndo} onClick={undo} aria-label="Hoàn tác" title="Hoàn tác (Ctrl+Z)"><Undo2 {...ICON} /></button>
        <button className="btn-icon redo" disabled={!canRedo} onClick={redo} aria-label="Làm lại" title="Làm lại (Ctrl+Shift+Z)"><Redo2 {...ICON} /></button>
        <button className="btn btn-primary" disabled={!ready} onClick={onExport} aria-label="Xuất video"><Video {...ICON} /><span>Xuất<i> video</i></span></button>
      </div>
    </header>
  );
}
