const EARTH_KM = 6371;

export function toRad(deg) {
  return (deg * Math.PI) / 180;
}

export function toDeg(rad) {
  return (rad * 180) / Math.PI;
}

export function clamp(value, min, max) {
  return Math.min(max, Math.max(min, value));
}

export function lerp(a, b, t) {
  return a + (b - a) * t;
}

export function wrapLng(lng) {
  let x = lng;
  while (x > 180) x -= 360;
  while (x < -180) x += 360;
  return x;
}

export function haversineKm(a, b) {
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLat = lat2 - lat1;
  const dLng = toRad(b.lng - a.lng);
  const h =
    Math.sin(dLat / 2) ** 2 +
    Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLng / 2) ** 2;
  return 2 * EARTH_KM * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function pathDistanceKm(coords) {
  if (!coords || coords.length < 2) return 0;
  let total = 0;
  for (let i = 1; i < coords.length; i += 1) {
    total += haversineKm(
      { lng: coords[i - 1][0], lat: coords[i - 1][1] },
      { lng: coords[i][0], lat: coords[i][1] },
    );
  }
  return total;
}

export function bearingDeg(a, b) {
  const lat1 = toRad(a.lat);
  const lat2 = toRad(b.lat);
  const dLng = toRad(b.lng - a.lng);
  const y = Math.sin(dLng) * Math.cos(lat2);
  const x =
    Math.cos(lat1) * Math.sin(lat2) -
    Math.sin(lat1) * Math.cos(lat2) * Math.cos(dLng);
  return (toDeg(Math.atan2(y, x)) + 360) % 360;
}

export function easeInOut(t) {
  const x = clamp(t, 0, 1);
  return x < 0.5 ? 2 * x * x : 1 - (-2 * x + 2) ** 2 / 2;
}

export function easeOutCubic(t) {
  const x = clamp(t, 0, 1);
  return 1 - (1 - x) ** 3;
}

function lngLatToVec(lng, lat) {
  const λ = toRad(lng);
  const φ = toRad(lat);
  const cosφ = Math.cos(φ);
  return [cosφ * Math.cos(λ), cosφ * Math.sin(λ), Math.sin(φ)];
}

function vecToLngLat(v) {
  const hyp = Math.hypot(v[0], v[1]);
  return {
    lng: wrapLng(toDeg(Math.atan2(v[1], v[0]))),
    lat: toDeg(Math.atan2(v[2], hyp)),
  };
}

function slerp(a, b, t) {
  let dot = a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
  dot = clamp(dot, -1, 1);
  const omega = Math.acos(dot);
  if (omega < 1e-8) {
    return [
      lerp(a[0], b[0], t),
      lerp(a[1], b[1], t),
      lerp(a[2], b[2], t),
    ];
  }
  const so = Math.sin(omega);
  const s0 = Math.sin((1 - t) * omega) / so;
  const s1 = Math.sin(t * omega) / so;
  return [a[0] * s0 + b[0] * s1, a[1] * s0 + b[1] * s1, a[2] * s0 + b[2] * s1];
}

export function interpolateGreatCircle(a, b, t) {
  const va = lngLatToVec(a.lng, a.lat);
  const vb = lngLatToVec(b.lng, b.lat);
  return vecToLngLat(slerp(va, vb, clamp(t, 0, 1)));
}

export function interpolateDirect(a, b, t) {
  const x = clamp(t, 0, 1);
  let dLng = b.lng - a.lng;
  if (dLng > 180) dLng -= 360;
  if (dLng < -180) dLng += 360;
  return {
    lng: wrapLng(a.lng + dLng * x),
    lat: lerp(a.lat, b.lat, x),
  };
}

export function samplePath(from, to, kind, steps) {
  const n = Math.max(2, steps);
  const coords = [];
  for (let i = 0; i < n; i += 1) {
    const t = i / (n - 1);
    const p =
      kind === 'flight'
        ? interpolateGreatCircle(from, to, t)
        : interpolateDirect(from, to, t);
    coords.push([p.lng, p.lat]);
  }
  return coords;
}

