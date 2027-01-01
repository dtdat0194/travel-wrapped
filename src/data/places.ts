import type { LngLat, Place } from '../types';
import { abortError, getJson, sleep } from './net';
import { fold } from './text';

export { parsePlaceList } from './text';

const MAX = 8;

// ---------------------------------------------------------------- countries
const SHORT: Record<string, string> = { HK: 'Hong Kong', MO: 'Macau', TW: 'Taiwan', CD: 'DR Congo', XK: 'Kosovo' };
const names = (lang: string) => { try { return new Intl.DisplayNames([lang], { type: 'region', fallback: 'none' }); } catch { return null; } };
const viNames = names('vi'), enNames = names('en');
const lookup = (d: Intl.DisplayNames | null, iso: string) => { try { return d?.of(iso) ?? ''; } catch { return ''; } };

/** English country name, '' for an unknown code. */
export function countryName(iso2: string): string {
  const iso = iso2.toUpperCase();
  return SHORT[iso] ?? lookup(enNames, iso);
}
const countryKeys = new Map<string, string[]>();
function countryMatches(iso: string, folded: string): boolean {
  let keys = countryKeys.get(iso);
  if (!keys) countryKeys.set(iso, keys = [countryName(iso), lookup(viNames, iso), lookup(enNames, iso), iso].map(fold).filter(Boolean));
  return keys.some(k => k === folded || (folded.length >= 3 && k.startsWith(folded)));
}

// ---------------------------------------------------------------- local cities
/** name, iso2, lng, lat, rank, "alias|alias", region */
type Row = [string, string, number, number, number, string?, string?];
interface City { place: Place; rank: number; keys: string[]; lower: string }
let cities: Promise<City[]> | undefined;

/** Loads the city list; call early to warm it up. A failed load is retried next time. */
export function loadCities(): Promise<City[]> {
  return cities ??= getJson<Row[]>(`${import.meta.env.BASE_URL}data/cities.json`, { timeout: 15000 })
    .then(rows => rows.map(([name, country, lng, lat, rank, alias, region]) => ({
      place: { name, country, lng, lat, detail: [region, countryName(country)].filter(Boolean).join(', ') },
      rank, lower: name.toLowerCase(),
      keys: [name, ...(alias ? alias.split('|') : [])].map(fold),
    })))
    .catch(() => { cities = undefined; return []; });
}

function matchCities(list: City[], q: string): City[] {
  const [head, ...rest] = q.split(',');
  const f = fold(head), tight = f.replace(/ /g, ''), where = fold(rest.join(' ')), raw = head.trim().toLowerCase();
  if (!f) return [];
  const hits: { c: City; s: number }[] = [];
  for (const c of list) {
    let s = 0;
    c.keys.forEach((k, i) => {
      const v = k === f ? 1000 : k.startsWith(f) ? 700
        : tight.length >= 3 && k.replace(/ /g, '') === tight ? 950
        : tight.length >= 4 && k.replace(/ /g, '').startsWith(tight) ? 650
        : f.length >= 2 && k.includes(' ' + f) ? 450 : 0;
      if (v) s = Math.max(s, v - (i ? 20 : 0));
    });
    if (!s && f.length >= 4 && countryMatches(c.place.country, f)) s = 250; // "Nhật Bản" lists its big cities
    if (!s) continue;
    if (c.lower.startsWith(raw)) s += 60; // typed with the right diacritics
    if (where) s += countryMatches(c.place.country, where) || fold(c.place.detail ?? '').includes(where) ? 150 : -400;
    if (s > 0) hits.push({ c, s: s + c.rank * 3 });
  }
  return hits.sort((a, b) => b.s - a.s).slice(0, MAX).map(h => h.c);
}

/** Built-in cities only: no network after the first load. Use it to show results while searchPlaces is still running. */
export async function searchLocal(q: string): Promise<Place[]> {
  return matchCities(await loadCities(), q).map(c => ({ ...c.place }));
}

