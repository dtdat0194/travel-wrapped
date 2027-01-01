import type { ExpressionSpecification, LayerSpecification, StyleSpecification } from 'maplibre-gl';
import type { MapStyleId } from '../types.ts';

export interface Theme { dark: boolean; space: [string, string]; stars: boolean; ink: string; halo: string }
export const THEMES: Record<MapStyleId, Theme> = {
  satellite: { dark: true, space: ['#0B1118', '#05080C'], stars: true, ink: '#FFFFFF', halo: 'rgba(6,10,14,.72)' },
  dark: { dark: true, space: ['#1B2026', '#0E1114'], stars: true, ink: '#FFFFFF', halo: 'rgba(6,10,14,.72)' },
  light: { dark: false, space: ['#F4F6F7', '#DCE2E6'], stars: false, ink: '#14171A', halo: 'rgba(255,255,255,.85)' },
  color: { dark: false, space: ['#EAF4F8', '#C9DDE6'], stars: false, ink: '#14171A', halo: 'rgba(255,255,255,.85)' },
  terrain: { dark: false, space: ['#EEF2EE', '#CFD9D6'], stars: false, ink: '#14171A', halo: 'rgba(255,255,255,.85)' },
};

interface Palette { land: string; water: string; wood: string; ice: string; town: string; road: string; major: string; border: string; river: string }
const PALETTES: Record<Exclude<MapStyleId, 'satellite'>, Palette> = {
  light: { land: '#F0F2F3', water: '#CBD5DB', wood: '#E5EAE6', ice: '#FAFBFB', town: '#E4E8EA', road: '#FFFFFF', major: '#DADFE3', border: '#9AA5AD', river: '#CBD5DB' },
  dark: { land: '#262C33', water: '#14181D', wood: '#293129', ice: '#39414A', town: '#2E353D', road: '#333B44', major: '#3F4953', border: '#6B7783', river: '#14181D' },
  color: { land: '#F3EEDB', water: '#8CC8DE', wood: '#BFD9A3', ice: '#FFFFFF', town: '#E9E0CB', road: '#FFFFFF', major: '#F6C26B', border: '#A58F78', river: '#8CC8DE' },
  terrain: { land: '#DDE3CC', water: '#9DBFCC', wood: '#B5C9A0', ice: '#FFFFFF', town: '#D9D6C6', road: '#FFFFFF', major: '#F2E3BC', border: '#7F7B6C', river: '#9DBFCC' },
};

/** Highlights matter from afar; up close they would only muddy the imagery. */
const near = (v: ExpressionSpecification): ExpressionSpecification => ['interpolate', ['linear'], ['zoom'], 4.5, v, 7, ['*', v, 0.2]];

const countryLayers = (border: string, tint: string, lineAlpha: number): LayerSpecification[] => [
  { id: 'country-fill', type: 'fill', source: 'countries', paint: { 'fill-color': tint, 'fill-opacity': near(['coalesce', ['feature-state', 'fill'], 0]), 'fill-antialias': false } },
  { id: 'country-border', type: 'line', source: 'countries', layout: { 'line-join': 'round' }, paint: { 'line-color': border, 'line-opacity': lineAlpha, 'line-width': ['interpolate', ['linear'], ['zoom'], 0, 0.4, 6, 1.1] } },
  { id: 'country-glow', type: 'line', source: 'countries', layout: { 'line-join': 'round' }, paint: { 'line-color': tint, 'line-opacity': near(['coalesce', ['feature-state', 'line'], 0]), 'line-width': ['interpolate', ['linear'], ['zoom'], 0, 0.9, 6, 2] } },
];