export function pointAlongPath(coords, t) {
  if (!coords || coords.length === 0) {
    return { lng: 0, lat: 0, heading: 0 };
  }
  if (coords.length === 1) {
    return { lng: coords[0][0], lat: coords[0][1], heading: 0 };
  }
  const target = clamp(t, 0, 1) * pathDistanceKm(coords);
  let walked = 0;
  for (let i = 1; i < coords.length; i += 1) {
    const a = { lng: coords[i - 1][0], lat: coords[i - 1][1] };
    const b = { lng: coords[i][0], lat: coords[i][1] };
    const seg = haversineKm(a, b);
    if (walked + seg >= target || i === coords.length - 1) {
      const local = seg < 1e-9 ? 0 : (target - walked) / seg;
      const p = interpolateDirect(a, b, clamp(local, 0, 1));
      const heading = bearingDeg(a, b);
      return {
        lng: p.lng,
        lat: p.lat,
        heading: Number.isFinite(heading) ? heading : 0,
      };
    }
    walked += seg;
  }
  const last = coords[coords.length - 1];
  const prev = coords[coords.length - 2];
  return {
    lng: last[0],
    lat: last[1],
    heading: bearingDeg(
      { lng: prev[0], lat: prev[1] },
      { lng: last[0], lat: last[1] },
    ),
  };
}

export function slicePath(coords, t) {
  if (!coords || coords.length === 0) return [];
  if (t <= 0) return [coords[0]];
  if (t >= 1) return coords.map((c) => [c[0], c[1]]);
  const tip = pointAlongPath(coords, t);
  const target = t * pathDistanceKm(coords);
  const out = [coords[0]];
  let walked = 0;
  for (let i = 1; i < coords.length; i += 1) {
    const a = { lng: coords[i - 1][0], lat: coords[i - 1][1] };
    const b = { lng: coords[i][0], lat: coords[i][1] };
    const seg = haversineKm(a, b);
    if (walked + seg >= target) {
      out.push([tip.lng, tip.lat]);
      return out;
    }
    out.push([coords[i][0], coords[i][1]]);
    walked += seg;
  }
  return out;
}

export function boundsOf(coords) {
  if (!coords || coords.length === 0) {
    return { minLng: -20, minLat: -20, maxLng: 20, maxLat: 20 };
  }
  let minLng = Infinity;
  let minLat = Infinity;
  let maxLng = -Infinity;
  let maxLat = -Infinity;
  for (const [lng, lat] of coords) {
    minLng = Math.min(minLng, lng);
    minLat = Math.min(minLat, lat);
    maxLng = Math.max(maxLng, lng);
    maxLat = Math.max(maxLat, lat);
  }
  return { minLng, minLat, maxLng, maxLat };
}

export function centerOfBounds(bounds) {
  return {
    lng: (bounds.minLng + bounds.maxLng) / 2,
    lat: (bounds.minLat + bounds.maxLat) / 2,
  };
}

export function zoomForSpan(latSpan, lngSpan) {
  const span = Math.max(latSpan, lngSpan, 0.02);
  return clamp(Math.log2(360 / span) - 0.55, 1.4, 13.5);
}

export function zoomForCoords(coords) {
  const b = boundsOf(coords);
  return zoomForSpan(b.maxLat - b.minLat, Math.abs(b.maxLng - b.minLng));
}

export function formatDistance(km) {
  if (!Number.isFinite(km)) return '—';
  if (km < 10) return `${km.toFixed(1)} km`;
  if (km < 100) return `${km.toFixed(1)} km`;
  return `${Math.round(km)} km`;
}

export function formatTime(seconds) {
  const s = Math.max(0, seconds);
  const m = Math.floor(s / 60);
  const rem = Math.floor(s % 60);
  return `${m}:${String(rem).padStart(2, '0')}`;
}
