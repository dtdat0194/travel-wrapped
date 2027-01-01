import type { Route, Settings, Stop, Timeline, Trip, TripStats } from '../types.ts';
import { STAGE } from '../types.ts';
import { angleBetween, clamp, cross, dot, EARTH_KM, greatCircle, lerp, normalize, smoothstep, toLngLat, toVec, type Vec3 } from './geo.ts';
import type { View } from './projection.ts';
import { legColors } from './colors.ts';
import { buildTimeline, computeStats, legKm } from './timeline.ts';

export interface Leg {
  from: number;
  to: number;
  mode: 'flight' | 'car';
  km: number;
  direct: boolean;
  color: string;
  /** Sideways shift in line widths, to the right of travel, so there-and-back routes show both colors. */
  lane: number;
  pts: Vec3[];
  alts: number[];
  /** Cumulative share of the length at each point, 0..1. */
  at: number[];
  start: number;
  end: number;
}
/** Stops at the same spot share one marker. */
export interface Marker { name: string; country: string; p: Vec3; first: number; visits: number[] }
interface Cam { v: Vec3; s: number; pitch: number; bearing: number; ox: number; oy: number }

const STEP = 1 / 30;
const ease = (x: number) => 0.5 - 0.5 * Math.cos(Math.PI * clamp(x, 0, 1));

/** Everything needed to draw any moment of the film. Immutable once built; rebuilt when the trip changes. */
export class Scene {
  readonly timeline: Timeline;
  readonly stats: TripStats;
  readonly legs: Leg[] = [];
  readonly markers: Marker[] = [];
  /** Country code -> first arrival. */
  readonly countries = new Map<string, number>();
  readonly settings: Settings;
  readonly stops: Stop[];
  readonly size: [number, number];
  /** km travelled before each leg. */
  readonly kmBefore: number[] = [];
  private cams: Cam[] = [];

  constructor(readonly trip: Trip, routes: (Route | undefined)[]) {
    this.settings = trip.settings;
    this.stops = trip.stops;
    this.size = STAGE[trip.settings.ratio];
    this.timeline = buildTimeline(trip, routes);
    this.stats = computeStats(trip, routes);
    const pos = this.stops.map((s) => toVec([s.lng, s.lat]));
    const colors = legColors(this.stops, this.settings);
    const spot = (s: Stop) => `${s.lng.toFixed(2)},${s.lat.toFixed(2)}`;
    const trips = new Map<string, number>();
    for (let i = 0; i + 1 < this.stops.length; i++) {
      const key = `${spot(this.stops[i])}>${spot(this.stops[i + 1])}`;
      trips.set(key, (trips.get(key) ?? 0) + 1);
    }
    const used = new Map<string, number>();
    let km = 0;
    for (const seg of this.timeline.segments) {
      if (seg.kind !== 'leg') continue;
      const i = seg.leg;
      const a = this.stops[i];
      const b = this.stops[i + 1];
      const mode = a.modeToNext;
      const coords = routes[i]?.coords.length ? routes[i]!.coords : greatCircle([a.lng, a.lat], [b.lng, b.lat], 96);
      const pts = coords.map(toVec);
      // Roads start at the nearest road; join them to the exact stop so lines always meet.
      if (mode === 'car') { pts.unshift(pos[i]); pts.push(pos[i + 1]); }
      const at = [0];
      for (let j = 1; j < pts.length; j++) at.push(at[j - 1] + angleBetween(pts[j - 1], pts[j]));
      const total = at.at(-1) || 1;
      for (let j = 0; j < at.length; j++) at[j] /= total;
      const lift = mode === 'flight' ? Math.min(angleBetween(pos[i], pos[i + 1]) * 0.11, 0.16) : 0;
      const len = legKm(trip, routes, i);
      const key = `${spot(a)}>${spot(b)}`;
      const nth = used.get(key) ?? 0;
      used.set(key, nth + 1);
      const shared = this.settings.routeColors && (trips.get(key)! > 1 || trips.has(`${spot(b)}>${spot(a)}`));
      this.kmBefore.push(km);
      km += len;
      this.legs.push({ from: i, to: i + 1, mode, km: len, direct: !!routes[i]?.direct, color: colors[i], lane: shared ? 0.5 + (nth % 3) : 0, pts, at, alts: at.map((u) => lift * 4 * u * (1 - u)), start: seg.start, end: seg.end });
    }
    const seen = new Map<string, Marker>();
    this.stops.forEach((s, i) => {
      const key = spot(s);
      const t = this.timeline.arrivals[i];
      const m = seen.get(key);
      if (m) { m.visits.push(i); m.name = s.name; } else {
        const mk: Marker = { name: s.name, country: s.country, p: pos[i], first: i, visits: [i] };
        seen.set(key, mk);
        this.markers.push(mk);
      }
      if (s.country && !this.countries.has(s.country)) this.countries.set(s.country, t);
    });
    this.buildCamera(pos);
  }