/** Country outlines live above land and below the route. Place names are drawn by the overlay, so styles carry no labels. */
export function mapStyle(id: MapStyleId, accent: string): StyleSpecification {
  const countries = { type: 'geojson' as const, data: new URL(`${import.meta.env.BASE_URL}data/countries.geojson`, document.baseURI).href, attribution: 'Natural Earth', tolerance: 0.3 };
  const sky = { 'atmosphere-blend': ['interpolate', ['linear'], ['zoom'], 0, 0.85, 4, 0.5, 7, 0] } as StyleSpecification['sky'];
  const base = { version: 8 as const, projection: { type: 'globe' as const }, sky };
  // The 2024 mosaic is free for non-commercial use only. Before charging money, switch to `s2cloudless_3857` (2016, CC BY 4.0) or buy a licence.
  if (id === 'satellite') {
    return {
      ...base,
      sources: {
        countries,
        sat: {
          type: 'raster', tileSize: 256, maxzoom: 13,
          tiles: ['https://tiles.maps.eox.at/wmts/1.0.0/s2cloudless-2024_3857/default/GoogleMapsCompatible/{z}/{y}/{x}.jpg'],
          attribution: 'Sentinel-2 cloudless 2024 by EOX (CC BY-NC-SA 4.0), contains modified Copernicus Sentinel data',
        },
      },
      layers: [
        { id: 'ocean', type: 'background', paint: { 'background-color': '#12284C' } },
        { id: 'sat', type: 'raster', source: 'sat', paint: { 'raster-saturation': 0.06, 'raster-contrast': -0.16, 'raster-brightness-min': 0.05, 'raster-brightness-max': 0.96, 'raster-fade-duration': 0 } },
        ...countryLayers('#FFFFFF', accent, 0.22),
      ],
    };
  }
  const p = PALETTES[id];
  const omt = 'omt';
  const terrain = id === 'terrain';
  const layers: LayerSpecification[] = [
    { id: 'land', type: 'background', paint: { 'background-color': p.land } },
    ...(terrain ? [{
      id: 'relief', type: 'color-relief', source: 'dem', paint: {
        'color-relief-color': ['interpolate', ['linear'], ['elevation'], 0, '#CFDDB8', 250, '#DDE3BF', 800, '#EBDFB6', 1800, '#D9BE93', 3200, '#BFA184', 4600, '#E4DEDA', 5600, '#FFFFFF'],
      },
    } as unknown as LayerSpecification] : []),
    { id: 'ice', type: 'fill', source: omt, 'source-layer': 'landcover', filter: ['==', ['get', 'class'], 'ice'], paint: { 'fill-color': p.ice, 'fill-opacity': terrain ? 0.7 : 1 } },
    { id: 'wood', type: 'fill', source: omt, 'source-layer': 'landcover', filter: ['in', ['get', 'class'], ['literal', ['wood', 'grass']]], paint: { 'fill-color': p.wood, 'fill-opacity': terrain ? 0.3 : 0.75 } },
    { id: 'town', type: 'fill', source: omt, 'source-layer': 'landuse', filter: ['==', ['get', 'class'], 'residential'], paint: { 'fill-color': p.town, 'fill-opacity': 0.8 } },
    ...(terrain ? [{ id: 'shade', type: 'hillshade', source: 'dem', paint: { 'hillshade-exaggeration': 0.42, 'hillshade-shadow-color': '#4B4A3A', 'hillshade-highlight-color': '#FFFFFF', 'hillshade-accent-color': '#8A8468' } } as LayerSpecification] : []),
    { id: 'river', type: 'line', source: omt, 'source-layer': 'waterway', minzoom: 5, paint: { 'line-color': p.river, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.5, 11, 1.8] } },
    { id: 'water', type: 'fill', source: omt, 'source-layer': 'water', paint: { 'fill-color': p.water } },
    { id: 'road', type: 'line', source: omt, 'source-layer': 'transportation', minzoom: 7, filter: ['in', ['get', 'class'], ['literal', ['secondary', 'primary', 'trunk']]], paint: { 'line-color': p.road, 'line-width': ['interpolate', ['linear'], ['zoom'], 7, 0.4, 11, 2] } },
    { id: 'major', type: 'line', source: omt, 'source-layer': 'transportation', minzoom: 5, filter: ['in', ['get', 'class'], ['literal', ['motorway', 'trunk']]], paint: { 'line-color': p.major, 'line-width': ['interpolate', ['linear'], ['zoom'], 5, 0.5, 11, 3] } },
    ...countryLayers(p.border, accent, 0.7),
  ];
  return {
    ...base,
    sources: {
      countries,
      omt: { type: 'vector', url: 'https://tiles.openfreemap.org/planet' },
      ...(terrain ? { dem: { type: 'raster-dem' as const, encoding: 'terrarium' as const, tileSize: 256, maxzoom: 12, tiles: ['https://s3.amazonaws.com/elevation-tiles-prod/terrarium/{z}/{x}/{y}.png'], attribution: 'Terrain Tiles (Mapzen, AWS)' } } : {}),
    },
    layers,
  };
}
