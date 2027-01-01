import type { Mode } from '../types';

/** Lower case, no diacritics, punctuation collapsed to single spaces. */
export const fold = (s: string) =>
  s.normalize('NFD').replace(/\p{M}/gu, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^\p{L}\p{N}]+/gu, ' ').trim();

export interface ParsedPlace { query: string; mode?: Mode; date?: string }

const MODES: Record<string, Mode> = {
  bay: 'flight', 'may bay': 'flight', 'di may bay': 'flight', 'chuyen bay': 'flight', flight: 'flight', fly: 'flight', plane: 'flight', air: 'flight',
  xe: 'car', oto: 'car', 'o to': 'car', 'xe o to': 'car', 'xe oto': 'car', 'xe hoi': 'car', 'di xe': 'car', 'lai xe': 'car', car: 'car', drive: 'car', 'by car': 'car',
};
const modeOf = (s: string): Mode | undefined => MODES[fold(s)];

// Longest first. Bare "bay" needs more care (Ha Long Bay), see takeTrailingMode.
const TRAILING = /\s+(đi máy bay|máy bay|may bay|chuyến bay|flight|plane|xe ô tô|xe oto|xe hơi|đi xe|lái xe|ô tô|ôtô|oto|xe|by car|car)$/iu;

const DATE = /(?<![\d/.-])(?:(\d{4})[-/.](\d{1,2})[-/.](\d{1,2})|(\d{1,2})[-/.](\d{1,2})[-/.](\d{4})|(\d{1,2})\/(\d{1,2}))(?![\d/]|[.-]\d)/u;
// Real names that contain a spaced dash.
const DASHED = [/(Phan Rang)\s+[-–—]\s+(Th[aá]p Ch[aà]m)/giu, /(Phong Nha)\s+[-–—]\s+(K[eẻ] B[aà]ng)/giu];
const HEADER = new Set(['dia diem', 'diem den', 'noi den', 'thanh pho', 'ten', 'ngay', 'phuong tien', 'di chuyen', 'place', 'city', 'name', 'date', 'mode', 'transport', 'stt']);

const pad = (n: number) => String(n).padStart(2, '0');

/**
 * Reads a pasted itinerary. One place per line, or several joined by "->", "→", " - ".
 * A date or a means of transport may follow each place. `mode` is how the person left that place for the next one.
 * Dates without a year take the last year seen above them, else `defaultYear`.
 */
export function parsePlaceList(text: string, defaultYear = new Date().getFullYear()): ParsedPlace[] {
  const out: ParsedPlace[] = [];
  let year = defaultYear;

  const readDate = (m: RegExpMatchArray): string | undefined => {
    const [y, mo, d] = m[1] ? [+m[1], +m[2], +m[3]] : m[4] ? [+m[6], +m[5], +m[4]] : [year, +m[8], +m[7]];
    const date = new Date(Date.UTC(y, mo - 1, d));
    if (date.getUTCMonth() !== mo - 1 || date.getUTCDate() !== d) return undefined;
    if (m[1] || m[4]) year = y;
    return `${y}-${pad(mo)}-${pad(d)}`;
  };

  for (let line of text.normalize('NFC').split(/\r?\n|;/)) {
    line = line.replace(/\t/g, ', ')
      .replace(/^\s*(?:[-*•–—]|\d{1,3}[.)])\s+/u, '')
      .replace(/[✈🛫🛬🛩]\uFE0F?/gu, ' (bay) -> ').replace(/[🚗🚙🚘🚕]\uFE0F?/gu, ' (xe) -> ');
    for (const re of DASHED) line = line.replace(re, '$1\u2011$2');
    const cells = line.split(',').map(fold).filter(Boolean);
    if (cells.length > 1 && cells.every(c => HEADER.has(c))) continue;

    for (let part of line.split(/\s*(?:[-–—=]+>|[→➔➜⟶»])\s*|\s+[-–—]+\s+/u)) {
      let mode: Mode | undefined, date: string | undefined;
      part = part.replace(/[([]([^)\]]*)[)\]]/gu, (all, inner: string) => {
        const m = modeOf(inner);
        if (!m) return all;
        mode = m;
        return ' ';
      });
      for (let m = part.match(DATE); m; m = part.match(DATE)) {
        date ??= readDate(m);
        part = part.slice(0, m.index).replace(/(?<![\p{L}])ngày\s*$/iu, '') + ' ' + part.slice(m.index! + m[0].length);
      }
      const kept: string[] = [];
      for (const cell of part.replace(/[([]\s*[)\]]/g, ' ').split(',').map(c => c.replace(/\s+/g, ' ').trim())) {
        if (!cell) continue;
        // The first cell is always a place unless the whole part is just a means of transport.
        const m = modeOf(cell);
        if (m) mode = m; else kept.push(cell);
      }
      let query = kept.join(', ');
      if (!mode) {
        const t = query.match(TRAILING);
        if (t) { mode = modeOf(t[1]); query = query.slice(0, t.index); }
        else if (/\sbay$/u.test(query)) {
          const rest = query.slice(0, -4);
          // "Hà Nội bay" is a flight; "Ha Long Bay" and "ha long bay" are places.
          if (rest !== rest.toLowerCase() || fold(rest) !== rest.toLowerCase()) { mode = 'flight'; query = rest; }
        }
      }
      query = query.replace(/\u2011/g, ' - ').replace(/^[\s,.:-]+|[\s,:-]+$/gu, '');
      const last = out.at(-1);
      if (!/[\p{L}\p{N}]/u.test(query)) {
        if (last) { if (mode) last.mode ??= mode; if (date) last.date ??= date; }
        continue;
      }
      out.push({ query, ...(mode && { mode }), ...(date && { date }) });
    }
  }
  return out;
}
