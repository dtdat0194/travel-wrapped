import type { LngLat, Mode, Route } from '../types';
import { greatCircle, haversineKm } from '../engine/geo';
import { abortError, getJson, HttpError } from './net';

const FLIGHT_POINTS = 96, MAX_POINTS = 400, SNAP_LIMIT_KM = 30, CONCURRENCY = 2, TIMEOUT = 12000;
const STORE_KEY = 'tripwrap:routes:v1', STORE_MAX = 120;

/** Removes the ±180 jump so the line can be drawn and interpolated directly. */
function unwrap(coords: LngLat[]): LngLat[] {
  let shift = 0;
  return coords.map(([x, y], i) => {
    if (i) { const d = x - coords[i - 1][0]; if (d > 180) shift -= 360; else if (d < -180) shift += 360; }
    return [x + shift, y];
  });
}
const arc = (a: LngLat, b: LngLat) => unwrap(greatCircle(a, b, FLIGHT_POINTS));
const direct = (a: LngLat, b: LngLat): Route => ({ coords: arc(a, b), km: haversineKm(a, b), direct: true });

/** Douglas-Peucker, loosening the tolerance until the line has at most `max` points. */
export function simplify(pts: LngLat[], max = MAX_POINTS): LngLat[] {
  if (pts.length <= max) return pts;
  const ky = Math.cos(pts[0][1] * Math.PI / 180);
  for (let tol = 0.0002; ; tol *= 1.6) {
    const keep = new Uint8Array(pts.length);
    keep[0] = keep[pts.length - 1] = 1;
    const stack: [number, number][] = [[0, pts.length - 1]];
    while (stack.length) {
      const [s, e] = stack.pop()!;
      const ax = pts[s][0] * ky, ay = pts[s][1], dx = pts[e][0] * ky - ax, dy = pts[e][1] - ay, len = dx * dx + dy * dy;
      let far = 0, at = -1;
      for (let i = s + 1; i < e; i++) {
        const px = pts[i][0] * ky - ax, py = pts[i][1] - ay;
        const u = len ? Math.max(0, Math.min(1, (px * dx + py * dy) / len)) : 0;
        const d = Math.hypot(px - u * dx, py - u * dy);
        if (d > far) { far = d; at = i; }
      }
      if (far > tol) { keep[at] = 1; stack.push([s, at], [at, e]); }
    }
    const out = pts.filter((_, i) => keep[i]);
    if (out.length <= max) return out;
  }
}

// ---------------------------------------------------------------- cache
let memory: Map<string, Route> | undefined;
function store(): Map<string, Route> {
  if (memory) return memory;
  memory = new Map();
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORE_KEY) ?? '[]');
    if (Array.isArray(saved)) for (const [k, r] of saved) if (typeof k === 'string' && Array.isArray(r?.coords) && r.coords.length > 1 && typeof r.km === 'number') memory.set(k, r);
  } catch { /* unreadable or unavailable: start empty */ }
  return memory;
}
function save(key: string, route: Route) {
  const m = store();
  m.delete(key);
  m.set(key, route);
  while (m.size > STORE_MAX) m.delete(m.keys().next().value!);
  let entries = [...m];
  while (entries.length) {
    try { localStorage.setItem(STORE_KEY, JSON.stringify(entries)); return; }
    catch (e) {
      if (!(e instanceof DOMException)) return; // no localStorage here
      entries = entries.slice(Math.ceil(entries.length / 2)); // over quota: keep the newest half
    }
  }
}

// ---------------------------------------------------------------- OSRM
interface Osrm { code: string; routes?: { distance: number; geometry: { coordinates: LngLat[] } }[] }
const round = (n: number, d: number) => Math.round(n * 10 ** d) / 10 ** d;

