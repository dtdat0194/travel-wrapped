import { describe, expect, it } from 'vitest';
import { angleBetween, greatCircle, haversineKm, toVec } from '../src/engine/geo.ts';
import { Projector } from '../src/engine/projection.ts';
import { Scene } from '../src/engine/scene.ts';
import { buildTimeline, computeStats, musicCues } from '../src/engine/timeline.ts';
import { DEFAULT_SETTINGS, type CameraMode, type Mode, type Stop, type Trip } from '../src/types.ts';

const stop = (name: string, country: string, lng: number, lat: number, modeToNext: Mode = 'flight', music?: string): Stop => ({ id: name, name, country, lng, lat, modeToNext, music });
const SGN = stop('TP. Hồ Chí Minh', 'VN', 106.7, 10.78, 'flight', 'lib:len-duong');
const HAN = stop('Hà Nội', 'VN', 105.85, 21.03, 'car');
const SPA = stop('Sa Pa', 'VN', 103.84, 22.34, 'flight', 'lib:nui-cao');
const SFO = stop('San Francisco', 'US', -122.4, 37.8);
const trip = (stops: Stop[], camera: CameraMode = 'cinematic'): Trip => ({ id: 't', title: 'x', year: 2026, stops, settings: { ...DEFAULT_SETTINGS, camera }, updatedAt: 0 });

describe('geo', () => {
  it('measures and never jumps at the antimeridian', () => {
    expect(haversineKm([106.7, 10.78], [105.85, 21.03])).toBeCloseTo(1143, -1);
    const line = greatCircle([139.7, 35.7], [-122.4, 37.8]);
    for (let i = 1; i < line.length; i++) expect(Math.abs(line[i][0] - line[i - 1][0])).toBeLessThan(20);
  });
  it('handles identical and antipodal points', () => {
    for (const p of [...greatCircle([10, 10], [10, 10]), ...greatCircle([0, 0], [180, 0])]) expect(p.every(Number.isFinite)).toBe(true);
  });
});

describe('projection', () => {
  const view = { center: [106, 16] as [number, number], zoom: 3, pitch: 40, bearing: 20, width: 540, height: 960, ox: 0, oy: 0 };
  it('puts the centre in the middle and hides the far side', () => {
    const q = new Projector(view).project(toVec([106, 16]));
    expect(q.x).toBeCloseTo(270);
    expect(q.y).toBeCloseTo(480);
    expect(q.visible).toBe(true);
    expect(new Projector(view).project(toVec([-74, -16])).visible).toBe(false);
  });
  it('puts north above and east to the right when level', () => {
    const p = new Projector({ ...view, pitch: 0, bearing: 0 });
    expect(p.project(toVec([106, 18])).y).toBeLessThan(480);
    expect(p.project(toVec([108, 16])).x).toBeGreaterThan(270);
  });
});

describe('timeline', () => {
  it('is contiguous and copes with any number of stops', () => {
    for (const n of [0, 1, 2, 365]) {
      const t = buildTimeline(trip(Array.from({ length: n }, (_, i) => ({ ...SGN, id: `${i}`, lng: (i * 7) % 180 }))), []);
      t.segments.forEach((s, i) => { expect(s.end).toBeGreaterThan(s.start); if (i) expect(s.start).toBe(t.segments[i - 1].end); });
      expect(t.arrivals).toHaveLength(n);
    }
  });
  it('starts each track on arrival and runs it to the next one', () => {
    const tr = trip([SGN, HAN, SPA]);
    const tl = buildTimeline(tr, []);
    expect(musicCues(tr, tl)).toEqual([
      { id: 'lib:len-duong', start: 0, end: tl.arrivals[2] },
      { id: 'lib:nui-cao', start: tl.arrivals[2], end: tl.duration },
    ]);
  });
  it('counts the year', () => {
    const s = computeStats(trip([SGN, HAN, SPA, SGN]), []);
    expect(s).toMatchObject({ places: 3, countries: ['VN'], flights: 2, drives: 1 });
    expect(s.totalKm).toBeCloseTo(s.flightKm + s.driveKm);
  });
});

describe('camera', () => {
  it('moves smoothly through every mode, including across the Pacific', () => {
    for (const mode of ['cinematic', 'follow', 'overview'] as const) {
      const scene = new Scene(trip([SGN, HAN, SPA, SFO, SGN], mode), []);
      let prev = scene.view(0);
      let speed = 0;
      for (let t = 1 / 60; t <= scene.timeline.duration; t += 1 / 60) {
        const v = scene.view(t);
        expect(Object.values(v).flat().every(Number.isFinite)).toBe(true);
        const px = angleBetween(toVec(prev.center), toVec(v.center)) * (512 * 2 ** v.zoom) / (2 * Math.PI);
        // No cuts: the picture never slides or zooms by more than a small step, and speed never spikes.
        expect(px).toBeLessThan(60);
        expect(Math.abs(v.zoom - prev.zoom)).toBeLessThan(0.12);
        expect(Math.abs(px - speed)).toBeLessThan(8);
        prev = v;
        speed = px;
      }
    }
  });
});

it('keeps the vehicle in frame when a long flight leaves a tight cluster', () => {
  const kyoto = stop('Kyoto', 'JP', 135.768, 35.012, 'car');
  const osaka = stop('Osaka', 'JP', 135.502, 34.694);
  for (const camera of ['cinematic', 'follow'] as CameraMode[]) {
    const s = new Scene(trip([kyoto, osaka, SGN], camera), []);
    for (const leg of s.legs) for (let t = leg.start + 1; t < leg.end - 1; t += 1 / 30) {
      const { p, alt } = s.pointOn(leg, s.progress(leg, t));
      const q = new Projector(s.view(t)).project(p, alt);
      expect(q.visible && q.x > 20 && q.x < 520 && q.y > 60 && q.y < 900, `${camera} ${t}: ${q.x},${q.y}`).toBe(true);
    }
    const f = s.legs[1];
    for (let t = f.start; t < f.start + 1; t += 1 / 30) {
      const { p, alt } = s.pointOn(f, s.progress(f, t));
      const q = new Projector(s.view(t)).project(p, alt);
      expect(q.x > 0 && q.x < 540, `${camera} start ${t}: ${q.x}`).toBe(true);
    }
  }
});