  /** Index of the leg under way, or -1. */
  legAt(t: number): number {
    return this.legs.findIndex((l) => t >= l.start && t < l.end);
  }

  progress(leg: Leg, t: number): number {
    return ease((t - leg.start) / (leg.end - leg.start));
  }

  pointOn(leg: Leg, u: number): { p: Vec3; alt: number } {
    const { at, pts, alts } = leg;
    const x = clamp(u, 0, 1);
    let lo = 0;
    let hi = at.length - 1;
    while (hi - lo > 1) { const m = (lo + hi) >> 1; if (at[m] <= x) lo = m; else hi = m; }
    const f = at[hi] > at[lo] ? (x - at[lo]) / (at[hi] - at[lo]) : 0;
    const a = pts[lo];
    const b = pts[hi];
    return { p: normalize([lerp(a[0], b[0], f), lerp(a[1], b[1], f), lerp(a[2], b[2], f)]), alt: lerp(alts[lo], alts[hi], f) };
  }

  /** Last stop reached at time t. */
  stopAt(t: number): number {
    let s = 0;
    for (const l of this.legs) { if (t >= l.end) s = l.to; else break; }
    return s;
  }

  // ---------- camera ----------

  private buildCamera(pos: Vec3[]) {
    const [w, h] = this.size;
    const min = Math.min(w, h);
    const { timeline, legs, settings } = this;
    /** log2(px per km) that shows `km` across a comfortable part of the frame. */
    const fit = (km: number, share = 0.5) => Math.log2((share * min) / Math.max(km, 1));
    const globe = Math.log2((min * 0.44) / EARTH_KM);
    const pitchFor = (s: number) => lerp(8, 46, smoothstep(globe + 0.4, globe + 4, s));
    const empty: Cam = { v: toVec([106, 14]), s: globe, pitch: 0, bearing: 0, ox: 0, oy: 0 };
    if (!pos.length) { this.cams = [empty]; return; }

    const stopScale = pos.map((_, i) => {
      const near = [legs[i - 1]?.km, legs[i]?.km].filter((x): x is number => x !== undefined && x > 0.5);
      const km = near.length ? Math.min(...near) : 400;
      return Math.max(fit(clamp(km, 14, 1400), settings.camera === 'follow' ? 1.1 : 0.72), globe + 0.3);
    });
    const landscape = w > h * 1.2;
    /** Part of the frame left free by the closing lettering. */
    const free = landscape ? { w: w * 0.44, h: h * 0.72, ox: w * 0.22, oy: 0 } : h > w * 1.5 ? { w: w * 0.76, h: h * 0.38, ox: 0, oy: h * 0.02 } : { w: w * 0.74, h: h * 0.26, ox: 0, oy: h * 0.035 };
    const whole = this.frameAll(pos, free.w, free.h, globe);
    const finale = (x: number): Cam => {
      const [lng, lat] = toLngLat(whole.v);
      // Near the whole-globe view, keep the planet upright and drift slowly around it.
      const far = 1 - smoothstep(globe, globe + 1.5, whole.s);
      return { v: toVec([lng - lerp(14, -6, x) * far, clamp(lat, -55, 55)]), s: whole.s, pitch: 0, bearing: 0, ox: free.ox, oy: free.oy };
    };
    const all = this.frameAll(pos, w * 0.76, h * 0.62, globe);

    const raw = (t: number): Cam => {
      const seg = timeline.segments.find((s) => t < s.end) ?? timeline.segments.at(-1)!;
      const x = clamp((t - seg.start) / (seg.end - seg.start), 0, 1);
      const sway = (i: number) => (settings.camera === 'cinematic' ? 11 * Math.sin(i * 2.17 + 0.6) : 0);
      const atStop = (i: number): Cam => ({ v: pos[i], s: stopScale[i], pitch: pitchFor(stopScale[i]), bearing: sway(i), ox: 0, oy: 0 });
      if (seg.kind === 'outro') return finale(x);
      if (settings.camera === 'overview') return { v: all.v, s: all.s, pitch: 0, bearing: 0, ox: 0, oy: 0 };
      if (seg.kind === 'intro') {
        const k = smoothstep(0.38, 1, x);
        const [lng, lat] = toLngLat(pos[0]);
        const a = atStop(0);
        return { v: toVec([lng - 34 * (1 - ease(x * 1.15)), lerp(clamp(lat, -25, 25), lat, k)]), s: lerp(globe, a.s, k ** 1.5), pitch: a.pitch * k, bearing: a.bearing * k, ox: 0, oy: (1 - k) * h * (w > h ? 0.24 : w === h ? 0.16 : 0.05) };
      }
      if (seg.kind === 'hold') return atStop(seg.stop);
      const leg = legs[seg.leg];
      const a = atStop(leg.from);
      const b = atStop(leg.to);
      const e = ease(x);
      const arc = Math.sin(Math.PI * e);
      const here = this.pointOn(leg, e).p;
      if (settings.camera === 'follow') {
        const s = lerp(a.s, b.s, e) - arc ** 2 * clamp(lerp(a.s, b.s, 0.5) - fit(leg.km, 1.15), 0, 9);
        const sc = Math.max(s, globe + 0.5);
        return { v: here, s: sc, pitch: pitchFor(sc) * 1.12, bearing: lerp(a.bearing, b.bearing, e), ox: 0, oy: 0 };
      }
      const mid = this.pointOn(leg, 0.5).p;
      const middle = lerp(a.s, b.s, 0.5);
      const target = Math.max(fit(Math.max(leg.km, angleBetween(pos[leg.from], pos[leg.to]) * EARTH_KM), leg.mode === 'flight' ? 0.66 : 0.74), globe);
      const s = Math.max(lerp(a.s, b.s, e) - arc ** 1.6 * Math.max(middle - target, -0.25), globe);
      // Lean towards the middle of the leg, but never so far that the vehicle nears the edge of the frame.
      const away = angleBetween(here, mid) * EARTH_KM;
      const pull = Math.min(0.4 * arc, (0.16 * min) / 2 ** s / Math.max(away, 1));
      const c = normalize([0, 1, 2].map((j) => lerp(here[j], mid[j], pull)) as Vec3);
      return { v: c, s, pitch: pitchFor(s), bearing: lerp(a.bearing, b.bearing, e), ox: 0, oy: 0 };
    };

    const n = Math.ceil(timeline.duration / STEP) + 1;
    const samples: Cam[] = [];
    // Looking slightly ahead makes the camera lead the vehicle.
    for (let i = 0; i < n; i++) samples.push(raw(Math.min(i * STEP + 0.12, timeline.duration)));
    // One gaussian pass over the whole film removes every corner without any frame-to-frame state.
    const sigma = 0.3 / STEP;
    const reach = Math.ceil(sigma * 2.6);
    const weights = Array.from({ length: reach * 2 + 1 }, (_, i) => Math.exp(-((i - reach) ** 2) / (2 * sigma * sigma)));
    const open = timeline.segments.find((s) => s.kind === 'intro')?.end ?? -1;
    const close = timeline.segments.find((s) => s.kind === 'outro')?.start ?? timeline.duration + 1;
    this.cams = samples.map((_, i) => {
      const out: Cam = { v: [0, 0, 0], s: 0, pitch: 0, bearing: 0, ox: 0, oy: 0 };
      let sum = 0;
      for (let k = -reach; k <= reach; k++) {
        const c = samples[clamp(i + k, 0, n - 1)];
        const g = weights[k + reach];
        sum += g;
        for (let j = 0; j < 3; j++) out.v[j] += c.v[j] * g;
        out.s += c.s * g; out.pitch += c.pitch * g; out.bearing += c.bearing * g; out.ox += c.ox * g; out.oy += c.oy * g;
      }
      out.v = normalize(out.v);
      out.s /= sum; out.pitch /= sum; out.bearing /= sum; out.ox /= sum; out.oy /= sum;
      // Smoothing blends in places a fast flight has yet to reach; hold the vehicle inside the frame.
      const time = i * STEP;
      const grip = settings.camera === 'overview' ? 0 : smoothstep(open, open + 0.8, time) * (1 - smoothstep(close - 0.9, close - 0.1, time));
      if (grip > 0) {
        const leg = legs[this.legAt(time)];
        const { p: here, alt } = leg ? this.pointOn(leg, this.progress(leg, time)) : { p: pos[this.stopAt(time)], alt: 0 };
        const away = angleBetween(here, out.v) * EARTH_KM;
        const limit = (0.3 * min) / 2 ** out.s;
        const keep = away > 1e-6 ? (limit * Math.tanh(away / limit)) / away : 1;
        const f = (1 - keep) * grip;
        out.v = normalize([0, 1, 2].map((j) => lerp(out.v[j], here[j], f)) as Vec3);
        // A climbing plane rises on a tilted map: slide the picture down by what the frame cannot take.
        const rise = alt * EARTH_KM * 2 ** out.s * Math.sin((out.pitch * Math.PI) / 180);
        const room = 0.16 * h;
        out.oy += (rise - room * Math.tanh(rise / room)) * grip;
      }
      return out;
    });
  }

