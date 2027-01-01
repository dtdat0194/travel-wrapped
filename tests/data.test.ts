import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import type { LngLat } from '../src/types';
import { countryName, parsePlaceList } from '../src/data/places';
import { flagUrl } from '../src/data/flags';
import { sampleTrip } from '../src/data/sample';

// Read through Vite rather than node:fs: the project has no @types/node.
const raw = import.meta.glob<string>(['../public/data/*', '../public/flags/*.svg'], { query: '?raw', import: 'default' });
const read = (path: string) => raw[`../public/${path}`]();
const citiesText = await read('data/cities.json');
const bordersText = await read('data/countries.geojson');
type Handler = (url: URL, init?: RequestInit) => unknown;
const calls: string[] = [];
/** Serves cities.json from disk and everything else from `handler`. Return a Response for a custom status, throw for a network error. */
function mockFetch(handler: Handler) {
  calls.length = 0;
  vi.stubGlobal('fetch', async (input: string, init?: RequestInit) => {
    if (input.includes('cities.json')) return new Response(citiesText);
    if (input.includes('countries.geojson')) return new Response(bordersText);
    calls.push(input);
    const r = await handler(new URL(input), init);
    return r instanceof Response ? r : new Response(JSON.stringify(r));
  });
}
const feature = (p: Record<string, unknown>, c: LngLat) => ({ properties: p, geometry: { coordinates: c } });
const none = { features: [] };
const offline: Handler = () => { throw new TypeError('network'); };

beforeEach(() => { vi.resetModules(); });
afterEach(() => { vi.unstubAllGlobals(); vi.useRealTimers(); });

describe('parsePlaceList', () => {
  const p = (s: string) => parsePlaceList(s, 2026);
  it('reads one place per line with modes and dates', () => {
    expect(p('Hà Nội, 12/03/2026, bay\n\n2. Đà Nẵng (xe) 15/3\n- Hội An\n2026-04-01 Huế ô tô')).toEqual([
      { query: 'Hà Nội', mode: 'flight', date: '2026-03-12' }, { query: 'Đà Nẵng', mode: 'car', date: '2026-03-15' },
      { query: 'Hội An' }, { query: 'Huế', mode: 'car', date: '2026-04-01' }]);
  });
  it('splits arrows and spaced dashes', () => {
    for (const s of ['A -> B -> C', 'A → B → C', 'A - B – C', 'A=>B->C']) expect(p(s).map(x => x.query)).toEqual(['A', 'B', 'C']);
    expect(p('Hà Nội (bay) → Tokyo car → Kyoto')).toEqual([{ query: 'Hà Nội', mode: 'flight' }, { query: 'Tokyo', mode: 'car' }, { query: 'Kyoto' }]);
    expect(p('Hà Nội ✈️ Tokyo 🚗 Kyoto').map(x => x.mode)).toEqual(['flight', 'car', undefined]);
    expect(p('Hà Nội - 12/03 - bay - Huế')).toEqual([{ query: 'Hà Nội', mode: 'flight', date: '2026-03-12' }, { query: 'Huế' }]);
  });
  it('does not mistake names for modes or separators', () => {
    expect(p('Ha Long Bay\nha long bay\nPhan Rang - Tháp Chàm\nClermont-Ferrand\nParis, France\nCarcassonne').map(x => [x.query, x.mode])).toEqual(
      ['Ha Long Bay', 'ha long bay', 'Phan Rang - Tháp Chàm', 'Clermont-Ferrand', 'Paris, France', 'Carcassonne'].map(q => [q, undefined]));
    expect(p('Hà Nội bay')).toEqual([{ query: 'Hà Nội', mode: 'flight' }]);
  });
  it('handles tabs, headers, bad dates and year carry-over', () => {
    expect(p('Địa điểm,Ngày,Phương tiện\nHà Nội\t01/12/2025\tflight\nHuế, 31/02\nVinh, 5/12')).toEqual([
      { query: 'Hà Nội', mode: 'flight', date: '2025-12-01' }, { query: 'Huế' }, { query: 'Vinh', date: '2025-12-05' }]);
    expect(p('\n , \n(bay)')).toEqual([]);
  });
});

