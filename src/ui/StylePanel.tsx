import { RotateCcw } from 'lucide-react';
import { useStore } from '../store/store.ts';
import type { CameraMode, MapStyleId, Pace, Ratio, Settings } from '../types.ts';
import { Colors } from './Colors.tsx';
import { spoken } from './format.ts';
import { ICON, Segmented, Slider, Switch } from './kit.tsx';
import { useTimeline } from './Transport.tsx';

const RATIOS: { value: Ratio; w: number; h: number }[] = [
  { value: '9:16', w: 11, h: 20 }, { value: '4:5', w: 15, h: 19 }, { value: '1:1', w: 17, h: 17 }, { value: '16:9', w: 22, h: 12 },
];
const LINES = ['#FFC800', '#FFFFFF', '#FF5A36', '#19B5A5', '#3D8BFF', '#14171A'];
const BODIES = ['#FFFFFF', '#FFC800', '#E5382C', '#1F6FEB', '#14171A'];

type Look = { sea: string; land: string; far: string; line: string; extra?: 'relief' | 'cloud' | 'roads' };
const LOOKS: Record<MapStyleId, Look & { name: string }> = {
  satellite: { name: 'Satellite', sea: '#0B2545', land: '#4B6B3C', far: '#A58F62', line: '#2E4A2B', extra: 'cloud' },
  color: { name: 'Vivid', sea: '#7CC7F0', land: '#B9E08B', far: '#FFD98A', line: '#FFFFFF', extra: 'roads' },
  light: { name: 'Light', sea: '#DCE3E8', land: '#FFFFFF', far: '#F4F5F6', line: '#C6CED4', extra: 'roads' },
  dark: { name: 'Dark', sea: '#0D1115', land: '#262C32', far: '#31383F', line: '#4A545D', extra: 'roads' },
  terrain: { name: 'Terrain', sea: '#A9D3DE', land: '#CFDDB0', far: '#D9BE93', line: '#A98D63', extra: 'relief' },
};

function Swatch({ id }: { id: MapStyleId }) {
  const s = LOOKS[id];
  return (
    <svg viewBox="0 0 48 36" preserveAspectRatio="xMidYMid slice" aria-hidden>
      <rect width="48" height="36" fill={s.sea} />
      <path d="M21 0c-3 4 2 6 0 10s-6 4-5 9 7 4 9 8 0 6 2 9h21V0Z" fill={s.land} />
      <path d="M37 0c-4 5 1 9-1 14s3 7 2 12 4 6 4 10h6V0Z" fill={s.far} />
      <path d="M4 22c2-2 5-1 5 1s-2 4-4 3-3-2-1-4Z" fill={s.land} />
      {s.extra === 'roads' && <path d="M17 19c8-2 12 3 17-2S43 9 48 9M30 0c-1 9 3 13 1 20s1 10 0 16" fill="none" stroke={s.line} strokeWidth="1.4" />}
      {s.extra === 'relief' && <path d="m28 12 4-5 4 5m-2 9 4-5 5 6m-15 7 4-5 4 5" fill="none" stroke={s.line} strokeWidth="1.5" />}
      {s.extra === 'cloud' && <path d="M2 9c5-3 9 0 13-2M26 30c5-3 10 0 15-3" fill="none" stroke="#fff" strokeWidth="2.4" strokeLinecap="round" opacity=".55" />}
    </svg>
  );
}

const TOGGLES: [keyof Settings, string][] = [
  ['labels', 'Place names'], ['flags', 'Flags'], ['counter', 'Distance counter'], ['countryBanner', 'Country names'],
  ['highlightCountries', 'Highlight countries'], ['intro', 'Intro'], ['outro', 'Summary at the end'],
];

export function StylePanel() {
  const s = useStore((x) => x.trip.settings);
  const set = useStore((x) => x.setSettings);
  const picked = useStore((x) => x.trip.stops.slice(0, -1).some((p) => p.lineColor));
  const resetColors = useStore((x) => x.resetRouteColors);
  const { duration } = useTimeline();
  return (
    <div className="style">
      <section>
        <h3>Ratio</h3>
        <Segmented className="seg-ratio" label="Aspect ratio" value={s.ratio} onChange={(ratio) => set({ ratio })}
          options={RATIOS.map((r) => ({ value: r.value, title: r.value, label: <><i style={{ width: r.w, height: r.h }} />{r.value}</> }))} />
      </section>
      <section>
        <h3>Map</h3>
        <div className="looks" role="group" aria-label="Map style">
          {(Object.keys(LOOKS) as MapStyleId[]).map((id) => (
            <button key={id} aria-pressed={s.mapStyle === id} onClick={() => set({ mapStyle: id })}><Swatch id={id} /><span>{LOOKS[id].name}</span></button>
          ))}
        </div>
      </section>
      <section>
        <h3>Pace {duration > 0 && <output>{spoken(duration)}</output>}</h3>
        <Segmented<Pace> label="Pace" value={s.pace} onChange={(pace) => set({ pace })}
          options={[{ value: 'slow', label: 'Slow' }, { value: 'normal', label: 'Normal' }, { value: 'fast', label: 'Fast' }]} />
      </section>
      <section>
        <h3>Camera</h3>
        <Segmented<CameraMode> label="Camera" value={s.camera} onChange={(camera) => set({ camera })}
          options={[{ value: 'cinematic', label: 'Cinematic' }, { value: 'follow', label: 'Follow' }, { value: 'overview', label: 'Overview' }]} />
      </section>
      <section>
        <h3>Routes</h3>
        <Switch label="A different color for each route" checked={s.routeColors} onChange={(routeColors) => set({ routeColors })} />
        {s.routeColors ? (
          <div className="auto-colors">
            <p>Colors are picked for you. To change one, choose its color in the stop list.</p>
            {picked && <button className="btn" onClick={resetColors}><RotateCcw {...ICON} size={16} />Reset to automatic colors</button>}
          </div>
        ) : <Colors label="Route color" value={s.lineColor} options={LINES} onChange={(lineColor) => set({ lineColor })} />}
        <Slider label="Width" min={1} max={6} step={0.5} value={s.lineWidth} onChange={(lineWidth) => set({ lineWidth })} />
      </section>
      <section>
        <h3>Plane and car</h3>
        <Colors label="Vehicle color" value={s.vehicleColor} options={BODIES} onChange={(vehicleColor) => set({ vehicleColor })} />
        <Slider label="Size" min={0.6} max={1.8} step={0.1} value={s.vehicleScale} onChange={(vehicleScale) => set({ vehicleScale })} />
      </section>
      <section>
        <h3>Show</h3>
        <div className="toggles">{TOGGLES.map(([k, label]) => <Switch key={k} label={label} checked={s[k] as boolean} onChange={(v) => set({ [k]: v })} />)}</div>
        <div className="unit"><span>Units</span>
          <Segmented label="Units" value={s.unit} onChange={(unit) => set({ unit })} options={[{ value: 'km', label: 'km' }, { value: 'mi', label: 'mi' }]} /></div>
      </section>
    </div>
  );
}
