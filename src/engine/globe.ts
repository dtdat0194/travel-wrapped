import { Map as GlMap, setWorkerUrl } from 'maplibre-gl';
import workerUrl from 'maplibre-gl/dist/maplibre-gl-worker.mjs?worker&url';
import type { FeatureCollection } from 'geojson';
import type { Settings } from '../types.ts';
import { smoothstep } from './geo.ts';
import { mapStyle } from './mapstyle.ts';
import type { View } from './projection.ts';
import type { Scene } from './scene.ts';

setWorkerUrl(workerUrl);

let isoIds: Promise<Map<string, number[]>> | undefined;
/** ISO code -> polygon ids in countries.geojson. */
function countryIds(): Promise<Map<string, number[]>> {
  isoIds ??= fetch(`${import.meta.env.BASE_URL}data/countries.geojson`)
    .then((r) => r.json())
    .then((g: FeatureCollection) => {
      const m = new Map<string, number[]>();
      for (const f of g.features) {
        const iso = String(f.properties?.iso ?? '');
        if (iso) m.set(iso, [...(m.get(iso) ?? []), f.id as number]);
      }
      return m;
    })
    .catch(() => { isoIds = undefined; return new Map<string, number[]>(); });
  return isoIds;
}

/** The MapLibre half of the stage: imagery, borders and country highlights. */
export class Globe {
  readonly map: GlMap;
  private ids = new Map<string, number[]>();
  private styleKey: string;
  private states = new Map<number, string>();

  constructor(container: HTMLElement, settings: Settings, opts: { interactive: boolean; pixelRatio?: number }) {
    this.styleKey = `${settings.mapStyle}|${settings.lineColor}`;
    this.map = new GlMap({
      container,
      style: mapStyle(settings.mapStyle, settings.lineColor),
      center: [106, 14],
      zoom: 1,
      minZoom: -3,
      maxZoom: 10.8, // past this MapLibre leaves the globe projection that the overlay uses
      maxPitch: 60,
      attributionControl: false,
      interactive: opts.interactive,
      pixelRatio: opts.pixelRatio,
      fadeDuration: 0,
      maxCanvasSize: [8192, 8192],
      canvasContextAttributes: { antialias: true, preserveDrawingBuffer: true },
      refreshExpiredTiles: false,
      maxTileCacheZoomLevels: 8,
    });
    this.map.on('style.load', () => this.states.clear());
    void countryIds().then((m) => { this.ids = m; this.map.triggerRepaint(); });
  }

  ready(): Promise<void> {
    return countryIds().then((m) => {
      this.ids = m;
      if (this.map.isStyleLoaded()) return;
      return new Promise<void>((resolve) => { void this.map.once('load', () => resolve()); });
    });
  }

  setStyle(settings: Settings) {
    const key = `${settings.mapStyle}|${settings.lineColor}`;
    if (key === this.styleKey) return;
    this.styleKey = key;
    this.map.setStyle(mapStyle(settings.mapStyle, settings.lineColor), { diff: false });
  }

  setView(v: View) {
    this.map.jumpTo({
      center: v.center, zoom: v.zoom, pitch: v.pitch, bearing: v.bearing,
      padding: { left: Math.max(0, v.ox * 2), right: Math.max(0, -v.ox * 2), top: Math.max(0, v.oy * 2), bottom: Math.max(0, -v.oy * 2) },
    });
  }

  /** Visited countries light up on arrival and settle to a soft tint. */
  setCountries(scene: Scene, t: number) {
    if (!this.map.getSource('countries') || !this.map.getLayer('country-fill')) return;
    const on = scene.settings.highlightCountries;
    const outro = scene.timeline.segments.find((s) => s.kind === 'outro');
    for (const [iso, ids] of this.ids) {
      const at = scene.countries.get(iso);
      let fill = 0;
      let line = 0;
      if (on && at !== undefined) {
        const seen = smoothstep(at - 0.5, at + 0.3, t);
        const flash = seen * (1 - smoothstep(at + 0.5, at + 2.2, t));
        const end = outro ? smoothstep(outro.start, outro.start + 1, t) : 0;
        fill = 0.06 * seen + 0.16 * flash + 0.16 * end;
        line = 0.5 * seen + 0.4 * flash;
      }
      const key = `${fill.toFixed(3)}|${line.toFixed(3)}`;
      for (const id of ids) {
        if ((this.states.get(id) ?? '0.000|0.000') === key) continue;
        this.states.set(id, key);
        this.map.setFeatureState({ source: 'countries', id }, { fill, line });
      }
    }
  }

  destroy() { this.map.remove(); }
}
