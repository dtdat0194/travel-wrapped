import { useEffect, useMemo, useRef, useState } from 'react';
import { Pause, Play, Volume1, Volume2, VolumeX } from 'lucide-react';
import { legColors } from '../engine/colors.ts';
import { buildTimeline } from '../engine/timeline.ts';
import { useStore } from '../store/store.ts';
import type { Timeline, Trip } from '../types.ts';
import { clock } from './format.ts';
import { ICON, Slider } from './kit.tsx';
import { getPlayer, onTime, togglePlay, usePlayback } from './player.ts';

export function useTimeline(): Timeline {
  const trip = useStore((s) => s.trip);
  const routes = useStore((s) => s.routes);
  return useMemo(() => buildTimeline(trip, routes), [trip, routes]);
}

const momentLabel = (trip: Trip, tl: Timeline, t: number) => {
  const s = tl.segments.find((x) => t <= x.end) ?? tl.segments.at(-1);
  if (!s) return '';
  if (s.kind === 'hold') return trip.stops[s.stop]?.name ?? '';
  if (s.kind === 'leg') return `${trip.stops[s.leg]?.name} → ${trip.stops[s.leg + 1]?.name}`;
  return s.kind === 'intro' ? 'Intro' : 'Summary';
};

function Sound() {
  const { muted, volume } = useStore((s) => s.trip.settings);
  const set = useStore((s) => s.setSettings);
  const [open, setOpen] = useState(false);
  const root = useRef<HTMLDivElement>(null);
  const hold = useRef<ReturnType<typeof setTimeout>>(undefined);
  const held = useRef(false);
  const off = muted || volume === 0;
  const Icon = off ? VolumeX : volume < 0.5 ? Volume1 : Volume2;

  useEffect(() => {
    if (!open) return;
    const close = (e: Event) => { if (!root.current?.contains(e.target as Node)) setOpen(false); };
    document.addEventListener('pointerdown', close);
    return () => document.removeEventListener('pointerdown', close);
  }, [open]);

  return (
    <div className="sound" ref={root}
      onPointerEnter={(e) => { if (e.pointerType === 'mouse') setOpen(true); }}
      onPointerLeave={(e) => { if (e.pointerType === 'mouse') setOpen(false); }}>
      <button className="btn-sound" aria-pressed={off} title={off ? 'Unmute music (M)' : 'Mute music (M)'} aria-label={off ? 'Unmute music' : 'Mute music'}
        onPointerDown={(e) => { held.current = false; if (e.pointerType !== 'mouse') hold.current = setTimeout(() => { held.current = true; setOpen(true); }, 420); }}
        onPointerUp={() => clearTimeout(hold.current)} onPointerCancel={() => clearTimeout(hold.current)}
        onContextMenu={(e) => { if (held.current) e.preventDefault(); }}
        onClick={() => { if (!held.current) set(off ? { muted: false, volume: volume || 0.8 } : { muted: true }); }}>
        <Icon {...ICON} size={20} />
      </button>
      <div className="volume" data-open={open || undefined}>
        <Slider label="Volume" min={0} max={1} step={0.05} value={muted ? 0 : volume} show={`${Math.round((muted ? 0 : volume) * 100)}%`}
          onChange={(v) => set({ volume: v, muted: v === 0 })} />
      </div>
    </div>
  );
}

