import { useEffect, useRef, useState } from 'react';
import { PanelRightClose, SlidersHorizontal, Ticket } from 'lucide-react';
import { useStore } from '../store/store.ts';
import { ExportDialog } from './ExportDialog.tsx';
import { ICON, Popover, useMedia } from './kit.tsx';
import { getPlayer, togglePlay } from './player.ts';
import { Stage } from './Stage.tsx';
import { StylePanel } from './StylePanel.tsx';
import { Summary } from './Summary.tsx';
import { Toasts } from './Toasts.tsx';
import { TopBar } from './TopBar.tsx';
import { Transport } from './Transport.tsx';
import { TripPanel } from './TripPanel.tsx';

declare global { interface Window { __tripwrap: { store: typeof useStore; readonly player: ReturnType<typeof getPlayer> } } }
window.__tripwrap = { store: useStore, get player() { return getPlayer(); } };

function useShortcuts() {
  useEffect(() => {
    const on = (e: KeyboardEvent) => {
      const el = e.target as HTMLElement;
      if (e.defaultPrevented || document.querySelector('dialog[open]') || el.closest('.pop')) return;
      if (el.matches('textarea,select,[contenteditable],input:not([type=checkbox]):not([type=range])')) return;
      const s = useStore.getState();
      const mod = e.ctrlKey || e.metaKey;
      const k = e.key.toLowerCase();
      if (mod && k === 'z') { e.preventDefault(); if (e.shiftKey) s.redo(); else s.undo(); return; }
      if (mod && k === 'y') { e.preventDefault(); s.redo(); return; }
      if (mod || e.altKey) return;
      const p = getPlayer();
      if (e.key === ' ') {
        // Space still presses a button that was reached with the keyboard.
        if (el.matches('button:focus-visible,a:focus-visible,input[type=checkbox]:focus-visible')) return;
        e.preventDefault();
        if (!e.repeat) { (document.activeElement as HTMLElement | null)?.blur(); togglePlay(); }
      } else if (k === 'm' && !e.repeat) s.setSettings({ muted: !s.trip.settings.muted });
      else if ((e.key === 'ArrowLeft' || e.key === 'ArrowRight') && !el.matches('input[type=range]') && p) {
        e.preventDefault();
        p.seek(Math.min(p.timeline.duration, Math.max(0, p.time + (e.key === 'ArrowLeft' ? -1 : 1))));
      } else if (e.key === 'Escape' && s.mapPick) s.setMapPick(false);
    };
    addEventListener('keydown', on);
    return () => removeEventListener('keydown', on);
  }, []);
}

const ext = (href: string, text: string) => <a href={href} target="_blank" rel="noreferrer">{text}</a>;
function Credits() {
  const [open, setOpen] = useState(false);
  const ref = useRef<HTMLButtonElement>(null);
  return (
    <>
      <button ref={ref} className="credits" aria-haspopup="dialog" aria-expanded={open} onClick={() => setOpen(!open)}>Nguồn bản đồ</button>
      {open && (
        <Popover anchor={ref} onClose={() => setOpen(false)} label="Nguồn bản đồ" className="pop-credits">
          <ul>
            <li>Dữ liệu bản đồ © {ext('https://www.openstreetmap.org/copyright', 'OpenStreetMap contributors')}</li>
            <li>Bản đồ nền: {ext('https://openfreemap.org', 'OpenFreeMap')}</li>
            <li>Ảnh vệ tinh: {ext('https://s2maps.eu', 'Sentinel-2 cloudless 2024')} by EOX IT Services GmbH, {ext('https://creativecommons.org/licenses/by-nc-sa/4.0/', 'CC BY-NC-SA 4.0')}. Contains modified Copernicus Sentinel data 2024</li>
            <li>Ranh giới quốc gia: {ext('https://www.naturalearthdata.com', 'Natural Earth')}</li>
            <li>Tìm địa điểm: {ext('https://photon.komoot.io', 'Photon')}, {ext('https://nominatim.org', 'Nominatim')}</li>
            <li>Tìm đường: {ext('https://project-osrm.org', 'OSRM')}</li>
          </ul>
        </Popover>
      )}
    </>
  );
}

type Tab = 'trip' | 'style' | 'sum';
const TAB_NAMES: Record<Tab, string> = { trip: 'Hành trình', style: 'Kiểu dáng', sum: 'Tổng kết' };

function Tabs({ tabs, tab, onTab }: { tabs: Tab[]; tab: Tab; onTab: (t: Tab) => void }) {
  return (
    <div className="tabs" role="tablist" onKeyDown={(e) => {
      const d = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0;
      if (!d) return;
      e.preventDefault();
      e.stopPropagation();
      const i = (tabs.indexOf(tab) + d + tabs.length) % tabs.length;
      onTab(tabs[i]);
      (e.currentTarget.children[i] as HTMLElement).focus();
    }}>
      {tabs.map((t) => <button key={t} id={`tab-${t}`} role="tab" aria-selected={t === tab} aria-controls="tab-panel" tabIndex={t === tab ? 0 : -1} onClick={() => onTab(t)}>{TAB_NAMES[t]}</button>)}
    </div>
  );
}