  /** Centre and scale that fit every stop into `fw` x `fh` pixels, never smaller than the whole globe. */
  private frameAll(pos: Vec3[], fw: number, fh: number, globe: number): { v: Vec3; s: number } {
    const mean = normalize(pos.reduce<Vec3>((a, p) => [a[0] + p[0], a[1] + p[1], a[2] + p[2]], [1e-9, 0, 0]));
    const [lng] = toLngLat(mean);
    const r = (lng * Math.PI) / 180;
    const east: Vec3 = [-Math.sin(r), Math.cos(r), 0];
    const north = cross(mean, east);
    // Flat coordinates around the mean, accurate enough for anything smaller than a hemisphere.
    const flat = pos.map((p) => {
      const d = angleBetween(mean, p);
      const x = dot(p, east);
      const y = dot(p, north);
      const l = Math.hypot(x, y) || 1;
      return [(x / l) * d, (y / l) * d];
    });
    const xs = flat.map((f) => f[0]);
    const ys = flat.map((f) => f[1]);
    const [x0, x1, y0, y1] = [Math.min(...xs), Math.max(...xs), Math.min(...ys), Math.max(...ys)];
    const cx = (x0 + x1) / 2;
    const cy = (y0 + y1) / 2;
    const v = normalize([0, 1, 2].map((j) => mean[j] + Math.tan(clamp(cx, -1.2, 1.2)) * east[j] + Math.tan(clamp(cy, -1.2, 1.2)) * north[j]) as Vec3);
    const s = Math.min(Math.log2(fw / Math.max((x1 - x0) * EARTH_KM, 40)), Math.log2(fh / Math.max((y1 - y0) * EARTH_KM, 40)));
    return { v, s: clamp(s, globe, 2) };
  }

  /** Camera at time t for a stage drawn `k` times its logical size. */
  view(t: number, k = 1): View {
    const x = clamp(t / STEP, 0, this.cams.length - 1);
    const i = Math.min(Math.floor(x), this.cams.length - 1);
    const a = this.cams[i];
    const b = this.cams[Math.min(i + 1, this.cams.length - 1)];
    const f = x - i;
    const center = toLngLat(normalize([0, 1, 2].map((j) => lerp(a.v[j], b.v[j], f)) as Vec3));
    center[1] = clamp(center[1], -84, 84);
    const world = 2 ** lerp(a.s, b.s, f) * EARTH_KM * 2 * Math.PI * Math.cos((center[1] * Math.PI) / 180);
    return {
      center,
      zoom: Math.min(Math.log2((world * k) / 512), 10.8),
      pitch: lerp(a.pitch, b.pitch, f),
      bearing: lerp(a.bearing, b.bearing, f),
      width: this.size[0] * k,
      height: this.size[1] * k,
      ox: lerp(a.ox, b.ox, f) * k,
      oy: lerp(a.oy, b.oy, f) * k,
    };
  }
}
