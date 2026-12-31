import { describe, expect, it } from 'vitest';
import { History, reorderList } from '../src/history.js';
import { addPlace, createPlace, emptyTrip, reorderPlaces } from '../src/trip.js';

describe('reorder and undo', () => {
  it('reorders a list without mutating the original', () => {
    const original = ['Nice', 'Tallinn', 'Riga'];
    const next = reorderList(original, 0, 2);
    expect(next).toEqual(['Tallinn', 'Riga', 'Nice']);
    expect(original).toEqual(['Nice', 'Tallinn', 'Riga']);
  });

  it('reorders trip places and rebuilds legs', () => {
    let trip = emptyTrip();
    trip = addPlace(trip, createPlace({ name: 'Nice', lat: 43.7, lng: 7.26, countryCode: 'FR' }));
    trip = addPlace(trip, createPlace({ name: 'Tallinn', lat: 59.4, lng: 24.75, countryCode: 'EE' }));
    trip = addPlace(trip, createPlace({ name: 'Riga', lat: 56.95, lng: 24.1, countryCode: 'LV' }));
    const moved = reorderPlaces(trip, 2, 0);
    expect(moved.places.map((p) => p.name)).toEqual(['Riga', 'Nice', 'Tallinn']);
    expect(moved.legs).toHaveLength(2);
    expect(moved.legs[0].fromId).toBe(moved.places[0].id);
    expect(moved.legs[0].toId).toBe(moved.places[1].id);
  });

  it('undoes and redoes trip edits', () => {
    const history = new History(emptyTrip());
    const withNice = addPlace(
      history.present,
      createPlace({ name: 'Nice', lat: 43.7, lng: 7.26, countryCode: 'FR' }),
    );
    history.push(withNice);
    const withBoth = addPlace(
      history.present,
      createPlace({ name: 'Riga', lat: 56.95, lng: 24.1, countryCode: 'LV' }),
    );
    history.push(withBoth);
    expect(history.present.places).toHaveLength(2);
    history.undo();
    expect(history.present.places.map((p) => p.name)).toEqual(['Nice']);
    history.undo();
    expect(history.present.places).toHaveLength(0);
    history.redo();
    expect(history.present.places.map((p) => p.name)).toEqual(['Nice']);
    history.push(withBoth);
    expect(history.canRedo).toBe(false);
  });
});
