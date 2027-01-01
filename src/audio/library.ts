/** Built-in tracks: original loops rendered by scripts/music/build.py. */
export interface LibraryTrack {
  id: `lib:${string}`;
  name: string;
  mood: string;
  url: string;
  /** Length of one loop in seconds. */
  duration: number;
  color: string;
}

/** Every library file starts with this many seconds of the loop's own end (see build.py). */
export const LIB_PRE_ROLL = 0.15;

const T = (slug: string, name: string, mood: string, duration: number, color: string): LibraryTrack => ({
  id: `lib:${slug}`, name, mood, duration, color, url: `${import.meta.env.BASE_URL}music/${slug}.mp3`,
});

// Durations are the exact loop lengths: bars * beats * 60 / bpm, rounded to a 48 kHz sample.
const loop = (bars: number, beats: number, bpm: number) => Math.round((bars * beats * 60 * 48000) / bpm) / 48000;

export const TRACKS: LibraryTrack[] = [
  T('pho-dem', 'Phố đêm', 'Lo-fi, thư thả', loop(16, 4, 84), '#6C5BB5'),
  T('bien-xanh', 'Biển xanh', 'Nhiệt đới, tươi sáng', loop(16, 4, 104), '#12A5B8'),
  T('nui-cao', 'Núi cao', 'Tĩnh lặng, bao la', loop(12, 4, 66), '#5A7FA8'),
  T('thao-nguyen', 'Thảo nguyên', 'Phi ngựa, hào sảng', loop(20, 4, 120), '#C08A2B'),
  T('a-dong', 'Á Đông', 'Đàn tranh, sáo trúc', loop(16, 4, 88), '#C4473A'),
  T('len-duong', 'Lên đường', 'Sôi nổi, lái xe', loop(20, 4, 118), '#E8772E'),
  T('thanh-pho', 'Thành phố', 'Điện tử, hiện đại', loop(20, 4, 120), '#3D63DD'),
  T('hoai-niem', 'Hoài niệm', 'Piano, ấm áp', loop(16, 3, 72), '#9A6B4F'),
];

const fold = (s: string) => s.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase();

const words = (s: string) => new RegExp(`(^|[^a-z])(${s})([^a-z]|$)`);

const BEACH = words('beach|bien|bai|dao|island|islands|isla|koh|ko|gili|playa|costa|bay|ha long|nha trang|da nang|phu quoc|vung tau|mui ne|phan thiet|quy nhon|con dao|cam ranh|hoi an|ly son|cat ba|phu yen|tuy hoa|bali|kuta|seminyak|canggu|uluwatu|lombok|phuket|krabi|pattaya|samui|hua hin|boracay|cebu|palawan|el nido|siargao|langkawi|penang|sanya|okinawa|naha|ishigaki|jeju|busan|maldives|male|goa|honolulu|waikiki|maui|miami|cancun|tulum|nice|cannes|ibiza|mallorca|santorini|mykonos|gold coast|bondi|cairns');
const MOUNTAIN = words('sa pa|sapa|ha giang|dong van|meo vac|da lat|dalat|mu cang chai|moc chau|ta xua|tam dao|fansipan|nui|mount|mountain|mt|monte|alps|zermatt|interlaken|grindelwald|lauterbrunnen|lucerne|chamonix|innsbruck|hallstatt|dolomites|cortina|banff|jasper|aspen|whistler|queenstown|wanaka|pokhara|kathmandu|lhasa|leh|ladakh|thimphu|cusco|machu picchu|shangri-la|lijiang|hakone|fuji|hakuba|nikko|yosemite|reykjavik|tromso');
const CITY = words('ho chi minh|sai gon|saigon|ha noi|hanoi|bangkok|singapore|kuala lumpur|jakarta|manila|hong kong|hongkong|tokyo|osaka|seoul|shanghai|thuong hai|shenzhen|guangzhou|taipei|dubai|abu dhabi|doha|new york|los angeles|san francisco|chicago|toronto|london|berlin|amsterdam|paris|madrid|barcelona|milan|sydney|melbourne|mumbai|delhi|istanbul|sao paulo|mexico city');
const STEPPE = new Set(['MN', 'KZ', 'KG', 'UZ', 'TM', 'TJ']);
const EAST = new Set(['CN', 'JP', 'KR', 'KP', 'TW', 'HK', 'MO']);
const ISLANDS = new Set(['MV', 'FJ', 'PH', 'ID', 'MU', 'SC', 'PF', 'JM', 'CU', 'BS', 'BB', 'DO', 'LC', 'WS', 'TO', 'VU', 'LK', 'GU', 'PW']);
const HIGH = new Set(['CH', 'NP', 'BT', 'AT', 'IS', 'NO', 'NZ', 'PE', 'BO', 'AD', 'LI', 'GE', 'AM']);
const OLD_WORLD = new Set(['FR', 'IT', 'PT', 'ES', 'CZ', 'HU', 'PL', 'GR', 'BE', 'DE', 'GB', 'IE', 'HR']);
const ROAD = new Set(['US', 'CA', 'AU', 'ZA', 'NA', 'MX', 'AR', 'CL']);

/** Tracks that fit a place, best first. */
function candidates(p: { country: string; name: string; lat: number; lng: number }): string[] {
  const n = fold(p.name);
  // Inner Mongolia and Xinjiang grassland sound more like the steppe than like the coast.
  if (STEPPE.has(p.country) || /hohhot|hulunbuir|noi mong|inner mongolia|ordos|altay/.test(n)) return ['thao-nguyen', 'nui-cao', 'len-duong'];
  if (BEACH.test(n)) return ['bien-xanh', 'len-duong', 'hoai-niem'];
  if (MOUNTAIN.test(n)) return ['nui-cao', 'hoai-niem', 'len-duong'];
  if (CITY.test(n)) return EAST.has(p.country) ? ['a-dong', 'thanh-pho', 'pho-dem'] : ['thanh-pho', 'pho-dem', 'len-duong'];
  if (EAST.has(p.country)) return ['a-dong', 'pho-dem', 'hoai-niem'];
  if (ISLANDS.has(p.country)) return ['bien-xanh', 'pho-dem', 'len-duong'];
  if (HIGH.has(p.country) || Math.abs(p.lat) > 60) return ['nui-cao', 'hoai-niem', 'len-duong'];
  if (OLD_WORLD.has(p.country)) return ['hoai-niem', 'pho-dem', 'thanh-pho'];
  if (ROAD.has(p.country)) return ['len-duong', 'thanh-pho', 'hoai-niem'];
  if (Math.abs(p.lat) < 24) return ['len-duong', 'pho-dem', 'bien-xanh'];
  return ['pho-dem', 'len-duong', 'hoai-niem'];
}

/** A fitting track for a stop. Consecutive indexes rotate through the fitting ones, so a run of similar places varies. */
export function suggestTrack(place: { country: string; name: string; lat: number; lng: number }, index: number): string {
  const c = candidates(place);
  const i = Number.isFinite(index) ? Math.abs(Math.trunc(index)) : 0;
  return `lib:${c[i % c.length]}`;
}