/** Two public OSRM servers; the second steps in when the first is busy. Same data, same API. */
const HOSTS = ['https://router.project-osrm.org/route/v1/driving/', 'https://routing.openstreetmap.de/routed-car/route/v1/driving/'];
async function ask(key: string, signal: AbortSignal): Promise<Osrm> {
  for (const host of HOSTS) {
    try { return await getJson<Osrm>(`${host}${key}?overview=simplified&geometries=geojson`, { signal, timeout: TIMEOUT, retryDelay: 800 }); } catch (e) {
      const answered = e instanceof HttpError && ['NoRoute', 'NoSegment'].includes((e.body as Osrm | null)?.code ?? '');
      if (signal.aborted || answered || host === HOSTS.at(-1)) throw e;
    }
  }
  throw new Error('unreachable');
}

async function drive(a: LngLat, b: LngLat, key: string, signal: AbortSignal): Promise<Route> {
  let res: Osrm;
  try {
    res = await ask(key, signal);
  } catch (e) {
    if (signal.aborted) throw e;
    // "No road between them" is a real answer worth keeping; an outage is not.
    const code = e instanceof HttpError ? (e.body as Osrm | null)?.code : undefined;
    const route = direct(a, b);
    if (code === 'NoRoute' || code === 'NoSegment') save(key, route);
    return route;
  }
  const best = res.routes?.[0], line = best?.geometry?.coordinates ?? [];
  let route: Route;
  if (!best || line.length < 2 || haversineKm(line[0], a) > SNAP_LIMIT_KM || haversineKm(line[line.length - 1], b) > SNAP_LIMIT_KM) route = direct(a, b);
  else {
    // Start and end exactly on the stops, so the line meets the markers.
    const pts = unwrap([a, ...simplify(line, MAX_POINTS - 2), b]).map(([x, y]): LngLat => [round(x, 5), round(y, 5)]);
    route = { coords: pts.filter((p, i) => !i || i === pts.length - 1 || p[0] !== pts[i - 1][0] || p[1] !== pts[i - 1][1]), km: round(best.distance / 1000, 1) };
  }
  save(key, route);
  return route;
}

let running = 0;
const waiting: (() => void)[] = [];
async function slot<T>(job: () => Promise<T>): Promise<T> {
  if (running >= CONCURRENCY) await new Promise<void>(r => waiting.push(r)); // the finishing job hands its slot over
  else running++;
  try { return await job(); }
  finally { const next = waiting.shift(); if (next) next(); else running--; }
}

interface Flight { promise: Promise<Route>; users: number; ctl: AbortController }
const inflight = new Map<string, Flight>();

/** Never fails because of the network: an unroutable drive comes back as a great circle with `direct: true`. Rejects with AbortError when `signal` aborts. */
export async function getRoute(a: LngLat, b: LngLat, mode: Mode, signal?: AbortSignal): Promise<Route> {
  if (signal?.aborted) throw abortError();
  if (a[0] === b[0] && a[1] === b[1]) return { coords: [[...a], [...b]], km: 0 };
  if (mode === 'flight') return { coords: arc(a, b), km: haversineKm(a, b) };

  const wrap = (x: number) => ((x + 180) % 360 + 360) % 360 - 180;
  const key = [a, b].map(p => `${round(wrap(p[0]), 5)},${round(p[1], 5)}`).join(';');
  const hit = store().get(key);
  if (hit) return hit;

  let f = inflight.get(key);
  if (!f) {
    const ctl = new AbortController();
    const made: Flight = {
      ctl, users: 0,
      promise: slot(() => ctl.signal.aborted ? Promise.reject(abortError()) : drive(a, b, key, ctl.signal))
        .finally(() => { if (inflight.get(key) === made) inflight.delete(key); }),
    };
    inflight.set(key, f = made);
  }
  const shared = f;
  shared.users++;
  return new Promise<Route>((resolve, reject) => {
    const stop = () => {
      reject(abortError());
      if (--shared.users === 0) { shared.ctl.abort(); if (inflight.get(key) === shared) inflight.delete(key); }
    };
    signal?.addEventListener('abort', stop, { once: true });
    shared.promise.then(resolve, reject).finally(() => signal?.removeEventListener('abort', stop));
  });
}
