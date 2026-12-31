import {
  boundsOf,
  centerOfBounds,
  clamp,
  easeInOut,
  easeOutCubic,
  lerp,
  pathDistanceKm,
  pointAlongPath,
  slicePath,
  zoomForCoords,
} from './geo.js';

export const TIMING = {
  intro: 2.6,
  stop: 1.7,
  gap: 0.75,
  outro: 2.8,
  flyingMin: 1.6,
  flyingMax: 3.4,
  drivingMin: 1.8,
  drivingMax: 3.6,
};

export function legDuration(leg) {
  const km = leg?.distanceKm || pathDistanceKm(leg?.coordinates || []);
  const flying = leg?.mode === 'flight' || leg?.mode === 'direct';
  const min = flying ? TIMING.flyingMin : TIMING.drivingMin;
  const max = flying ? TIMING.flyingMax : TIMING.drivingMax;
  const span = flying ? 4500 : 400;
  const t = clamp(Math.log10(Math.max(km, 1)) / Math.log10(span), 0, 1);
  return lerp(min, max, t);
}

export function buildTimeline(trip) {
  const places = trip.places || [];
  const legs = trip.legs || [];
  const segments = [];
  let t = 0;

  const push = (segment) => {
    const start = t;
    const end = t + segment.duration;
    segments.push({ ...segment, start, end });
    t = end;
  };

  push({ type: 'intro', duration: TIMING.intro });

  for (let i = 0; i < places.length; i += 1) {
    push({ type: 'stop', index: i, duration: TIMING.stop });
    if (i < legs.length) {
      push({ type: 'gap', index: i, duration: TIMING.gap });
      push({ type: 'leg', index: i, duration: legDuration(legs[i]) });
    }
  }

  push({ type: 'outro', duration: TIMING.outro });
  return { segments, total: t };
}

export function findSegment(timeline, time) {
  const t = clamp(time, 0, timeline.total);
  for (const segment of timeline.segments) {
    if (t < segment.end || segment === timeline.segments[timeline.segments.length - 1]) {
      const local = segment.duration <= 0 ? 1 : clamp((t - segment.start) / segment.duration, 0, 1);
      return { segment, local, time: t };
    }
  }
  const last = timeline.segments[timeline.segments.length - 1];
  return { segment: last, local: 1, time: t };
}

function stopZoom() {
  return 10.4;
}

function tripCoords(trip) {
  const coords = [];
  for (const place of trip.places) coords.push([place.lng, place.lat]);
  for (const leg of trip.legs) {
    for (const c of leg.coordinates || []) coords.push(c);
  }
  return coords;
}

function overviewCamera(trip) {
  if (!trip.places.length) {
    return { center: [10, 25], zoom: 1.8 };
  }
  const coords = tripCoords(trip);
  const bounds = boundsOf(coords);
  const center = centerOfBounds(bounds);
  const zoom = trip.places.length === 1 ? 8.6 : Math.max(1.8, zoomForCoords(coords) - 0.35);
  return { center: [center.lng, center.lat], zoom };
}

function placeCamera(place, zoom = stopZoom()) {
  return { center: [place.lng, place.lat], zoom };
}

function mixCamera(a, b, t) {
  return {
    center: [lerp(a.center[0], b.center[0], t), lerp(a.center[1], b.center[1], t)],
    zoom: lerp(a.zoom, b.zoom, t),
  };
}

function completedLines(trip, upToLeg, current) {
  const lines = [];
  for (let i = 0; i < trip.legs.length; i += 1) {
    const leg = trip.legs[i];
    if (i < upToLeg) {
      lines.push({
        index: i,
        color: leg.color,
        coordinates: leg.coordinates,
        progress: 1,
      });
    } else if (i === upToLeg && current) {
      lines.push(current);
    }
  }
  return lines;
}

