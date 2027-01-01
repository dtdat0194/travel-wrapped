import { memo, useEffect, useMemo, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, CalendarDays, Ellipsis, GripVertical, Music, Pencil, Plus, RotateCcw, Trash2 } from 'lucide-react';
import { countryName } from '../data/places.ts';
import { useStore } from '../store/store.ts';
import type { Route, Stop, Unit } from '../types.ts';
import { legColors, ROUTE_COLORS } from '../engine/colors.ts';
import { Colors } from './Colors.tsx';
import { distance, shortDate } from './format.ts';
import { Flag, ICON, ModeIcon, Popover, Segmented } from './kit.tsx';
import { musicSpans, trackColor, useTrack } from './music.ts';
import { MusicPicker } from './MusicPicker.tsx';
import { getPlayer, usePlayback } from './player.ts';

/** Must match .stop + .leg heights in trip.css. */
const ROW = 104;

interface RowProps {
  stop: Stop; index: number; last: boolean; nextName?: string; route?: Route; unit: Unit;
  railIn?: string; railOut?: string; inserting: boolean;
  /** Color of the line to the next stop, when every route has its own. */
  color?: string;
  onGrab: (e: React.PointerEvent, index: number) => void;
}

const StopRow = memo(function StopRow({ stop, index, last, nextName, route, unit, railIn, railOut, inserting, color, onGrab }: RowProps) {
  const here = usePlayback((s) => s.stop === index);
  const going = usePlayback((s) => s.leg === index);
  const [editing, setEditing] = useState(false);
  const [panel, setPanel] = useState<'menu' | 'music' | 'color' | null>(null);
  const more = useRef<HTMLButtonElement>(null);
  const note = useRef<HTMLButtonElement>(null);
  const ink = useRef<HTMLButtonElement>(null);
  const date = useRef<HTMLInputElement>(null);
  const track = useTrack(stop.music);
  const { updateStop, removeStop, moveStop, setMode, setInsertAt } = useStore.getState();
  const close = () => setPanel(null);
  const focus = () => getPlayer()?.focusStop(index);
  const pickDate = () => { close(); setTimeout(() => { try { date.current?.showPicker(); } catch { date.current?.focus(); } }); };
  const rename = (value: string) => {
    setEditing(false);
    const name = value.trim().slice(0, 160);
    if (name && name !== stop.name) updateStop(stop.id, { name });
  };

  return (
    <li className="row" data-index={index} data-here={here || undefined} data-going={going || undefined} data-last={last || undefined}>
      {railIn && <i className="rail rail-in" style={{ background: trackColor(railIn) }} />}
      {railOut && <i className="rail rail-out" data-start={stop.music ? '' : undefined} style={{ background: trackColor(railOut) }} />}
      <div className="stop" onClick={(e) => { const t = e.target as HTMLElement; if (e.currentTarget.contains(t) && !t.closest('button,input,.grab')) focus(); }}>
        <span className="grab" onPointerDown={(e) => onGrab(e, index)} title="Drag to reorder">
          <GripVertical size={14} strokeWidth={1.75} aria-hidden />
          <button className="plate" aria-label={`Go to stop ${index + 1}: ${stop.name}`} onClick={focus}>{index + 1}</button>
        </span>
        <div className="stop-text">
          {editing ? (
            <input className="rename" defaultValue={stop.name} autoFocus aria-label="Stop name" maxLength={160} onFocus={(e) => e.target.select()}
              onBlur={(e) => rename(e.target.value)}
              onKeyDown={(e) => {
                if (e.nativeEvent.isComposing) return;
                if (e.key === 'Enter') rename(e.currentTarget.value);
                if (e.key === 'Escape') { e.stopPropagation(); setEditing(false); }
              }} />
          ) : <button className="name" title={`${stop.name} (click to rename)`} onClick={() => setEditing(true)}>{stop.name}</button>}
          <div className="sub">
            <Flag iso={stop.country} />
            <span>{stop.country ? countryName(stop.country) : 'At sea'}</span>
            <button className="date" data-set={stop.date ? '' : undefined} onClick={pickDate}>{stop.date ? shortDate(stop.date) : 'Add date'}</button>
            <input ref={date} type="date" className="date-input" tabIndex={-1} aria-label={`Arrival date for ${stop.name}`} value={stop.date ?? ''}
              onChange={(e) => updateStop(stop.id, { date: e.target.value || undefined })} />
          </div>
        </div>
        <button ref={note} className="note" data-on={track ? '' : undefined} data-missing={track?.missing || undefined} aria-haspopup="dialog" aria-expanded={panel === 'music'}
          title={track ? `Music: ${track.name}` : 'Add music'} aria-label={track ? `Music at ${stop.name}: ${track.name}` : `Add music for ${stop.name}`}
          onClick={() => setPanel(panel === 'music' ? null : 'music')}>
          <Music {...ICON} size={16} />{track && <span>{track.name}</span>}
        </button>
        <button ref={more} className="btn-icon more" aria-label={`Options for ${stop.name}`} aria-haspopup="menu" aria-expanded={panel === 'menu'} onClick={() => setPanel(panel === 'menu' ? null : 'menu')}>
          <Ellipsis {...ICON} />
        </button>
        {panel === 'menu' && (
          <Popover anchor={more} onClose={close} label={`Options for ${stop.name}`} className="pop-menu">
            <button onClick={() => { close(); setEditing(true); }}><Pencil {...ICON} size={16} />Rename</button>
            <button onClick={pickDate}><CalendarDays {...ICON} size={16} />{stop.date ? 'Change date' : 'Add date'}</button>
            {stop.date && <button onClick={() => { close(); updateStop(stop.id, { date: undefined }); }}><CalendarDays {...ICON} size={16} />Remove date</button>}
            <button disabled={index === 0} onClick={() => moveStop(index, index - 1)}><ArrowUp {...ICON} size={16} />Move up</button>
            <button disabled={last} onClick={() => moveStop(index, index + 1)}><ArrowDown {...ICON} size={16} />Move down</button>
            <hr />
            <button className="danger" onClick={() => { close(); removeStop(stop.id); }}><Trash2 {...ICON} size={16} />Delete stop</button>
          </Popover>
        )}
        {panel === 'music' && <MusicPicker stop={stop} index={index} anchor={note} onClose={close} />}
      </div>
      {!last && (
        <div className="leg" data-insert={inserting || undefined}>
          <span className="leg-line" style={color ? { background: color } : undefined} />
          <button className="insert" aria-pressed={inserting} aria-label={`Insert a stop between ${stop.name} and ${nextName}`} title="Insert a stop here" onClick={() => setInsertAt(inserting ? null : index + 1)}>
            <Plus size={14} strokeWidth={2.25} aria-hidden />
          </button>
          {inserting ? <span className="leg-here">New stop goes here</span> : (
            <>
              <Segmented className="seg-mode" label={`From ${stop.name} to ${nextName}`} value={stop.modeToNext} onChange={(m) => setMode(index, m)}
                options={[{ value: 'flight', label: <ModeIcon mode="flight" />, title: 'Flight' }, { value: 'car', label: <ModeIcon mode="car" />, title: 'Car' }]} />
              {color && (
                <button ref={ink} className="ink" style={{ '--c': color } as React.CSSProperties} title="Route color" aria-label={`Route color, ${stop.name} to ${nextName}`}
                  aria-haspopup="dialog" aria-expanded={panel === 'color'} onClick={() => setPanel(panel === 'color' ? null : 'color')} />
              )}
              {color && panel === 'color' && (
                <Popover anchor={ink} onClose={close} label="Route color" className="pop-ink">
                  <h4>{stop.name} to {nextName}</h4>
                  <Colors label="Route color" value={color} options={ROUTE_COLORS} onChange={(lineColor) => updateStop(stop.id, { lineColor })} />
                  {stop.lineColor && <button className="btn" onClick={() => updateStop(stop.id, { lineColor: undefined })}><RotateCcw {...ICON} size={16} />Automatic color</button>}
                </Popover>
              )}
              <span className="leg-km">{route ? distance(route.km, unit) : <span className="loading" role="status" aria-label="Finding the road" />}</span>
              {route?.direct && stop.modeToNext === 'car' && <small className="leg-note" title="No road found, drawn as a straight line">No road found, drawn as a straight line</small>}
            </>
          )}
        </div>
      )}
    </li>
  );
});

