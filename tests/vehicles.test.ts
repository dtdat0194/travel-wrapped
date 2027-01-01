import { describe, expect, it } from 'vitest';
import type { BufferGeometry } from 'three';
import { bodyGeometry, cabinGeometry } from '../src/vehicles/car';
import { fuselageGeometry, planeAccent, surface, wingSections } from '../src/vehicles/plane';
import { groundYaw, viewTilt } from '../src/vehicles/pose';

describe('vehicle pose', () => {
  it('projects the ground yaw back onto the requested screen heading', () => {
    for (const tilt of [0, 25, 40, 60, 85]) for (let h = -180; h < 180; h += 15) {
      const t = viewTilt('car', tilt), g = groundYaw(h, t);
      const shown = Math.atan2(Math.sin(g), Math.cos(g) * Math.cos(t)) * 180 / Math.PI;
      expect(Math.cos((shown - h) * Math.PI / 180)).toBeCloseTo(1, 6);
    }
  });
  it('keeps the car at least 25 degrees off vertical', () => {
    expect(viewTilt('car', 0) * 180 / Math.PI).toBeGreaterThanOrEqual(25);
    expect(viewTilt('car', 60)).toBeGreaterThan(viewTilt('car', 40));
  });
});

describe('vehicle geometry', () => {
  const size = (g: BufferGeometry) => {
    for (const a of ['position', 'normal']) expect(Array.from(g.getAttribute(a).array).every(Number.isFinite)).toBe(true);
    g.computeBoundingBox();
    const b = g.boundingBox!;
    return [b.max.x - b.min.x, b.max.y - b.min.y, b.max.z - b.min.z];
  };
  it('has the expected proportions', () => {
    expect(size(fuselageGeometry())[1]).toBeCloseTo(10, 1);
    expect(size(bodyGeometry())[1]).toBeCloseTo(4.28, 1);
    expect(size(cabinGeometry())[0]).toBeLessThan(size(bodyGeometry())[0]);
    size(surface(wingSections()));
  });
  it('mirrors wings', () => {
    const r = surface(wingSections()), l = surface(wingSections(), true);
    expect(l.getAttribute('position').getX(5)).toBeCloseTo(-r.getAttribute('position').getX(5));
    expect(l.getAttribute('normal').getZ(5)).toBeCloseTo(r.getAttribute('normal').getZ(5));
  });
  it('gives white planes a visible accent and keeps other colours', () => {
    expect(planeAccent('#FFFFFF').getHexString()).not.toBe('ffffff');
    expect(planeAccent('#FFC800').getHexString()).toBe('ffc800');
  });
});
