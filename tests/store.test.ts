import { beforeEach, describe, expect, it, vi } from 'vitest';
import type { LngLat, Mode } from '../src/types.ts';

const getRoute = vi.hoisted(() => vi.fn());
vi.mock('../src/data/routing.ts', () => ({ getRoute }));
vi.mock('../src/audio/library.ts', () => ({ TRACKS: [], suggestTrack: (_: unknown, i: number) => `lib:t${i % 3}` }));

const { useStore } = await import('../src/store/store.ts');
const { cleanTrip } = await import('../src/store/validate.ts');
const s = () => useStore.getState();
const names = () => s().trip.stops.map((x) => x.name).join(' ');
const place = (name: string, lng: number, lat: number, country = 'VN') => ({ name, lng, lat, country });
const A = place('A', 105.85, 21.03), B = place('B', 106.68, 20.86), C = place('C', 139.7, 35.7, 'JP'), D = place('D', 2.35, 48.85, 'FR');
const settle = () => new Promise((r) => setTimeout(r, 120));

beforeEach(async () => {
  getRoute.mockReset();
  getRoute.mockImplementation(async (a: LngLat, b: LngLat, mode: Mode) => ({ coords: [a, b], km: mode === 'car' ? 2 : 1 }));
  s().newTrip();
  await settle();
});

describe('stops', () => {
  it('appends, inserts between, and picks a vehicle by distance', () => {
    s().addPlaces([A]); s().addPlaces([C]);
    expect(s().trip.stops[0].modeToNext).toBe('flight');
    s().setInsertAt(1); s().addPlaces([B]);
    expect(names()).toBe('A B C');
    expect(s().insertAt).toBeNull();
    expect(s().trip.stops.map((x) => x.modeToNext).slice(0, 2)).toEqual(['car', 'flight']);
  });
  it('has no limit on stops', () => {
    s().addPlaces(Array.from({ length: 500 }, (_, i) => place(`P${i}`, i / 5, 10)));
    expect(s().trip.stops).toHaveLength(500);
  });
  it('returns home', () => {
    s().addPlaces([A, C]); s().returnHome();
    expect(names()).toBe('A C A');
    expect(new Set(s().trip.stops.map((x) => x.id)).size).toBe(3);
  });
});

describe('undo', () => {
  it('undoes and redoes a removal', () => {
    s().addPlaces([A, B, C]); s().removeStop(s().trip.stops[1].id);
    expect(names()).toBe('A C');
    s().undo(); expect(names()).toBe('A B C');
    s().redo(); expect(names()).toBe('A C');
  });
  it('merges a slider drag into one step and never undoes mute', () => {
    for (const w of [2, 3, 4, 5]) s().setSettings({ lineWidth: w });
    s().setSettings({ muted: true });
    expect(s().past).toHaveLength(1);
    s().undo();
    expect(s().trip.settings.lineWidth).toBe(3.5);
    expect(s().trip.settings.muted).toBe(true);
  });
});

describe('routes', () => {
  it('stay aligned to legs and are reused after a reorder', async () => {
    s().addPlaces([A, B, C, A]); await settle();
    expect(s().routes.map((r) => r?.km)).toEqual([2, 1, 1]);
    const calls = getRoute.mock.calls.length;
    s().moveStop(0, 1); s().undo(); await settle();
    expect(s().routes.every(Boolean)).toBe(true);
    s().setMode(1, 'flight'); await settle();
    expect(getRoute.mock.calls.length).toBeLessThanOrEqual(calls + 3);
  });
  it('draws a direct line when routing fails', async () => {
    getRoute.mockRejectedValue(new Error('offline'));
    s().addPlaces([place('X', 10, 10), place('Y', 11, 10)]); await settle();
    expect(s().routes[0]?.direct).toBe(true);
    expect(s().routes[0]?.km).toBeGreaterThan(100);
  });
});

describe('music', () => {
  it('suggests once per new country and keeps existing choices', () => {
    s().addPlaces([A, B, C, D]);
    s().updateStop(s().trip.stops[2].id, { music: 'user:mine' });
    expect(s().suggestMusic()).toBe(2);
    const m = s().trip.stops.map((x) => x.music);
    expect(m[1]).toBeUndefined();
    expect(m[2]).toBe('user:mine');
    s().undo();
    expect(s().trip.stops[0].music).toBeUndefined();
  });
});

describe('import', () => {
  it('rejects non-trips and repairs bad fields', () => {
    for (const bad of [null, 3, [], {}, { stops: 'x' }, { stops: [{ name: 'x', lng: 999, lat: 0 }] }]) expect(cleanTrip(bad)).toBeNull();
    const t = cleanTrip({
      title: 7, year: 'x',
      stops: [{ id: 'a', name: ' Huế ', lng: 107, lat: 16, country: '<b>', date: '2026-02-31', music: 'http://x', modeToNext: 'boat' }, { name: 'bad' }, { id: 'a', name: 'B', lng: 1, lat: 1 }],
      settings: { ratio: '3:2', lineColor: 'url(x)', volume: 9 },
    })!;
    expect(t.stops).toHaveLength(2);
    expect(t.stops[0]).toMatchObject({ name: 'Huế', country: '', modeToNext: 'flight' });
    expect(t.stops[0].date ?? t.stops[0].music).toBeUndefined();
    expect(t.stops[0].id).not.toBe(t.stops[1].id);
    expect(t.settings).toMatchObject({ ratio: '9:16', lineColor: '#FFC800', volume: 0.8 });
  });
  it('round-trips through JSON', () => {
    s().addPlaces([A, C]);
    const before = s().trip;
    expect(s().importTrip(JSON.parse(JSON.stringify(before)))).toBe(true);
    expect(s().trip.stops).toEqual(before.stops);
    expect(s().trip.id).not.toBe(before.id);
  });
});

describe('route colors', () => {
  it('keeps a picked color through reorder, undo and reset', () => {
    s().addPlaces([A, B, C]);
    const id = s().trip.stops[1].id;
    s().updateStop(id, { lineColor: '#123456' });
    s().moveStop(1, 0);
    expect(s().trip.stops[0]).toMatchObject({ id, lineColor: '#123456' });
    s().resetRouteColors();
    expect(s().trip.stops.some((x) => x.lineColor)).toBe(false);
    s().undo();
    expect(s().trip.stops[0].lineColor).toBe('#123456');
  });
  it('drops unsafe colors from files', () => {
    const t = cleanTrip({ stops: [{ ...A, lineColor: 'url(x)' }, { ...B, lineColor: '#aabbcc' }], settings: { routeColors: 'yes' } })!;
    expect(t.stops.map((x) => x.lineColor)).toEqual([undefined, '#AABBCC']);
    expect(t.settings.routeColors).toBe(true);
  });
});