export function Transport() {
  const trip = useStore((s) => s.trip);
  const playing = usePlayback((s) => s.playing);
  const tl = useTimeline();
  const bar = useRef<HTMLDivElement>(null);
  const now = useRef<HTMLSpanElement>(null);
  const tip = useRef<HTMLDivElement>(null);
  const resume = useRef(false);
  const dragging = useRef(false);
  const [width, setWidth] = useState(600);
  useEffect(() => {
    const ro = new ResizeObserver(([e]) => setWidth(Math.round(e.contentRect.width)));
    ro.observe(bar.current!);
    return () => ro.disconnect();
  }, []);
  const live = useRef({ tl, trip });
  live.current = { tl, trip };
  const empty = trip.stops.length === 0;
  const total = tl.duration || 1;
  const colors = useMemo(() => (trip.settings.routeColors ? legColors(trip.stops, trip.settings) : []), [trip.stops, trip.settings]);

  useEffect(() => {
    const show = (t: number) => {
      const { tl: l, trip: tr } = live.current;
      const at = Math.min(t, l.duration);
      bar.current?.style.setProperty('--t', String(l.duration ? at / l.duration : 0));
      bar.current?.setAttribute('aria-valuenow', at.toFixed(1));
      bar.current?.setAttribute('aria-valuetext', `${clock(at)}, ${momentLabel(tr, l, at)}`);
      if (now.current) now.current.textContent = clock(at);
    };
    show(getPlayer()?.time ?? 0);
    return onTime(show);
  }, [tl]);

  const ratioAt = (x: number) => {
    const r = bar.current!.getBoundingClientRect();
    return Math.min(1, Math.max(0, (x - r.left) / r.width));
  };
  const hover = (x: number) => {
    const r = ratioAt(x);
    const el = tip.current!;
    el.textContent = `${momentLabel(trip, tl, r * tl.duration)}  ${clock(r * tl.duration)}`;
    const w = bar.current!.offsetWidth;
    const half = el.offsetWidth / 2;
    el.style.transform = `translateX(${Math.min(w - half, Math.max(half, r * w)) - half}px)`;
  };

  return (
    <div className="transport">
      <button className="btn-play" disabled={empty} onClick={togglePlay} title={playing ? 'Pause (Space)' : 'Play (Space)'} aria-label={playing ? 'Pause' : 'Play'}>
        {playing ? <Pause size={20} fill="currentColor" strokeWidth={0} aria-hidden /> : <Play size={20} fill="currentColor" strokeWidth={0} aria-hidden />}
      </button>
      <Sound />
      <div ref={bar} className="scrub" role="slider" tabIndex={empty ? -1 : 0} aria-label="Position in the video" aria-disabled={empty}
        aria-valuemin={0} aria-valuemax={Number(tl.duration.toFixed(1))} aria-valuenow={0}
        onPointerDown={(e) => {
          if (empty || e.button !== 0) return;
          e.currentTarget.setPointerCapture(e.pointerId);
          const p = getPlayer();
          resume.current = p?.playing ?? false;
          dragging.current = true;
          p?.pause();
          p?.seek(ratioAt(e.clientX) * tl.duration);
          hover(e.clientX);
        }}
        onPointerMove={(e) => {
          if (empty) return;
          hover(e.clientX);
          if (dragging.current) getPlayer()?.seek(ratioAt(e.clientX) * tl.duration);
        }}
        onLostPointerCapture={() => { if (dragging.current && resume.current) getPlayer()?.play(); dragging.current = false; }}>
        <div className="scrub-track">
          {tl.segments.map((s, i) => s.kind !== 'hold' && (
            <i key={i} className={s.kind === 'leg' ? trip.stops[s.leg]?.modeToNext : 'edge'}
              style={{ left: `${(s.start / total) * 100}%`, width: `${((s.end - s.start) / total) * 100}%` }} />
          ))}
          {colors.length ? <b className="tint">{tl.segments.map((s, i) => s.kind === 'leg' && (
            <i key={i} style={{ left: `${(s.start / total) * 100}%`, width: `${((s.end - s.start) / total) * 100}%`, background: colors[s.leg] }} />
          ))}</b> : <b />}
          {trip.stops.length * 16 < width && tl.segments.map((s) => s.kind === 'hold' && (
            <u key={s.stop} style={{ left: `${((s.start + s.end) / 2 / total) * 100}%` }} />
          ))}
        </div>
        <div className="scrub-head"><span /></div>
        <div className="scrub-tip" ref={tip} aria-hidden />
      </div>
      <div className="time"><span ref={now}>0:00</span><em>/</em>{clock(tl.duration)}</div>
    </div>
  );
}
