const NOMINATIM = 'https://nominatim.openstreetmap.org';
const MIN_INTERVAL_MS = 1100;

let lastRequestAt = 0;
let chain = Promise.resolve();
const cache = new Map();

function enqueue(task) {
  const run = chain.then(task, task);
  chain = run.catch(() => {});
  return run;
}

async function waitTurn() {
  const wait = Math.max(0, MIN_INTERVAL_MS - (Date.now() - lastRequestAt));
  if (wait) await new Promise((resolve) => setTimeout(resolve, wait));
  lastRequestAt = Date.now();
}

async function nominatim(path) {
  return enqueue(async () => {
    if (cache.has(path)) return cache.get(path);
    await waitTurn();
    const response = await fetch(`${NOMINATIM}${path}`, {
      headers: { Accept: 'application/json' },
    });
    if (!response.ok) {
      throw new Error(`Geocoder returned ${response.status}`);
    }
    const data = await response.json();
    cache.set(path, data);
    return data;
  });
}

function countryFrom(item) {
  const address = item.address || {};
  return {
    countryCode: (address.country_code || '').toUpperCase(),
    countryName: address.country || '',
  };
}

function nameFromSearch(item) {
  const address = item.address || {};
  const type = item.addresstype || item.type;
  if (['city', 'town', 'village', 'municipality', 'hamlet'].includes(type)) {
    return item.name || address.city || address.town || address.village || 'Place';
  }
  return (
    item.name ||
    address.city ||
    address.town ||
    address.village ||
    item.display_name?.split(',')[0] ||
    'Place'
  );
}

function searchRank(item) {
  const type = item.addresstype || item.type || '';
  if (['city', 'town', 'village', 'municipality'].includes(type)) return 0;
  if (item.category === 'place' || item.class === 'place' || item.class === 'boundary') return 1;
  return 2;
}

function nameFromReverse(item, lat, lng) {
  const address = item.address || {};
  return (
    item.name ||
    address.city ||
    address.town ||
    address.village ||
    address.municipality ||
    address.county ||
    address.state ||
    item.display_name?.split(',')[0] ||
    `${lat.toFixed(3)}, ${lng.toFixed(3)}`
  );
}

export async function searchPlaces(query) {
  const q = query.trim();
  if (q.length < 2) return [];
  const path = `/search?q=${encodeURIComponent(q)}&format=jsonv2&addressdetails=1&limit=6`;
  const results = [...(await nominatim(path) || [])].sort(
    (a, b) => searchRank(a) - searchRank(b),
  );
  return results.map((item) => {
    const country = countryFrom(item);
    return {
      name: nameFromSearch(item),
      detail: item.display_name,
      lat: Number(item.lat),
      lng: Number(item.lon),
      ...country,
    };
  });
}

export async function reversePlace(lat, lng) {
  const path = `/reverse?lat=${encodeURIComponent(lat)}&lon=${encodeURIComponent(lng)}&format=jsonv2&addressdetails=1&zoom=12`;
  try {
    const item = await nominatim(path);
    if (!item || item.error) {
      return {
        name: `${lat.toFixed(3)}, ${lng.toFixed(3)}`,
        lat,
        lng,
        countryCode: '',
        countryName: '',
      };
    }
    return {
      name: nameFromReverse(item, lat, lng),
      lat,
      lng,
      ...countryFrom(item),
    };
  } catch {
    return {
      name: `${lat.toFixed(3)}, ${lng.toFixed(3)}`,
      lat,
      lng,
      countryCode: '',
      countryName: '',
    };
  }
}
