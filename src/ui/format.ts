import type { Trip, Unit } from '../types.ts';

const nf = (digits: number) => new Intl.NumberFormat('en-US', { maximumFractionDigits: digits });
const int = nf(0);
const one = nf(1);

export const number = (n: number) => int.format(n);
export const distanceValue = (km: number, unit: Unit) => {
  const v = unit === 'mi' ? km * 0.621371 : km;
  return v > 0 && v < 10 ? one.format(v) : int.format(v);
};
export const distance = (km: number, unit: Unit) => `${distanceValue(km, unit)} ${unit}`;
export const decimal = (n: number) => one.format(n);

export const clock = (sec: number) => {
  const s = Math.max(0, Math.floor(sec + 1e-6));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
};
export const spoken = (sec: number) => {
  const s = Math.max(0, Math.floor(sec + 1e-6));
  const m = Math.floor(s / 60);
  return m ? `${m} min${s % 60 ? ` ${s % 60} sec` : ''}` : `${s} sec`;
};
export const plural = (n: number, one: string) => `${number(n)} ${one}${n === 1 ? '' : 's'}`;
export const monthName = (m: number, style: 'long' | 'short' = 'long') => new Date(Date.UTC(2026, m - 1, 1)).toLocaleDateString('en-US', { month: style, timeZone: 'UTC' });
export const shortDate = (iso: string) => `${monthName(Number(iso.slice(5, 7)), 'short')} ${Number(iso.slice(8))}`;

export function saveBlob(blob: Blob, filename: string) {
  const url = URL.createObjectURL(blob);
  const a = Object.assign(document.createElement('a'), { href: url, download: filename });
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 60_000);
}

const slug = (s: string) =>
  s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/đ/gi, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'trip';

export const saveTripFile = (trip: Trip) =>
  saveBlob(new Blob([JSON.stringify(trip, null, 2)], { type: 'application/json' }), `${slug(trip.title)}-${trip.year}.json`);
