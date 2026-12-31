import { haversineKm, pathDistanceKm, samplePath } from './geo.js';

export const MODES = [
  { id: 'direct', label: 'Direct line' },
  { id: 'flight', label: 'Flight arc' },
  { id: 'driving', label: 'Driving' },
  { id: 'walking', label: 'Walking' },
  { id: 'cycling', label: 'Cycling' },
  { id: 'train', label: 'Train / transit' },
  { id: 'sea', label: 'Sea' },
];

export const ICONS = [
  { id: 'none', label: 'None' },
  { id: 'airplane', label: 'Airplane' },
  { id: 'paper-plane', label: 'Paper plane' },
  { id: 'car', label: 'Car' },
  { id: 'train', label: 'Train' },
  { id: 'boat', label: 'Boat' },
  { id: 'bike', label: 'Bike' },
  { id: 'walker', label: 'Walker' },
  { id: 'balloon', label: 'Balloon' },
  { id: 'helicopter', label: 'Helicopter' },
];

export const LEG_COLORS = [
  '#e25b3a',
  '#1f7a8c',
  '#d4a017',
  '#3d6b4f',
  '#7a4ea3',
  '#c43d6e',
  '#2c5aa0',
];

export const STORAGE_KEY = 'travel-wrapped-project-v1';

export function uid(prefix = 'id') {
  if (globalThis.crypto?.randomUUID) return `${prefix}-${crypto.randomUUID()}`;
  return `${prefix}-${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 8)}`;
}

export function defaultIconForMode(mode) {
  switch (mode) {
    case 'flight':
      return 'airplane';
    case 'driving':
      return 'car';
    case 'walking':
      return 'walker';
    case 'cycling':
      return 'bike';
    case 'train':
      return 'train';
    case 'sea':
      return 'boat';
    default:
      return 'paper-plane';
  }
}

export function defaultModeForDistance(km) {
  return km >= 350 ? 'flight' : 'driving';
}

export function emptyTrip() {
  return {
    version: 1,
    title: 'My year in travel',
    defaults: {
      mode: 'auto',
      icon: 'auto',
      iconSize: 1,
      color: LEG_COLORS[0],
    },
    places: [],
    legs: [],
  };
}

export function createPlace({ name, lat, lng, countryCode = '', countryName = '' }) {
  return {
    id: uid('place'),
    name: name || 'Dropped pin',
    lat,
    lng,
    countryCode: (countryCode || '').toUpperCase(),
    countryName: countryName || '',
  };
}

function previewCoordinates(from, to, mode) {
  if (mode === 'flight') return samplePath(from, to, 'flight', 64);
  return samplePath(from, to, 'direct', 24);
}

export function makeLeg(from, to, index, defaults, previous) {
  const distanceKm = haversineKm(from, to);
  const mode =
    previous?.mode ||
    (defaults.mode && defaults.mode !== 'auto'
      ? defaults.mode
      : defaultModeForDistance(distanceKm));
  const icon =
    previous?.icon ||
    (defaults.icon && defaults.icon !== 'auto'
      ? defaults.icon
      : defaultIconForMode(mode));
  const color = previous?.color || defaults.color || LEG_COLORS[index % LEG_COLORS.length];
  const iconSize = previous?.iconSize ?? defaults.iconSize ?? 1;
  const coordinates =
    previous?.coordinates?.length > 1
      ? previous.coordinates
      : previewCoordinates(from, to, mode);
  return {
    id: previous?.id || uid('leg'),
    fromId: from.id,
    toId: to.id,
    mode,
    icon,
    iconSize,
    color,
    coordinates,
    distanceKm: previous?.distanceKm ?? pathDistanceKm(coordinates) ?? distanceKm,
    routed: previous?.routed ?? (mode === 'direct' || mode === 'flight'),
    routeNote: previous?.routeNote || '',
    routing: false,
  };
}

export function rebuildLegs(trip) {
  const prevByPair = new Map(
    (trip.legs || []).map((leg) => [`${leg.fromId}>${leg.toId}`, leg]),
  );
  const legs = [];
  for (let i = 0; i < trip.places.length - 1; i += 1) {
    const from = trip.places[i];
    const to = trip.places[i + 1];
    const previous = prevByPair.get(`${from.id}>${to.id}`);
    legs.push(makeLeg(from, to, i, trip.defaults, previous));
  }
  return { ...trip, legs };
}

export function addPlace(trip, place) {
  return rebuildLegs({ ...trip, places: [...trip.places, place] });
}

export function removePlace(trip, placeId) {
  return rebuildLegs({
    ...trip,
    places: trip.places.filter((p) => p.id !== placeId),
  });
}

export function updatePlace(trip, placeId, patch) {
  return {
    ...trip,
    places: trip.places.map((p) => (p.id === placeId ? { ...p, ...patch } : p)),
  };
}

export function reorderPlaces(trip, fromIndex, toIndex) {
  const places = trip.places.slice();
  if (
    fromIndex < 0 ||
    toIndex < 0 ||
    fromIndex >= places.length ||
    toIndex >= places.length
  ) {
    return trip;
  }
  const [item] = places.splice(fromIndex, 1);
  places.splice(toIndex, 0, item);
  return rebuildLegs({ ...trip, places });
}

export function updateLeg(trip, legId, patch) {
  return {
    ...trip,
    legs: trip.legs.map((leg) => (leg.id === legId ? { ...leg, ...patch } : leg)),
  };
}

export function flagEmoji(countryCode) {
  const cc = (countryCode || '').toUpperCase();
  if (!/^[A-Z]{2}$/.test(cc)) return '🏳️';
  const base = 0x1f1e6;
  return String.fromCodePoint(
    base + cc.charCodeAt(0) - 65,
    base + cc.charCodeAt(1) - 65,
  );
}

export function loadTrip() {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return emptyTrip();
    const parsed = JSON.parse(raw);
    if (!parsed || !Array.isArray(parsed.places)) return emptyTrip();
    return rebuildLegs({ ...emptyTrip(), ...parsed, places: parsed.places });
  } catch {
    return emptyTrip();
  }
}

export function saveTrip(trip) {
  const payload = {
    version: 1,
    title: trip.title,
    defaults: trip.defaults,
    places: trip.places,
    legs: trip.legs.map((leg) => ({
      id: leg.id,
      fromId: leg.fromId,
      toId: leg.toId,
      mode: leg.mode,
      icon: leg.icon,
      iconSize: leg.iconSize,
      color: leg.color,
      coordinates: leg.coordinates,
      distanceKm: leg.distanceKm,
      routed: leg.routed,
      routeNote: leg.routeNote,
    })),
  };
  localStorage.setItem(STORAGE_KEY, JSON.stringify(payload));
}
