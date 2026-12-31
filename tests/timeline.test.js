import { describe, expect, it } from 'vitest';
import { addPlace, createPlace, emptyTrip, rebuildLegs } from '../src/trip.js';
import { buildTimeline, findSegment, stateAt } from '../src/timeline.js';

function sampleTrip() {
  let trip = emptyTrip();
  trip = addPlace(
    trip,
    createPlace({ name: 'Nice', lat: 43.7102, lng: 7.262, countryCode: 'FR' }),
  );
  trip = addPlace(
    trip,
    createPlace({ name: 'Tallinn', lat: 59.437, lng: 24.7536, countryCode: 'EE' }),
  );
  trip = addPlace(
    trip,
    createPlace({ name: 'Riga', lat: 56.9496, lng: 24.1052, countryCode: 'LV' }),
  );
  return rebuildLegs(trip);
}

describe('timeline', () => {
  it('builds intro, stops, gaps, legs, and outro', () => {
    const trip = sampleTrip();
    const timeline = buildTimeline(trip);
    const types = timeline.segments.map((s) => s.type);
    expect(types[0]).toBe('intro');
    expect(types.at(-1)).toBe('outro');
    expect(types.filter((t) => t === 'stop')).toHaveLength(3);
    expect(types.filter((t) => t === 'leg')).toHaveLength(2);
    expect(types.filter((t) => t === 'gap')).toHaveLength(2);
    expect(timeline.total).toBeGreaterThan(8);
  });

  it('maps time to a deterministic animation state', () => {
    const trip = sampleTrip();
    const timeline = buildTimeline(trip);
    const intro = stateAt(0, trip, timeline);
    expect(intro.phase).toBe('intro');

    const firstStop = timeline.segments.find((s) => s.type === 'stop' && s.index === 0);
    const stopState = stateAt(firstStop.start + 0.4, trip, timeline);
    expect(stopState.phase).toBe('stop');
    expect(stopState.label.name).toBe('Nice');

    const firstLeg = timeline.segments.find((s) => s.type === 'leg' && s.index === 0);
    const mid = firstLeg.start + firstLeg.duration / 2;
    const a = stateAt(mid, trip, timeline);
    const b = stateAt(mid, trip, timeline);
    expect(a.phase).toBe('leg');
    expect(a.vehicle).toBeTruthy();
    expect(a.vehicle.lng).toBeCloseTo(b.vehicle.lng, 8);
    expect(a.vehicle.lat).toBeCloseTo(b.vehicle.lat, 8);
    expect(a.lines.at(-1).progress).toBeGreaterThan(0.2);
    expect(a.lines.at(-1).progress).toBeLessThan(0.8);

    const later = stateAt(firstLeg.start + firstLeg.duration * 0.85, trip, timeline);
    expect(later.label.name).toBe('Tallinn');
    expect(later.vehicle.lng).not.toBeCloseTo(a.vehicle.lng, 2);
  });

  it('clamps scrubbing to the timeline ends', () => {
    const trip = sampleTrip();
    const timeline = buildTimeline(trip);
    expect(findSegment(timeline, -4).segment.type).toBe('intro');
    expect(findSegment(timeline, timeline.total + 9).segment.type).toBe('outro');
    expect(stateAt(timeline.total, trip, timeline).phase).toBe('outro');
  });
});
