import type { LngLat } from '../types.ts';

export type Vec3 = [number, number, number];
export const EARTH_KM = 6371.0088;
const RAD = Math.PI / 180;

export const clamp = (x: number, a: number, b: number) => Math.min(b, Math.max(a, x));
export const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
export const smoothstep = (a: number, b: number, x: number) => {
  const t = clamp((x - a) / (b - a), 0, 1);
  return t * t * (3 - 2 * t);
};

export function toVec([lng, lat]: LngLat): Vec3 {
  const c = Math.cos(lat * RAD);
  return [c * Math.cos(lng * RAD), c * Math.sin(lng * RAD), Math.sin(lat * RAD)];
}
export const toLngLat = (v: Vec3): LngLat => [Math.atan2(v[1], v[0]) / RAD, Math.atan2(v[2], Math.hypot(v[0], v[1])) / RAD];
export const dot = (a: Vec3, b: Vec3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
export const cross = (a: Vec3, b: Vec3): Vec3 => [a[1] * b[2] - a[2] * b[1], a[2] * b[0] - a[0] * b[2], a[0] * b[1] - a[1] * b[0]];
export const scale = (a: Vec3, k: number): Vec3 => [a[0] * k, a[1] * k, a[2] * k];
export function normalize(a: Vec3): Vec3 {
  const l = Math.hypot(a[0], a[1], a[2]);
  return l < 1e-12 ? [1, 0, 0] : scale(a, 1 / l);
}
export const angleBetween = (a: Vec3, b: Vec3) => {
  const c = cross(a, b);
  return Math.atan2(Math.hypot(c[0], c[1], c[2]), dot(a, b));
};

/** Spherical interpolation between unit vectors. Antipodal points go over the north pole side. */
export function slerp(a: Vec3, b: Vec3, t: number): Vec3 {
  const w = angleBetween(a, b);
  if (w < 1e-9) return a;
  if (Math.PI - w < 1e-6) {
    const side: Vec3 = Math.abs(a[2]) < 0.9 ? [0, 0, 1] : [1, 0, 0];
    const perp = normalize(cross(cross(a, side), a));
    return [0, 1, 2].map((i) => a[i] * Math.cos(w * t) + perp[i] * Math.sin(w * t)) as Vec3;
  }
  const s = Math.sin(w);
  const p = Math.sin((1 - t) * w) / s;
  const q = Math.sin(t * w) / s;
  return [a[0] * p + b[0] * q, a[1] * p + b[1] * q, a[2] * p + b[2] * q];
}

export const haversineKm = (a: LngLat, b: LngLat) => angleBetween(toVec(a), toVec(b)) * EARTH_KM;

/** `n` points along the shortest path, with longitudes unwrapped so lines never jump across the map. */
export function greatCircle(a: LngLat, b: LngLat, n = 96): LngLat[] {
  const va = toVec(a);
  const vb = toVec(b);
  const out: LngLat[] = [];
  for (let i = 0; i < n; i++) {
    const p = i === 0 ? [...a] as LngLat : toLngLat(slerp(va, vb, i / (n - 1)));
    const prev = out[i - 1];
    if (prev) while (Math.abs(p[0] - prev[0]) > 180) p[0] += p[0] < prev[0] ? 360 : -360;
    out.push(p);
  }
  return out;
}

/** Initial bearing in degrees, 0 = north, clockwise. */
export function bearing(a: LngLat, b: LngLat): number {
  const d = (b[0] - a[0]) * RAD;
  const y = Math.sin(d) * Math.cos(b[1] * RAD);
  const x = Math.cos(a[1] * RAD) * Math.sin(b[1] * RAD) - Math.sin(a[1] * RAD) * Math.cos(b[1] * RAD) * Math.cos(d);
  return (Math.atan2(y, x) / RAD + 360) % 360;
}