describe('search', () => {
  const load = () => import('../src/data/places');
  it('finds cities without diacritics, offline', async () => {
    mockFetch(offline);
    const { searchPlaces } = await load();
    const top = async (q: string) => (await searchPlaces(q))[0];
    expect(await top('da lat')).toMatchObject({ name: 'Da Lat', country: 'VN', detail: 'Vietnam' });
    for (const [q, name] of [['saigon', 'Ho Chi Minh City'], ['hanoi', 'Hanoi'], ['Hà Nội', 'Hanoi'], ['ha n', 'Hanoi'], ['nhatrang', 'Nha Trang'], ['luan don', 'London'],
      ['beijing', 'Beijing'], ['bắc kinh', 'Beijing'], ['trương gia giới', 'Zhangjiajie'], ['hong kong', 'Hong Kong'], ['Paris, France', 'Paris'], ['phu quoc', 'Phu Quoc'], ['nhật bản', 'Tokyo']]) expect((await top(q)).name).toBe(name);
    expect((await searchPlaces('san')).length).toBe(8);
  }, 20000);
  it('merges Photon, uses English names, dedupes and puts POIs last', async () => {
    const vn = { osm_type: 'N', countrycode: 'VN', state: 'Da Nang' };
    mockFetch(u => u.searchParams.get('lang') === 'en'
      ? { features: [feature({ ...vn, osm_id: 3, osm_key: 'tourism', osm_value: 'museum', name: 'Hoi An Museum', city: 'Da Nang' }, [108.33, 15.88]), feature({ ...vn, osm_id: 1, osm_key: 'place', osm_value: 'city', name: 'Hoi An' }, [108.332, 15.8796])] }
      : { features: [feature({ ...vn, state: 'Đà Nẵng', osm_id: 3, osm_key: 'tourism', osm_value: 'museum', name: 'Bảo tàng Hội An', city: 'Đà Nẵng' }, [108.33, 15.88]), feature({ ...vn, state: 'Đà Nẵng', osm_id: 1, osm_key: 'place', osm_value: 'city', name: 'Hội An' }, [108.332, 15.8796])] });
    const { searchPlaces } = await load();
    const r = await searchPlaces('hoi an');
    expect(r.filter(x => x.name === 'Hoi An')).toHaveLength(1);
    expect(r[0]).toMatchObject({ name: 'Hoi An', detail: 'Da Nang, Vietnam' });
    expect(r.at(-1)).toMatchObject({ name: 'Hoi An Museum', detail: 'Da Nang, Vietnam' });
    await searchPlaces('Hội An');
    expect(calls).toHaveLength(1); // cached
  });
  it('knows Sino-Vietnamese names and hides regions in unreadable scripts', async () => {
    mockFetch(() => ({ features: [feature({ osm_id: 1, osm_key: 'place', osm_value: 'village', name: 'Khong', county: 'دهستان القورات', state: 'South Khorasan', countrycode: 'IR' }, [59.2, 33.1])] }));
    const { searchPlaces } = await load();
    expect((await searchPlaces('Ô Lỗ Mộc Tề'))[0]).toMatchObject({ name: 'Ürümqi', country: 'CN' });
    expect((await searchPlaces('La Sa'))[0]).toMatchObject({ name: 'Lhasa', country: 'CN' });
    expect((await searchPlaces('khong')).find(p => p.name === 'Khong')?.detail).toBe('South Khorasan, Iran');
  });
  it('keeps HK separate, retries once, and aborts', async () => {
    let n = 0;
    mockFetch(() => { if (!n++) throw new TypeError('reset'); return { features: [feature({ osm_id: 1, osm_key: 'place', osm_value: 'suburb', name: 'Mong Kok', state: 'Hong Kong', countrycode: 'CN' }, [114.17, 22.32])] }; });
    const { searchPlaces } = await load();
    expect((await searchPlaces('mong kok')).find(p => p.name === 'Mong Kok')).toMatchObject({ country: 'HK', detail: 'Hong Kong' });
    expect(n).toBe(2);
    const ctl = new AbortController();
    mockFetch((_, init) => new Promise((_, rej) => init!.signal!.addEventListener('abort', () => rej(new DOMException('', 'AbortError')))));
    const job = searchPlaces('elsewhere', { signal: ctl.signal });
    setTimeout(() => ctl.abort(), 10);
    await expect(job).rejects.toMatchObject({ name: 'AbortError' });
  });
  it('searchDeep spaces requests a second apart', async () => {
    vi.useFakeTimers();
    const at: number[] = [];
    mockFetch(u => { at.push(Date.now()); expect(u.searchParams.get('accept-language')).toBe('en'); return [{ name: 'Thành phố Huế', display_name: 'Huế', lat: '16.46', lon: '107.58', address: { country_code: 'vn', state: 'Thành phố Huế' } }]; });
    const { searchDeep } = await load();
    const jobs = Promise.all([searchDeep('a'), searchDeep('b')]);
    await vi.advanceTimersByTimeAsync(3000);
    expect((await jobs)[0]).toEqual([{ name: 'Hue', detail: 'Vietnam', country: 'VN', lng: 107.58, lat: 16.46 }]);
    expect(at[1] - at[0]).toBeGreaterThanOrEqual(1000);
  });
  it('reversePlace prefers towns and never throws', async () => {
    mockFetch(() => ({ features: [feature({ osm_key: 'amenity', name: 'Quán', street: 'Trần Hưng Đạo', district: 'Hội An', city: 'Đà Nẵng', countrycode: 'VN' }, [108.33, 15.88])] }));
    const { reversePlace } = await load();
    expect(await reversePlace([108.33, 15.88])).toMatchObject({ name: 'Hoi An', country: 'VN', lng: 108.33, lat: 15.88 });
    mockFetch(offline);
    expect(await reversePlace([2.35, 48.86])).toMatchObject({ name: 'Paris', country: 'FR' });
    expect(await reversePlace([106.043, 13.807])).toMatchObject({ name: '13.807, 106.043', detail: 'Cambodia', country: 'KH' });
    expect(await reversePlace([-150, -40])).toMatchObject({ name: '-40.000, -150.000', country: '' });
  });
});

