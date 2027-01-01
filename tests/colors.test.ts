import { expect, it } from 'vitest';
import { colorGap, legColors } from '../src/engine/colors.ts';
import { DEFAULT_SETTINGS, type Stop } from '../src/types.ts';

const stops = (n: number, own: Record<number, string> = {}) =>
  Array.from({ length: n }, (_, i): Stop => ({ id: `${i}`, name: `${i}`, country: '', lng: i, lat: 0, modeToNext: 'car', lineColor: own[i] }));
const apart = (c: string[]) => Math.min(...c.slice(1).map((x, i) => colorGap(x, c[i])));

it('gives every route its own color, far from its neighbours', () => {
  const c = legColors(stops(37), DEFAULT_SETTINGS);
  expect(new Set(c).size).toBe(36);
  expect(apart(legColors(stops(500), DEFAULT_SETTINGS))).toBeGreaterThan(130);
});
it('keeps picked colors and moves automatic ones away from them', () => {
  const own = { 1: '#FFC900', 4: '#FFC800', 7: '#FF66C4' };
  const c = legColors(stops(12, own), DEFAULT_SETTINGS);
  expect([c[1], c[4], c[7]]).toEqual(Object.values(own));
  expect(apart(c)).toBeGreaterThan(130);
});
it('uses the single color when switched off', () => {
  expect(legColors(stops(4, { 1: '#000000' }), { ...DEFAULT_SETTINGS, routeColors: false })).toEqual(Array(3).fill('#FFC800'));
  expect(legColors([], DEFAULT_SETTINGS)).toEqual([]);
});