const Panel = ({ tab, onSearchFocus }: { tab: Tab; onSearchFocus?: () => void }) => (
  <div id="tab-panel" role="tabpanel" aria-labelledby={`tab-${tab}`} className={tab === 'trip' ? 'panel' : 'panel scroll'}>
    {tab === 'trip' ? <TripPanel onSearchFocus={onSearchFocus} /> : tab === 'style' ? <StylePanel /> : <Summary />}
  </div>
);

function Wide() {
  const [tab, setTab] = useState<Tab>('style');
  const [open, setOpen] = useState(() => innerWidth >= 1200);
  return (
    <main className="wide" data-side={open || undefined}>
      <aside className="left" aria-label="Các điểm đến"><TripPanel /></aside>
      <div className="centre">
        <Stage />
        <Transport />
        <Credits />
      </div>
      {open ? (
        <aside className="right" aria-label="Kiểu dáng và tổng kết">
          <Tabs tabs={['style', 'sum']} tab={tab} onTab={setTab} />
          <button className="btn-icon side-close" aria-label="Ẩn bảng này" title="Ẩn bảng này" onClick={() => setOpen(false)}><PanelRightClose {...ICON} /></button>
          <Panel tab={tab} />
        </aside>
      ) : (
        <nav className="rail-tabs" aria-label="Mở bảng">
          <button onClick={() => { setTab('style'); setOpen(true); }}><SlidersHorizontal {...ICON} />Kiểu dáng</button>
          <button onClick={() => { setTab('sum'); setOpen(true); }}><Ticket {...ICON} />Tổng kết</button>
        </nav>
      )}
    </main>
  );
}

/** Share of the space under the top bar given to the sheet. The transport always sits above it. */
const SNAPS = [0.16, 0.46, 0.8];

function Narrow() {
  const [tab, setTab] = useState<Tab>('trip');
  const [snap, setSnap] = useState(1);
  const root = useRef<HTMLElement>(null);
  const sheet = useRef<HTMLDivElement>(null);
  const drag = useRef<{ y: number; h: number; moved: boolean } | null>(null);

  const mapPick = useStore((s) => s.mapPick);
  useEffect(() => { if (mapPick) setSnap(0); }, [mapPick]);

  const release = (e: React.PointerEvent) => {
    const d = drag.current;
    drag.current = null;
    if (!d) return;
    delete sheet.current!.dataset.drag;
    sheet.current!.style.height = '';
    if (!d.moved) return;
    const f = (d.h + d.y - e.clientY) / root.current!.clientHeight;
    setSnap(SNAPS.reduce((best, s, i) => (Math.abs(s - f) < Math.abs(SNAPS[best] - f) ? i : best), 0));
  };

  return (
    <main className="narrow" ref={root}>
      <Stage />
      <Transport />
      <div className="sheet" ref={sheet} style={{ '--h': `${SNAPS[snap] * 100}%` } as React.CSSProperties}>
        <div className="sheet-grip"
          onPointerDown={(e) => { drag.current = { y: e.clientY, h: sheet.current!.offsetHeight, moved: false }; }}
          onPointerMove={(e) => {
            const d = drag.current;
            if (!d || (!d.moved && Math.abs(e.clientY - d.y) < 6)) return;
            if (!d.moved) { d.moved = true; e.currentTarget.setPointerCapture(e.pointerId); sheet.current!.dataset.drag = ''; }
            const max = root.current!.clientHeight * SNAPS[2];
            sheet.current!.style.height = `${Math.min(max, Math.max(72, d.h + d.y - e.clientY))}px`;
          }}
          onPointerUp={release} onPointerCancel={release}>
          <button className="grip" aria-label={snap === 2 ? 'Thu nhỏ bảng' : 'Mở rộng bảng'} onClick={() => setSnap(snap === 2 ? 1 : snap + 1)} />
          <Tabs tabs={['trip', 'style', 'sum']} tab={tab} onTab={(t) => { setTab(t); if (snap === 0) setSnap(1); }} />
          <Credits />
        </div>
        <Panel tab={tab} onSearchFocus={() => setSnap(2)} />
      </div>
    </main>
  );
}

export function App() {
  const wide = useMedia('(min-width: 1024px)');
  const [exporting, setExporting] = useState(false);
  const title = useStore((s) => s.trip.title);
  const mapPick = useStore((s) => s.mapPick);
  useShortcuts();
  useEffect(() => { document.title = `${title} · Tripwrap`; }, [title]);
  return (
    <div className="app" data-pick={mapPick || undefined}>
      <TopBar onExport={() => setExporting(true)} />
      {wide ? <Wide /> : <Narrow />}
      {exporting && <ExportDialog onClose={() => setExporting(false)} />}
      <Toasts />
    </div>
  );
}
