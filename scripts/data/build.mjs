// Builds public/data and public/flags.
// node scripts/data/build.mjs <ne_10m_populated_places.geojson> [<ne_50m_admin_0_countries.geojson> <flag-icons package dir>]
import { readFileSync, writeFileSync, readdirSync, mkdirSync, copyFileSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';
import { EXTRA, FIX, DROP_VI } from './places-extra.mjs';

const [places, countries, flags] = process.argv.slice(2);
const pub = join(dirname(fileURLToPath(import.meta.url)), '../../public');
mkdirSync(join(pub, 'data'), { recursive: true });
mkdirSync(join(pub, 'flags'), { recursive: true });

const fold = s => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
const r3 = n => Math.round(n * 1e3) / 1e3;
const ISO = { SOL: 'SO', CYN: 'CY', KOS: 'XK' };
const strip = s => s.replace(/^(Thành phố|Quận|Thị xã|Huyện|Tỉnh)\s+(?=\p{Lu})/u, '').replace(/,.*$/, '').replace(/\s*\(.*\)$/, '').trim();

// ---- cities: [name, iso2, lng, lat, rank 0-80, "alias|alias"?, region?]
const rows = [];
for (const { properties: p, geometry: g } of JSON.parse(readFileSync(places, 'utf8')).features) {
  const iso = ISO[p.ADM0_A3] ?? p.ISO_A2;
  // Some NAME_EN values belong to another city (Colón -> "Bucaramanga"); trust them only when they resemble NAME.
  const raw = p.NAME.replace(/\s+/g, ' ').trim();
  const en = p.NAME_EN && fold(p.NAME_EN)[0] === fold(raw)[0] ? strip(p.NAME_EN) : raw;
  let vi = strip(p.NAME_VI || en);
  const aliases = new Set([en, raw]);
  if (iso !== 'VN' && !['CN', 'HK', 'MO', 'TW', 'KP', 'LA', 'KH'].includes(iso) || DROP_VI.has(en)) { aliases.add(vi); vi = en; }
  const fix = FIX[`${iso}:${en}`];
  if (fix) { aliases.add(vi); vi = fix[0]; fix.slice(1).forEach(a => aliases.add(a)); }
  const pop = Math.max(p.POP_MAX, 100);
  rows.push({ name: vi, en, iso, lng: g.coordinates[0], lat: g.coordinates[1], rank: Math.round(Math.log10(pop) * 10) + (p.ADM0CAP ? 5 : 0), aliases, region: /^[^?]+$/.test(p.ADM1NAME ?? '') && p.ADM1NAME !== raw ? p.ADM1NAME : '' });
}
for (const [name, iso, lng, lat, rank, ...al] of EXTRA) {
  const i = rows.findIndex(r => r.iso === iso && fold(r.name) === fold(name) && Math.hypot(r.lng - lng, r.lat - lat) < 0.5);
  if (i >= 0) { const [old] = rows.splice(i, 1); old.aliases.forEach(a => al.push(a)); rank < old.rank && (rows.push({ name, iso, lng, lat, rank: old.rank, aliases: new Set(al) })); if (rank < old.rank) continue; }
  rows.push({ name, iso, lng, lat, rank, aliases: new Set(al) });
}
rows.sort((a, b) => b.rank - a.rank);
const count = new Map();
for (const r of rows) {
  const k = r.iso + fold(r.name);
  // A repeated translated name inside one country is usually a wrong label upstream (Pyongsan -> "Bình Nhưỡng"): use the other name.
  if (count.has(k) && ['CN', 'KP', 'NE', 'TW'].includes(r.iso)) {
    const other = [...r.aliases].find(a => fold(a) !== fold(r.name));
    if (other) { r.name = other; r.aliases.clear(); }
  }
  count.set(k, (count.get(k) ?? 0) + 1);
}
// Names are shown in English; every Vietnamese name stays searchable as an alias.
const LOCAL = new Set(['CN', 'HK', 'MO', 'TW', 'KP', 'LA', 'KH']);
const VIETNAMESE = /[ăđơưạảấầẩẫậắằẳẵặẹẻẽếềểễệỉịọỏốồổỗộớờởỡợụủứừửữựỳỵỷỹ]/i;
const plain = s => s.normalize('NFD').replace(/\p{M}/gu, '').replace(/đ/g, 'd').replace(/Đ/g, 'D');
const CITY = { 'TP. Hồ Chí Minh': 'Ho Chi Minh City', 'Hà Nội': 'Hanoi', 'Bà Nà': 'Ba Na Hills' };
for (const r of rows) {
  const old = r.name;
  if (r.iso === 'VN') r.name = CITY[old] ?? plain(old);
  else if (LOCAL.has(r.iso)) r.name = r.en ?? [old, ...r.aliases].find(a => !VIETNAMESE.test(a) && a !== 'Ma Cao') ?? old;
  r.aliases = new Set([old, ...r.aliases]);
}
count.clear();
for (const r of rows) count.set(r.iso + fold(r.name), (count.get(r.iso + fold(r.name)) ?? 0) + 1);
const out = rows.map(r => {
  const seen = new Set([fold(r.name)]), al = [];
  for (const a of r.aliases) { const f = fold(a); if (f && !seen.has(f)) { seen.add(f); al.push(a); } }
  const row = [r.name, r.iso, r3(r.lng), r3(r.lat), r.rank];
  const dup = r.region && r.iso !== 'VN' && count.get(r.iso + fold(r.name)) > 1; // region only where it tells namesakes apart
  if (al.length || dup) row.push(al.join('|'));
  if (dup) row.push(r.region);
  return row;
});
writeFileSync(join(pub, 'data/cities.json'), JSON.stringify(out));
console.log('cities', out.length);

if (!countries) process.exit(0);

// ---- countries: one feature per ISO code
const r2 = n => Math.round(n * 100) / 100;
const ring = r => { const o = []; for (const c of r) { const p = [r2(c[0]), r2(c[1])], q = o.at(-1); if (!q || q[0] !== p[0] || q[1] !== p[1]) o.push(p); } return o; };
const area = r => Math.abs(r.reduce((s, p, i) => { const q = r[(i + 1) % r.length]; return s + p[0] * q[1] - q[0] * p[1]; }, 0));
// Drop vertices that barely bend the line. The test is symmetric, so both sides of a shared border lose the same ones.
const bend = (a, b, c) => Math.abs((b[0] - a[0]) * (c[1] - a[1]) - (c[0] - a[0]) * (b[1] - a[1]));
const thin = r => {
  if (r.length < 16) return r;
  const n = r.length - 1, b = Array.from({ length: n }, (_, i) => bend(r[(i - 1 + n) % n], r[i], r[(i + 1) % n]));
  return r.filter((_, i) => i === 0 || i === n || !(b[i] < 0.006 && b[i] < b[i - 1] && b[i] < b[(i + 1) % n]));
};
const merged = new Map();
for (const { properties: p, geometry: g } of JSON.parse(readFileSync(countries, 'utf8')).features) {
  const iso = ISO[p.ADM0_A3] ?? (/^[A-Z]{2}$/.test(p.ISO_A2_EH) ? p.ISO_A2_EH : '');
  const polys = (g.type === 'Polygon' ? [g.coordinates] : g.coordinates)
    .map(poly => poly.map(r => thin(ring(r))).filter(r => r.length >= 4 && area(r) > 0)).filter(x => x.length);
  const key = iso || p.ADM0_A3;
  if (merged.has(key)) merged.get(key).polys.push(...polys); else merged.set(key, { iso, polys });
}
const features = [...merged.values()].filter(c => c.polys.length)
  .map(({ iso, polys }, i) => ({ type: 'Feature', id: i + 1, properties: { iso }, geometry: { type: 'MultiPolygon', coordinates: polys } }));
writeFileSync(join(pub, 'data/countries.geojson'), JSON.stringify({ type: 'FeatureCollection', features }));
console.log('countries', features.length);

// ---- flags: explicit size so canvas drawImage works in Firefox
let n = 0;
for (const f of readdirSync(join(flags, 'flags/4x3'))) {
  if (!/^[a-z]{2}\.svg$/.test(f)) continue;
  let s = readFileSync(join(flags, 'flags/4x3', f), 'utf8');
  const tag = s.match(/<svg[^>]*>/)[0];
  if (!/\swidth=/.test(tag)) s = s.replace('<svg', '<svg width="64" height="48"');
  writeFileSync(join(pub, 'flags', f), s); n++;
}
copyFileSync(join(flags, 'LICENSE'), join(pub, 'flags/LICENSE'));
console.log('flags', n);
