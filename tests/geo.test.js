import { describe, expect, it } from 'vitest';
import {
  haversineKm,
  pathDistanceKm,
  pointAlongPath,
  samplePath,
  slicePath,
} from '../src/geo.js';

describe('distance', () => {
  it('measures Paris to London at about 343 km', () => {
    const paris = { lat: 48.8566, lng: 2.3522 };
    const london = { lat: 51.5074, lng: -0.1278 };
    const km = haversineKm(paris, london);
    expect(km).toBeGreaterThan(330);
    expect(km).toBeLessThan(360);
  });

  it('sums a path from its segments', () => {
    const coords = [
      [2.3522, 48.8566],
      [4.8357, 45.764],
      [5.3698, 43.2965],
    ];
    const expected =
      haversineKm({ lng: 2.3522, lat: 48.8566 }, { lng: 4.8357, lat: 45.764 }) +
      haversineKm({ lng: 4.8357, lat: 45.764 }, { lng: 5.3698, lat: 43.2965 });
    expect(pathDistanceKm(coords)).toBeCloseTo(expected, 6);
  });

  it('places the midpoint of a direct path halfway along', () => {
    const path = samplePath(
      { lat: 0, lng: 0 },
      { lat: 0, lng: 10 },
      'direct',
      11,
    );
    const mid = pointAlongPath(path, 0.5);
    expect(mid.lng).toBeCloseTo(5, 1);
    expect(mid.lat).toBeCloseTo(0, 5);
    expect(slicePath(path, 0).length).toBe(1);
    expect(slicePath(path, 1)).toHaveLength(path.length);
  });
});
