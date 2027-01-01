import type { Settings, Stop } from '../types.ts';

/** Bright enough for satellite imagery, deep enough for white maps. Ordered so that neighbours are far apart. */
export const ROUTE_COLORS = [
  '#FFC800', '#2F8CFF', '#FF4338', '#12C9AE', '#FF66C4', '#6CC72B', '#A259FF', '#FF8A1F', '#45D3FF', '#D81E5B', '#CDEB3B', '#5566FF',
];

const rgb = (hex: string) => [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16));
const mix = (hex: string, to: number, by: number) =>
  `#${rgb(hex).map((c) => Math.round(c + (to - c) * by).toString(16).padStart(2, '0')).join('')}`.toUpperCase();
/** Perceived difference, 0..~765 ("redmean"). */
export function colorGap(a: string, b: string): number {
  const [r, g, u] = rgb(a);
  const [R, G, U] = rgb(b);
  const m = (r + R) / 2;
  return Math.sqrt((2 + m / 256) * (r - R) ** 2 + 4 * (g - G) ** 2 + (2 + (255 - m) / 256) * (u - U) ** 2);
}

/** Automatic color number n: the palette, then a lighter and a darker round of it, then again. */
function auto(n: number): string {
  const base = ROUTE_COLORS[n % ROUTE_COLORS.length];
  const round = Math.floor(n / ROUTE_COLORS.length) % 3;
  return round === 1 ? mix(base, 255, 0.42) : round === 2 ? mix(base, 0, 0.3) : base;
}

const CLOSE = 130;

/** Color of every leg stops[i] -> stops[i+1]. Automatic colors step aside for the ones chosen by hand next to them. */
export function legColors(stops: Stop[], settings: Settings): string[] {
  const n = Math.max(0, stops.length - 1);
  if (!settings.routeColors) return Array<string>(n).fill(settings.lineColor);
  const out: string[] = [];
  for (let i = 0; i < n; i++) {
    const own = stops[i].lineColor;
    if (own) { out.push(own); continue; }
    const near = [out[i - 1], i + 1 < n ? stops[i + 1].lineColor : undefined].filter((c): c is string => !!c);
    let k = 0;
    // Steps of 5 reach all 12 palette colors, starting away from the next leg's color.
    while (k < ROUTE_COLORS.length - 1 && near.some((c) => colorGap(c, auto(i + k * 5)) < CLOSE)) k++;
    out.push(auto(i + k * 5));
  }
  return out;
}
