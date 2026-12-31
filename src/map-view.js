import { LngLatBounds, Map, Marker, NavigationControl, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import { vehicleMarkup } from './vehicles.js';
import { flagEmoji } from './trip.js';

setWorkerUrl(workerUrl);

const STYLE_URL = 'https://tiles.openfreemap.org/styles/liberty';

export function createMap(container) {
  const map = new Map({
    container,
    style: STYLE_URL,
    center: [12, 28],
    zoom: 1.7,
    attributionControl: true,
  });
  map.addControl(new NavigationControl({ showCompass: false }), 'bottom-right');
  return map;
}

function emptyCollection() {
  return { type: 'FeatureCollection', features: [] };
}

export function ensureLayers(map) {
  if (map.getSource('tw-routes')) return;
  map.addSource('tw-routes', { type: 'geojson', data: emptyCollection() });
  map.addSource('tw-stops', { type: 'geojson', data: emptyCollection() });
  map.addLayer({
    id: 'tw-routes-glow',
    type: 'line',
    source: 'tw-routes',
    paint: {
      'line-color': ['get', 'color'],
      'line-width': 8,
      'line-opacity': 0.22,
      'line-blur': 1.2,
    },
    layout: { 'line-cap': 'round', 'line-join': 'round' },
  });
  map.addLayer({
    id: 'tw-routes-line',
    type: 'line',
    source: 'tw-routes',
    paint: {
      'line-color': ['get', 'color'],
      'line-width': 3.2,
      'line-opacity': 0.95,
    },
    layout: { 'line-cap': 'round', 'line-join': 'round' },
  });
  map.addLayer({
    id: 'tw-stops-circle',
    type: 'circle',
    source: 'tw-stops',
    paint: {
      'circle-radius': 6,
      'circle-color': '#fffaf3',
      'circle-stroke-width': 2.5,
      'circle-stroke-color': '#c4532a',
    },
  });
}

function lineFeatures(lines) {
  return {
    type: 'FeatureCollection',
    features: (lines || [])
      .filter((line) => line.coordinates && line.coordinates.length >= 2)
      .map((line) => ({
        type: 'Feature',
        properties: { color: line.color, index: line.index },
        geometry: { type: 'LineString', coordinates: line.coordinates },
      })),
  };
}

function stopFeatures(places, visible) {
  return {
    type: 'FeatureCollection',
    features: places
      .map((place, index) => ({ place, index }))
      .filter(({ index }) => !visible || visible[index])
      .map(({ place, index }) => ({
        type: 'Feature',
        properties: { index, name: place.name },
        geometry: { type: 'Point', coordinates: [place.lng, place.lat] },
      })),
  };
}

export function renderEditMap(map, trip) {
  ensureLayers(map);
  const lines = trip.legs.map((leg, index) => ({
    index,
    color: leg.color,
    coordinates: leg.coordinates,
  }));
  map.getSource('tw-routes').setData(lineFeatures(lines));
  map.getSource('tw-stops').setData(stopFeatures(trip.places, null));
}

export function renderAnimationMap(map, trip, state) {
  ensureLayers(map);
  map.getSource('tw-routes').setData(lineFeatures(state.lines));
  map.getSource('tw-stops').setData(stopFeatures(trip.places, state.markersVisible));
  map.jumpTo({
    center: state.camera.center,
    zoom: state.camera.zoom,
    bearing: 0,
    pitch: 0,
  });
}

export function fitTrip(map, trip) {
  if (!trip.places.length) {
    map.easeTo({ center: [12, 28], zoom: 1.7, duration: 600 });
    return;
  }
  if (trip.places.length === 1) {
    map.easeTo({
      center: [trip.places[0].lng, trip.places[0].lat],
      zoom: 8.5,
      duration: 700,
    });
    return;
  }
  const bounds = new LngLatBounds();
  for (const place of trip.places) bounds.extend([place.lng, place.lat]);
  for (const leg of trip.legs) {
    for (const coord of leg.coordinates || []) bounds.extend(coord);
  }
  map.fitBounds(bounds, { padding: 80, duration: 700, maxZoom: 10 });
}

export function createVehicleMarker(map) {
  const el = document.createElement('div');
  el.className = 'vehicle-marker';
  const marker = new Marker({
    element: el,
    rotationAlignment: 'map',
    pitchAlignment: 'map',
  })
    .setLngLat([0, 0])
    .addTo(map);
  marker.getElement().style.display = 'none';
  return { marker, el };
}

export function updateVehicleMarker(handle, vehicle) {
  if (!handle) return;
  if (!vehicle || !vehicle.visible) {
    handle.el.style.display = 'none';
    return;
  }
  handle.el.style.display = 'block';
  handle.el.innerHTML = vehicleMarkup(vehicle.icon, vehicle.size);
  handle.marker.setLngLat([vehicle.lng, vehicle.lat]);
  handle.marker.setRotation(vehicle.heading || 0);
}

export function createLabelMarker(map) {
  const el = document.createElement('div');
  el.className = 'label-pill';
  const marker = new Marker({
    element: el,
    anchor: 'bottom',
    offset: [0, -16],
  })
    .setLngLat([0, 0])
    .addTo(map);
  marker.getElement().style.display = 'none';
  return { marker, el };
}

export function updateLabelMarker(handle, label, anchor = null) {
  if (!handle) return;
  if (!label || label.opacity <= 0.02) {
    handle.el.style.display = 'none';
    return;
  }
  handle.el.style.display = 'flex';
  handle.el.style.opacity = String(label.opacity);
  handle.el.innerHTML = `<span class="label-flag">${flagEmoji(label.countryCode)}</span><span>${escapeHtml(label.name)}</span>`;
  const lng = anchor?.lng ?? label.lng;
  const lat = anchor?.lat ?? label.lat;
  handle.marker.setOffset(anchor ? [0, -34] : [0, -16]);
  handle.marker.setLngLat([lng, lat]);
}

function escapeHtml(value) {
  return String(value)
    .replaceAll('&', '&amp;')
    .replaceAll('<', '&lt;')
    .replaceAll('>', '&gt;')
    .replaceAll('"', '&quot;');
}
