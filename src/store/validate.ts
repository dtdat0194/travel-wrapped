import { DEFAULT_SETTINGS, type Settings, type Stop, type Trip } from '../types.ts';

export const uid = (): string =>
  globalThis.crypto?.randomUUID?.() ?? Math.random().toString(36).slice(2) + Date.now().toString(36);

const isObj = (v: unknown): v is Record<string, unknown> => typeof v === 'object' && v !== null && !Array.isArray(v);
const num = (v: unknown, min: number, max: number): number | undefined =>
  typeof v === 'number' && Number.isFinite(v) && v >= min && v <= max ? v : undefined;
const text = (v: unknown, max: number): string => (typeof v === 'string' ? v.trim().slice(0, max) : '');
const oneOf = <T extends string>(v: unknown, list: readonly T[], fallback: T): T =>
  list.includes(v as T) ? (v as T) : fallback;
const color = (v: unknown, fallback: string): string =>
  typeof v === 'string' && /^#[0-9a-f]{6}$/i.test(v) ? v : fallback;

/** Real calendar dates only: 2026-02-31 is rejected. */
export function validDate(v: unknown): string | undefined {
  if (typeof v !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(v)) return undefined;
  const d = new Date(`${v}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().startsWith(v) ? v : undefined;
}

function cleanSettings(v: unknown): Settings {
  const s = isObj(v) ? v : {};
  const d = DEFAULT_SETTINGS;
  const bool = (k: keyof Settings) => (typeof s[k] === 'boolean' ? (s[k] as boolean) : (d[k] as boolean));
  return {
    ratio: oneOf(s.ratio, ['9:16', '16:9', '1:1', '4:5'], d.ratio),
    mapStyle: oneOf(s.mapStyle, ['satellite', 'light', 'dark', 'color', 'terrain'], d.mapStyle),
    lineColor: color(s.lineColor, d.lineColor),
    routeColors: bool('routeColors'),
    lineWidth: num(s.lineWidth, 1, 6) ?? d.lineWidth,
    vehicleScale: num(s.vehicleScale, 0.6, 1.8) ?? d.vehicleScale,
    vehicleColor: color(s.vehicleColor, d.vehicleColor),
    pace: oneOf(s.pace, ['slow', 'normal', 'fast'], d.pace),
    camera: oneOf(s.camera, ['cinematic', 'follow', 'overview'], d.camera),
    unit: oneOf(s.unit, ['km', 'mi'], d.unit),
    labels: bool('labels'), flags: bool('flags'), counter: bool('counter'), countryBanner: bool('countryBanner'),
    highlightCountries: bool('highlightCountries'), intro: bool('intro'), outro: bool('outro'), muted: bool('muted'),
    volume: num(s.volume, 0, 1) ?? d.volume,
  };
}

function cleanStop(v: unknown, seen: Set<string>): Stop | null {
  if (!isObj(v)) return null;
  const lng = num(v.lng, -180, 180);
  const lat = num(v.lat, -90, 90);
  const name = text(v.name, 160);
  if (lng === undefined || lat === undefined || !name) return null;
  let id = text(v.id, 64);
  if (!id || seen.has(id)) id = uid();
  seen.add(id);
  const stop: Stop = {
    id, name, lng, lat,
    country: typeof v.country === 'string' && /^[A-Z]{2}$/.test(v.country) ? v.country : '',
    modeToNext: v.modeToNext === 'car' ? 'car' : 'flight',
  };
  const detail = text(v.detail, 200);
  if (detail) stop.detail = detail;
  const line = color(v.lineColor, '');
  if (line) stop.lineColor = line.toUpperCase();
  const date = validDate(v.date);
  if (date) stop.date = date;
  if (typeof v.music === 'string' && /^(lib|user):[\w-]{1,80}$/.test(v.music)) stop.music = v.music;
  return stop;
}

/** Turns untrusted JSON into a safe Trip, or null when it is not a trip at all. */
export function cleanTrip(v: unknown): Trip | null {
  if (!isObj(v) || !Array.isArray(v.stops)) return null;
  const seen = new Set<string>();
  const stops = v.stops.map((s) => cleanStop(s, seen)).filter((s): s is Stop => s !== null);
  if (v.stops.length > 0 && stops.length === 0) return null;
  return {
    id: text(v.id, 64) || uid(),
    title: text(v.title, 120) || 'My trip',
    year: Math.round(num(v.year, 1900, 2200) ?? new Date().getFullYear()),
    stops,
    settings: cleanSettings(v.settings),
    updatedAt: num(v.updatedAt, 0, 8e15) ?? Date.now(),
  };
}