describe('englishName', () => {
  it('moves built-in names to English and leaves typed names alone', async () => {
    mockFetch(offline);
    const { englishName } = await import('../src/data/places');
    const at = (name: string, lng: number, lat: number, country = 'VN') => englishName({ name, lng, lat, country });
    expect(await at('Hà Nội', 105.85, 21.03)).toBe('Hanoi');
    expect(await at('TP. Hồ Chí Minh', 106.7, 10.78)).toBe('Ho Chi Minh City');
    expect(await at('Bắc Kinh', 116.39, 39.9, 'CN')).toBe('Beijing');
    expect(await at('Nhà ngoại', 105.85, 21.03)).toBe('Nhà ngoại');
    expect(await at('Sài Gòn', 106.7, 10.78)).toBe('Sài Gòn');
  });
});

describe('getRoute', () => {
  const A: LngLat = [108.2, 16.05], B: LngLat = [108.33, 15.88];
  const ok = (coords: LngLat[]) => ({ code: 'Ok', routes: [{ distance: 30169, geometry: { coordinates: coords } }] });
  const load = () => import('../src/data/routing');
  let saved: Record<string, string>;
  beforeEach(() => { saved = {}; vi.stubGlobal('localStorage', { getItem: (k: string) => saved[k] ?? null, setItem: (k: string, v: string) => { saved[k] = v; } }); });

  it('flies across the date line without a jump', async () => {
    const { getRoute } = await load();
    const r = await getRoute([139.77, 35.68], [-118.24, 34.05], 'flight');
    expect(r.coords.length).toBeGreaterThanOrEqual(96);
    for (let i = 1; i < r.coords.length; i++) expect(Math.abs(r.coords[i][0] - r.coords[i - 1][0])).toBeLessThan(20);
    expect(r.km).toBeGreaterThan(8700); expect(r.km).toBeLessThan(8900);
  });
  it('drives, simplifies, caches in storage, shares requests', async () => {
    const line = Array.from({ length: 3000 }, (_, i): LngLat => [108.2 + 0.13 * i / 2999, 16.05 - 0.17 * i / 2999 + Math.sin(i / 9) * 0.004]);
    mockFetch(() => ok(line));
    const { getRoute } = await load();
    const [r, same] = await Promise.all([getRoute(A, B, 'car'), getRoute(A, B, 'car')]);
    expect(same).toBe(r);
    expect(r.direct).toBeUndefined();
    expect(r.km).toBe(30.2);
    expect(r.coords.length).toBeLessThanOrEqual(400); expect(r.coords.length).toBeGreaterThan(50);
    expect([r.coords[0], r.coords.at(-1)]).toEqual([A, B]);
    vi.resetModules();
    expect((await (await load()).getRoute(A, B, 'car')).km).toBe(30.2);
    expect(calls).toHaveLength(1);
  });
  it('falls back to a direct line; only real answers are cached', async () => {
    mockFetch(offline);
    const { getRoute } = await load();
    expect((await getRoute(A, B, 'car')).direct).toBe(true);
    expect(calls).toHaveLength(4); // each of the two servers is tried twice
    expect(saved).toEqual({});
    mockFetch(() => new Response('{"code":"NoRoute"}', { status: 400 }));
    expect((await getRoute(A, B, 'car')).direct).toBe(true);
    expect((await getRoute(A, B, 'car')).direct).toBe(true);
    expect(calls).toHaveLength(1);
    mockFetch(() => ok([[109, 17], B])); // snapped far from the request
    expect((await getRoute(A, [108.34, 15.88], 'car')).direct).toBe(true);
  });
  it('runs two requests at a time and frees aborted ones', async () => {
    let live = 0, peak = 0;
    mockFetch(async () => { peak = Math.max(peak, ++live); await new Promise(r => setTimeout(r, 5)); live--; return ok([A, B]); });
    const { getRoute } = await load();
    const ctl = new AbortController();
    const jobs = Array.from({ length: 6 }, (_, i) => getRoute(A, [108.33, 15.88 + i / 1000], 'car', i === 5 ? ctl.signal : undefined));
    ctl.abort();
    const res = await Promise.allSettled(jobs);
    expect(res.map(r => r.status)).toEqual([...Array(5).fill('fulfilled'), 'rejected']);
    expect(peak).toBe(2); expect(calls).toHaveLength(5);
  });
});

