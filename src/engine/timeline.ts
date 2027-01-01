import type { MusicCue, Pace, Route, Segment, Stop, Timeline, Trip, TripStats } from '../types.ts';
import { clamp, haversineKm } from './geo.ts';

const PACE: Record<Pace, number> = { slow: 1.45, normal: 1, fast: 0.62 };
const EARTH_LAP_KM = 40075;

export const legKm = (trip: Trip, routes: (Route | undefined)[], i: number) => {
  const a = trip.stops[i];
  const b = trip.stops[i + 1];
  return routes[i]?.km ?? haversineKm([a.lng, a.lat], [b.lng, b.lat]);
};

/** Long years play faster per leg, so 50 stops still make a watchable video. There is no upper limit on stops. */
export function buildTimeline(trip: Trip, routes: (Route | undefined)[]): Timeline {
  const { stops, settings } = trip;
  const segments: Segment[] = [];
  const arrivals: number[] = [];
  if (!stops.length) return { duration: 0, segments, arrivals };
  const pace = PACE[settings.pace];
  const legs = stops.length - 1;
  const crowd = clamp((12 / Math.max(legs, 1)) ** 0.45, 0.42, 1);
  let t = 0;
  const push = (length: number, make: (start: number, end: number) => Segment) => {
    segments.push(make(t, t + length));
    t += length;
  };
  if (settings.intro) push(3.2, (start, end) => ({ kind: 'intro', start, end }));
  for (let i = 0; i < stops.length; i++) {
    arrivals.push(t);
    push((i === 0 ? 0.8 : 0.9) * pace * Math.max(crowd, 0.5), (start, end) => ({ kind: 'hold', stop: i, start, end }));
    if (i < legs) {
      const km = legKm(trip, routes, i);
      const base = stops[i].modeToNext === 'flight'
        ? 2.3 + 0.85 * Math.log10(Math.max(km, 100) / 100)
        : 2.2 + 0.75 * Math.log10(Math.max(km, 30) / 30);
      push(Math.min(base, 4.6) * pace * crowd, (start, end) => ({ kind: 'leg', leg: i, start, end }));
    }
  }
  if (settings.outro && legs > 0) push(6, (start, end) => ({ kind: 'outro', start, end }));
  return { duration: t, segments, arrivals };
}

/** A stop's track plays from its arrival until the next stop with a track. The first stop also covers the intro. */
export function musicCues(trip: Trip, timeline: Timeline): MusicCue[] {
  const cues: MusicCue[] = [];
  trip.stops.forEach((s, i) => {
    if (!s.music) return;
    const start = i === 0 ? 0 : timeline.arrivals[i];
    const last = cues.at(-1);
    if (last) last.end = start;
    cues.push({ id: s.music, start, end: timeline.duration });
  });
  return cues;
}

const placeKey = (s: Stop) => `${s.lng.toFixed(2)},${s.lat.toFixed(2)}`;

export function computeStats(trip: Trip, routes: (Route | undefined)[]): TripStats {
  const { stops } = trip;
  const visits = new Map<string, { name: string; count: number }>();
  const countries: string[] = [];
  const months = new Map<number, number>();
  let furthest: TripStats['furthest'];
  stops.forEach((s, i) => {
    const v = visits.get(placeKey(s));
    if (v) v.count++;
    else visits.set(placeKey(s), { name: s.name, count: 1 });
    if (s.country && !countries.includes(s.country)) countries.push(s.country);
    if (s.date) {
      const m = Number(s.date.slice(5, 7));
      if (m >= 1 && m <= 12) months.set(m, (months.get(m) ?? 0) + 1);
    }
    if (i > 0) {
      const km = haversineKm([stops[0].lng, stops[0].lat], [s.lng, s.lat]);
      if (km > (furthest?.km ?? 1)) furthest = { name: s.name, km };
    }
  });
  let flights = 0, drives = 0, flightKm = 0, driveKm = 0;
  let longest: TripStats['longest'];
  for (let i = 0; i + 1 < stops.length; i++) {
    const km = legKm(trip, routes, i);
    const mode = stops[i].modeToNext;
    if (mode === 'flight') { flights++; flightKm += km; } else { drives++; driveKm += km; }
    if (km > (longest?.km ?? 0)) longest = { from: stops[i].name, to: stops[i + 1].name, km, mode };
  }
  const top = [...visits.values()].sort((a, b) => b.count - a.count)[0];
  const busy = [...months].sort((a, b) => b[1] - a[1])[0];
  const totalKm = flightKm + driveKm;
  return {
    places: visits.size, countries, flights, drives, flightKm, driveKm, totalKm,
    earthLaps: totalKm / EARTH_LAP_KM, longest, furthest,
    mostVisited: top && top.count > 1 ? top : undefined,
    busiestMonth: busy ? { month: busy[0], count: busy[1] } : undefined,
  };
}