// ---------------------------------------------------------------- shared OSM helpers
const km = (a: Place | LngLat, b: Place | LngLat) => {
  const [x1, y1] = Array.isArray(a) ? a : [a.lng, a.lat], [x2, y2] = Array.isArray(b) ? b : [b.lng, b.lat];
  let dx = Math.abs(x1 - x2); if (dx > 180) dx = 360 - dx;
  return 111.2 * Math.hypot(dx * Math.cos((y1 + y2) * Math.PI / 360), y1 - y2);
};
/** OSM files these under CN. */
function fixCountry(cc: string | undefined, ...context: (string | undefined)[]): string {
  const iso = (cc ?? '').toUpperCase();
  if (iso !== 'CN') return iso;
  const s = context.filter(Boolean).join(' ');
  if (/hong ?kong|hồng kông|香港/i.test(s)) return 'HK';
  if (/maca[uo]|ma cao|澳門|澳门/i.test(s)) return 'MO';
  if (/taiwan|đài loan|臺灣|台灣|台湾/i.test(s)) return 'TW';
  return iso;
}
/** Vietnamese letters only; é, ö or ç in other languages stay. */
const VIETNAMESE = /[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;
/** "Đà Lạt" -> "Da Lat", the way English maps write it. */
export const plain = (s: string) => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
const ENGLISH: Record<string, string> = { 'ho chi minh': 'Ho Chi Minh City', 'tp ho chi minh': 'Ho Chi Minh City', 'ho chi minh city': 'Ho Chi Minh City', 'ha noi': 'Hanoi', haiphong: 'Hai Phong' };
const tidy = (s: string, country = '') => {
  const t = trim(s);
  if (ENGLISH[fold(t)]) return ENGLISH[fold(t)];
  if (country !== 'VN' && !VIETNAMESE.test(t)) return t;
  return plain(t).replace(/ (?:City|Province|District|Ward|Commune)$/, '');
};
const trim = (s: string) => s.trim()
  .replace(/^([^,]+)(?:,[^,]*){2,}$/u, '$1') // a whole address typed into the name
  .replace(/^(?:Thành phố|TP\.?)\s+Hồ Chí Minh$/iu, 'Hồ Chí Minh')
  .replace(/^(?:Thành phố|Thị xã|Thị trấn|Xã|Phường|Tỉnh|Huyện)\s+(?=\p{L})/u, '');
/** Regions worth showing next to the country: cleaned, without "Hong Kong, Hồng Kông" or names in a script the reader may not know. */
const regions = (country: string, parts: (string | undefined)[]) => {
  const own = [countryName(country), lookup(enNames, country), { HK: 'Hong Kong', MO: 'Macau', TW: 'Taiwan' }[country] ?? ''].map(fold);
  return parts.map(p => p && tidy(p, country)).filter(p => p && /\p{Script=Latin}/u.test(p) && !own.includes(fold(p)));
};
const settle = (...parts: (string | undefined)[]) => {
  const out: string[] = [];
  for (const p of parts) if (p && !out.some(o => fold(o) === fold(p))) out.push(p);
  return out;
};

// ---------------------------------------------------------------- Photon
interface PhotonProps {
  osm_id?: number; osm_type?: string; osm_key?: string; osm_value?: string; type?: string; name?: string; countrycode?: string; country?: string;
  street?: string; locality?: string; district?: string; city?: string; county?: string; state?: string;
}
interface PhotonFeature { properties: PhotonProps; geometry: { coordinates: [number, number] } }
interface PhotonResult { features?: PhotonFeature[] }
const PHOTON = 'https://photon.komoot.io';

const cache = new Map<string, Hit[]>();
function remember(key: string, v: Hit[]) {
  cache.delete(key);
  cache.set(key, v);
  if (cache.size > 150) cache.delete(cache.keys().next().value!);
}

/** 0 = settlement or region, 1 = airport, 2 = sight, nature, station, 3 = anything else */
type Tier = 0 | 1 | 2 | 3;
interface Hit { place: Place; tier: Tier }

function tierOf(key = '', value = ''): Tier {
  if (key === 'place') return /^(house|square|quarter|neighbourhood|locality|plot)$/.test(value) ? 3 : 0;
  if (key === 'boundary') return value === 'administrative' ? 0 : 2;
  if (key === 'aeroway') return value === 'aerodrome' ? 1 : 3;
  if (key === 'railway') return value === 'station' ? 2 : 3;
  return /^(tourism|natural|historic|leisure|waterway|mountain_pass)$/.test(key) ? 2 : 3;
}

function photonHit({ properties: p, geometry }: PhotonFeature): Hit | null {
  if (!p.name) return null;
  const country = fixCountry(p.countrycode, p.state, p.county, p.city, p.name);
  const name = tidy(p.name, country), tier = tierOf(p.osm_key, p.osm_value);
  const area = regions(country, [p.city ?? (tier ? p.district : undefined) ?? p.county, p.state]);
  const detail = settle(name, ...area, countryName(country)).slice(1).slice(-3).join(', ');
  return { place: { name, detail: detail || countryName(country), country, lng: geometry.coordinates[0], lat: geometry.coordinates[1] }, tier };
}

async function photonSearch(q: string, near: LngLat | undefined, signal?: AbortSignal): Promise<Hit[]> {
  const bias = near ? `&lon=${near[0].toFixed(1)}&lat=${near[1].toFixed(1)}` : '';
  const key = fold(q) + bias, hit = cache.get(key);
  if (hit) return hit;
  const url = `${PHOTON}/api?q=${encodeURIComponent(q)}&limit=12${bias}`;
  // English names: the default response gives 京都市 for Kyoto.
  const features = (await getJson<PhotonResult>(`${url}&lang=en`, { signal })).features ?? [];
  const hits = features.map(photonHit).filter(h => h !== null);
  remember(key, hits);
  return hits;
}

/**
 * Cities from the built-in list, then Photon: settlements first, sights and airports after. At most 8.
 * Never fails on network trouble (returns the local part); rejects with AbortError only when `signal` aborts.
 */
export async function searchPlaces(q: string, { near, signal }: { near?: LngLat; signal?: AbortSignal } = {}): Promise<Place[]> {
  q = q.trim();
  if (!q) return [];
  const [list, remote] = await Promise.all([
    loadCities(),
    q.length < 2 ? [] : photonSearch(q, near, signal).catch((): Hit[] => []),
  ]);
  if (signal?.aborted) throw abortError();
  const local = matchCities(list, q);
  const out = local.map(c => ({ place: { ...c.place }, keys: c.keys, city: true }));
  const head = fold(q.split(',')[0]);
  const good = local.filter(c => c.keys.some(k => k.startsWith(head))).length;

  const extra: typeof out = [];
  for (const tier of [0, 1, 2, 3]) for (const h of remote) {
    if (h.tier !== tier) continue;
    const keys = [fold(h.place.name)];
    const same = [...out, ...extra].find(o => o.keys.includes(keys[0]) && o.place.country === h.place.country && km(o.place, h.place) < (o.city ? 35 : 3));
    if (!same) extra.push({ place: { ...h.place }, keys, city: tier === 0 });
    else if (same.city && tier === 0 && same.place.detail === countryName(same.place.country)) same.place.detail = h.place.detail;
  }
  // Keep room for Photon: short queries match dozens of cities locally, and the place wanted may not be one of them.
  const keep = Math.max(Math.min(good, MAX - Math.min(3, extra.length)), MAX - extra.length);
  const towns = [...out.slice(0, keep), ...extra.filter(e => e.city)], sights = extra.filter(e => !e.city);
  const room = Math.max(MAX - Math.min(2, sights.length), MAX - sights.length);
  return [...towns.slice(0, room), ...sights].slice(0, MAX).map(e => e.place);
}

// ---------------------------------------------------------------- Nominatim
interface NominatimItem {
  name?: string; display_name: string; lat: string; lon: string; category?: string; type?: string;
  address?: Record<string, string>;
}
let nextSlot = 0;
const deepCache = new Map<string, Place[]>();

/** Slower, more thorough search for an explicit request. At most one call a second, as Nominatim requires. Rejects when the service cannot be reached. */
export async function searchDeep(q: string, signal?: AbortSignal): Promise<Place[]> {
  const key = fold(q), hit = deepCache.get(key);
  if (!key) return [];
  if (hit) return hit.map(p => ({ ...p }));
  const now = Date.now(), at = Math.max(now, nextSlot);
  nextSlot = at + 1000;
  if (at > now) await sleep(at - now, signal);
  const items = await getJson<NominatimItem[]>(
    `https://nominatim.openstreetmap.org/search?format=jsonv2&addressdetails=1&accept-language=en&limit=${MAX}&q=${encodeURIComponent(q.trim())}`,
    { signal, timeout: 10000, retryDelay: 1100 });
  const out: Place[] = [];
  for (const it of items) {
    const a = it.address ?? {}, iso = (a['ISO3166-2-lvl3'] ?? a['ISO3166-2-lvl4'] ?? '').match(/^CN-(HK|MO|TW)$/)?.[1];
    const country = iso ?? fixCountry(a.country_code, a.state, a.region, a.city, it.display_name);
    const name = tidy(it.name || it.display_name.split(',')[0], country);
    const detail = settle(name, ...regions(country, [a.city ?? a.town ?? a.county, a.state]), countryName(country)).slice(1).join(', ');
    const place = { name, detail, country, lng: +it.lon, lat: +it.lat };
    if (!out.some(o => fold(o.name) === fold(name) && km(o, place) < 5)) out.push(place);
  }
  deepCache.set(key, out);
  if (deepCache.size > 50) deepCache.delete(deepCache.keys().next().value!);
  return out.map(p => ({ ...p }));
}

/** English name for a stop saved under a built-in Vietnamese city name; any other name is returned as it is. Undefined when the list cannot load. */
export async function englishName(p: Place): Promise<string | undefined> {
  const list = await loadCities();
  if (!list.length) return undefined;
  const f = fold(p.name);
  // keys[1] is the former display name.
  return list.find(c => c.place.country === p.country && (c.keys[0] === f || c.keys[1] === f) && km(c.place, p) < 40)?.place.name ?? p.name;
}

// ---------------------------------------------------------------- reverse
type Ring = [number, number][];
interface Borders { features: { properties: { iso: string }; geometry: { type: 'Polygon'; coordinates: Ring[] } | { type: 'MultiPolygon'; coordinates: Ring[][] } }[] }
const inRing = (ring: Ring, [x, y]: LngLat) => {
  let inside = false;
  for (let i = 0, j = ring.length - 1; i < ring.length; j = i++) {
    const [ax, ay] = ring[i], [bx, by] = ring[j];
    if (ay > y !== by > y && x < (bx - ax) * (y - ay) / (by - ay) + ax) inside = !inside;
  }
  return inside;
};
/** Country from the bundled borders, for when the lookup service has no answer. '' at sea. */
async function countryAt(at: LngLat): Promise<string> {
  const borders = await getJson<Borders>(`${import.meta.env.BASE_URL}data/countries.geojson`, { timeout: 15000 }).catch(() => null);
  const home = borders?.features?.find(({ geometry: g }) =>
    (g.type === 'Polygon' ? [g.coordinates] : g.coordinates).some(([outer, ...holes]) => inRing(outer, at) && !holes.some(h => inRing(h, at))));
  return home?.properties.iso ?? '';
}

/** Names a point picked on the map. Keeps the exact point. Never throws. */
export async function reversePlace([x, lat]: LngLat): Promise<Place> {
  const lng = x >= -180 && x <= 180 ? x : ((x + 180) % 360 + 360) % 360 - 180, here: LngLat = [lng, lat];
  const ask = getJson<PhotonResult>(`${PHOTON}/reverse?lon=${lng.toFixed(5)}&lat=${lat.toFixed(5)}&radius=20&lang=en`)
    .then(r => r.features?.[0]?.properties, () => undefined);
  const [list, p] = await Promise.all([loadCities(), ask]);

  const country = p ? fixCountry(p.countrycode, p.state, p.county, p.city, p.name) : await countryAt(here);
  let near: City | undefined, best = p ? 6 : 25;
  for (const c of list) {
    if (country && c.place.country !== country) continue;
    const d = km(c.place, here);
    if (d < best) { best = d; near = c; }
  }
  // A known town close by beats the admin name: Hội An is now officially a ward of Đà Nẵng.
  const settlement = p && p.osm_key === 'place' ? p.name : undefined;
  const name = near?.place.name ?? (p && (p.city ?? settlement ?? p.district ?? p.locality ?? p.county ?? p.name ?? p.state));
  if (!name) return { name: `${lat.toFixed(3)}, ${lng.toFixed(3)}`, detail: countryName(country), country, lng, lat };
  const iso = country || near?.place.country || '';
  const clean = tidy(name, iso);
  return { name: clean, detail: settle(clean, ...regions(iso, [p?.state]), countryName(iso)).slice(1).join(', ') || countryName(iso), country: iso, lng, lat };
}