describe('static data', () => {
  it('names countries in English', () => {
    expect(['VN', 'JP', 'HK', 'TW', 'ZZZ', ''].map(countryName)).toEqual(['Vietnam', 'Japan', 'Hong Kong', 'Taiwan', '', '']);
  });
  it('has countries with numeric ids and a flag for each', async () => {
    const { features } = JSON.parse(await read('data/countries.geojson')) as { features: { id: number; properties: { iso: string } }[] };
    const iso = features.map(f => f.properties.iso).filter(Boolean);
    expect(new Set(features.map(f => f.id)).size).toBe(features.length);
    for (const c of ['VN', 'FR', 'NO', 'SG', 'HK', 'MO', 'TW', 'MV', 'VA']) expect(iso).toContain(c);
    for (const c of iso) expect(`../public/flags/${c.toLowerCase()}.svg` in raw, c).toBe(true);
    expect(await read('flags/vn.svg')).toMatch(/<svg[^>]* width="64" height="48"/);
    expect(flagUrl('VN')).toMatch(/flags\/vn\.svg$/); expect(flagUrl('')).toBe('');
  });
  it('sample trip is in date order and uses both modes', () => {
    const { stops } = sampleTrip(), dates = stops.map(s => s.date!);
    expect(dates).toEqual([...dates].sort());
    expect(new Set(stops.slice(0, -1).map(s => s.modeToNext)).size).toBe(2);
  });
});