export function stateAt(time, trip, timeline = buildTimeline(trip)) {
  const { segment, local, time: t } = findSegment(timeline, time);
  const places = trip.places;
  const overview = overviewCamera(trip);
  const eased = easeInOut(local);

  const base = {
    time: t,
    total: timeline.total,
    segment,
    local,
    phase: segment.type,
    camera: overview,
    vehicle: null,
    lines: [],
    label: null,
    markersVisible: places.map(() => true),
    introOpacity: 0,
    outroOpacity: 0,
    overlayTitle: '',
    overlaySubtitle: '',
  };

  if (!places.length) {
    return {
      ...base,
      introOpacity: segment.type === 'intro' ? 1 - easeOutCubic(local) * 0.15 : 0,
      overlayTitle: trip.title || 'Travel Wrapped',
      overlaySubtitle: 'Add places to begin',
      camera: overview,
    };
  }

  if (segment.type === 'intro') {
    const first = places[0];
    const start = {
      center: overview.center,
      zoom: Math.min(overview.zoom, 2.4),
    };
    const end = placeCamera(first, 8.8);
    return {
      ...base,
      camera: mixCamera(start, end, eased),
      introOpacity: 1 - easeOutCubic(Math.max(0, local - 0.35) / 0.65),
      overlayTitle: trip.title || 'Travel Wrapped',
      overlaySubtitle: `${places.length} ${places.length === 1 ? 'place' : 'places'}`,
      markersVisible: places.map((_, i) => i === 0 && local > 0.55),
    };
  }

  if (segment.type === 'stop') {
    const place = places[segment.index];
    const arrivedLeg = segment.index > 0 ? trip.legs[segment.index - 1] : null;
    const vehicle = arrivedLeg
      ? {
          lng: place.lng,
          lat: place.lat,
          heading: pointAlongPath(arrivedLeg.coordinates, 1).heading,
          icon: arrivedLeg.icon,
          size: arrivedLeg.iconSize,
          visible: arrivedLeg.icon !== 'none',
        }
      : null;
    return {
      ...base,
      camera: placeCamera(place, stopZoom() - 0.15 * Math.sin(local * Math.PI)),
      vehicle,
      lines: completedLines(trip, segment.index, null),
      label: {
        placeIndex: segment.index,
        name: place.name,
        countryCode: place.countryCode,
        lng: place.lng,
        lat: place.lat,
        opacity: easeOutCubic(Math.min(1, local / 0.25)),
      },
      markersVisible: places.map((_, i) => i <= segment.index),
    };
  }

  if (segment.type === 'gap') {
    const place = places[segment.index];
    const nextLeg = trip.legs[segment.index];
    return {
      ...base,
      camera: placeCamera(place, stopZoom()),
      vehicle: nextLeg
        ? {
            lng: place.lng,
            lat: place.lat,
            heading: pointAlongPath(nextLeg.coordinates, 0).heading,
            icon: nextLeg.icon,
            size: nextLeg.iconSize,
            visible: nextLeg.icon !== 'none',
          }
        : null,
      lines: completedLines(trip, segment.index, null),
      label: {
        placeIndex: segment.index,
        name: place.name,
        countryCode: place.countryCode,
        lng: place.lng,
        lat: place.lat,
        opacity: 1 - easeInOut(local),
      },
      markersVisible: places.map((_, i) => i <= segment.index),
    };
  }

  if (segment.type === 'leg') {
    const leg = trip.legs[segment.index];
    const from = places[segment.index];
    const to = places[segment.index + 1];
    const progress = easeInOut(local);
    const point = pointAlongPath(leg.coordinates, progress);
    const drawn = slicePath(leg.coordinates, progress);
    const legZoom = Math.max(2.2, zoomForCoords(leg.coordinates) - 0.15);
    const followZoom = lerp(stopZoom(), legZoom, Math.sin(progress * Math.PI) * 0.85 + 0.15);
    const destLabelOpacity = progress > 0.62 ? easeOutCubic((progress - 0.62) / 0.38) : 0;
    return {
      ...base,
      camera: {
        center: [point.lng, point.lat],
        zoom: followZoom,
      },
      vehicle: {
        lng: point.lng,
        lat: point.lat,
        heading: point.heading,
        icon: leg.icon,
        size: leg.iconSize,
        visible: leg.icon !== 'none',
      },
      lines: completedLines(trip, segment.index, {
        index: segment.index,
        color: leg.color,
        coordinates: drawn,
        progress,
      }),
      label:
        destLabelOpacity > 0
          ? {
              placeIndex: segment.index + 1,
              name: to.name,
              countryCode: to.countryCode,
              lng: to.lng,
              lat: to.lat,
              opacity: destLabelOpacity,
            }
          : {
              placeIndex: segment.index,
              name: from.name,
              countryCode: from.countryCode,
              lng: from.lng,
              lat: from.lat,
              opacity: 1 - progress,
            },
      markersVisible: places.map((_, i) => i <= segment.index + 1),
    };
  }

  const last = places[places.length - 1];
  const outroCam = mixCamera(placeCamera(last, 8.2), overview, eased);
  return {
    ...base,
    camera: outroCam,
    vehicle: null,
    lines: completedLines(trip, trip.legs.length, null),
    markersVisible: places.map(() => true),
    outroOpacity: easeOutCubic(local),
    overlayTitle: trip.title || 'Travel Wrapped',
    overlaySubtitle: `${places.length} places · ${trip.legs.length} legs`,
    label: null,
  };
}

export function stopTimestamp(timeline, placeIndex) {
  const stop = timeline.segments.find((s) => s.type === 'stop' && s.index === placeIndex);
  return stop ? stop.start : 0;
}
