import { haversineKm, pathDistanceKm, samplePath } from './geo.js';

const ROUTERS = {
  driving: [
    'https://routing.openstreetmap.de/routed-car/route/v1/driving',
    'https://router.project-osrm.org/route/v1/driving',
  ],
  walking: ['https://routing.openstreetmap.de/routed-foot/route/v1/foot'],
  cycling: ['https://routing.openstreetmap.de/routed-bike/route/v1/bike'],
};

function fallbackPath(from, to, mode) {
  const kind = mode === 'flight' ? 'flight' : 'direct';
  const steps = mode === 'flight' ? 64 : 24;
  return samplePath(from, to, kind, steps);
}

function fallbackNote(mode) {
  if (mode === 'train') {
    return 'No free train router is available, so this leg uses a direct line.';
  }
  if (mode === 'sea') {
    return 'No free sea router is available, so this leg uses a direct line.';
  }
  if (mode === 'direct' || mode === 'flight') return '';
  return 'The routing service did not return a path, so this leg uses a direct line.';
}

async function fetchRoute(base, from, to) {
  const url = `${base}/${from.lng},${from.lat};${to.lng},${to.lat}?overview=full&geometries=geojson`;
  const response = await fetch(url);
  if (!response.ok) throw new Error(`Router ${response.status}`);
  const data = await response.json();
  const coords = data?.routes?.[0]?.geometry?.coordinates;
  if (!coords || coords.length < 2) throw new Error('Empty route');
  return {
    coordinates: coords,
    distanceKm: (data.routes[0].distance || 0) / 1000,
  };
}

export async function resolveLegPath(from, to, mode) {
  if (mode === 'direct' || mode === 'flight') {
    const coordinates = fallbackPath(from, to, mode);
    return {
      coordinates,
      distanceKm: pathDistanceKm(coordinates),
      routed: true,
      routeNote: '',
    };
  }

  const routers = ROUTERS[mode] || [];
  for (const base of routers) {
    try {
      const route = await fetchRoute(base, from, to);
      return {
        coordinates: route.coordinates,
        distanceKm: route.distanceKm || pathDistanceKm(route.coordinates),
        routed: true,
        routeNote: '',
      };
    } catch {
      // Try the next keyless router, then fall back to a direct line.
    }
  }

  const coordinates = fallbackPath(from, to, 'direct');
  return {
    coordinates,
    distanceKm: haversineKm(from, to),
    routed: false,
    routeNote: fallbackNote(mode),
  };
}