/** Scrolls only the list: scrollIntoView would also push the phone sheet's own handle out of view. */
function reveal(el: Element | null | undefined, smooth = false) {
  const box = el?.closest('.scroll');
  if (!el || !box) return;
  const r = el.getBoundingClientRect();
  const b = box.getBoundingClientRect();
  const by = r.top < b.top ? r.top - b.top : r.bottom > b.bottom ? Math.min(r.bottom - b.bottom, r.top - b.top) : 0;
  if (by) box.scrollBy({ top: by, behavior: smooth && !matchMedia('(prefers-reduced-motion: reduce)').matches ? 'smooth' : 'auto' });
}

export function StopList() {
  const stops = useStore((s) => s.trip.stops);
  const routes = useStore((s) => s.routes);
  const insertAt = useStore((s) => s.insertAt);
  const list = useRef<HTMLOListElement>(null);
  const settings = useStore((s) => s.trip.settings);
  const colors = useMemo(() => (settings.routeColors ? legColors(stops, settings) : []), [stops, settings]);
  const spans = useMemo(() => musicSpans(stops), [stops]);
  const count = useRef(stops.length);

  // Newly added stops scroll into view; removals leave the list where it is.
  useEffect(() => {
    if (stops.length > count.current) {
      const fresh = useStore.getState().past.at(-1)?.stops;
      const at = fresh ? stops.findIndex((s, i) => s.id !== fresh[i]?.id) : stops.length - 1;
      reveal(list.current?.children[at < 0 ? stops.length - 1 : at]);
    }
    count.current = stops.length;
  }, [stops]);

  // Follow the trip while it plays, unless the pointer is busy in the list.
  useEffect(() => usePlayback.subscribe((s, prev) => {
    const i = s.stop >= 0 ? s.stop : s.leg;
    if (!s.playing || i < 0 || (s.stop === prev.stop && s.leg === prev.leg) || list.current?.matches(':hover')) return;
    reveal(list.current?.children[i], true);
  }), []);

  /** Drag works on the DOM directly, so a 500-stop list never re-renders mid-gesture. */
  const grab = useRef((e: React.PointerEvent, from: number) => {
    if (e.button !== 0) return;
    const ol = list.current!;
    const scroller = ol.closest<HTMLElement>('.scroll')!;
    const rows = [...ol.children] as HTMLElement[];
    const row = rows[from];
    const handle = e.currentTarget as HTMLElement;
    const startY = e.clientY;
    const startScroll = scroller.scrollTop;
    let y = startY;
    let to = from;
    let active = false;
    let raf = 0;

    const draw = () => {
      const dy = y - startY + scroller.scrollTop - startScroll;
      row.style.transform = `translateY(${Math.min((rows.length - 1 - from) * ROW, Math.max(-from * ROW, dy))}px)`;
      const next = Math.min(rows.length - 1, Math.max(0, from + Math.round(dy / ROW)));
      if (next === to) return;
      for (let i = Math.min(from, to, next); i <= Math.max(from, to, next); i++) {
        if (i === from) continue;
        const shift = i > from && i <= next ? -ROW : i < from && i >= next ? ROW : 0;
        rows[i].style.transform = shift ? `translateY(${shift}px)` : '';
      }
      to = next;
    };
    const edge = () => {
      const r = scroller.getBoundingClientRect();
      const d = y < r.top + 48 ? y - r.top - 48 : y > r.bottom - 48 ? y - r.bottom + 48 : 0;
      if (d) { scroller.scrollTop += d * 0.25; draw(); }
      raf = requestAnimationFrame(edge);
    };
    const move = (m: PointerEvent) => {
      if (m.pointerId !== e.pointerId) return;
      y = m.clientY;
      if (!active) {
        if (Math.abs(y - startY) < 5) return;
        active = true;
        handle.setPointerCapture(e.pointerId);
        ol.dataset.dragging = '';
        row.dataset.dragged = '';
        raf = requestAnimationFrame(edge);
      }
      draw();
    };
    const end = (m: Event) => {
      removeEventListener('pointermove', move);
      removeEventListener('pointerup', end);
      removeEventListener('pointercancel', end);
      cancelAnimationFrame(raf);
      if (!active) return;
      delete ol.dataset.dragging;
      delete row.dataset.dragged;
      rows.forEach((r) => { r.style.transform = ''; });
      if (m.type === 'pointerup') {
        // Swallow only the click that this release may produce, never a later one.
        const swallow = (c: Event) => { c.stopPropagation(); c.preventDefault(); };
        addEventListener('click', swallow, { capture: true, once: true });
        setTimeout(() => removeEventListener('click', swallow, { capture: true }), 30);
        useStore.getState().moveStop(from, to);
      }
    };
    addEventListener('pointermove', move);
    addEventListener('pointerup', end);
    addEventListener('pointercancel', end);
  }).current;

  return (
    <ol className="stops" ref={list}>
      {stops.map((s, i) => (
        <StopRow key={s.id} stop={s} index={i} last={i === stops.length - 1} nextName={stops[i + 1]?.name} route={routes[i]} unit={settings.unit} color={colors[i]}
          railIn={i > 0 ? spans[i - 1] : undefined} railOut={spans[i]} inserting={insertAt === i + 1 && i < stops.length - 1} onGrab={grab} />
      ))}
    </ol>
  );
}
