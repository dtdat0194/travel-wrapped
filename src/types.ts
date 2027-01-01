/** Shared contracts. Every module depends on this file; change it deliberately. */
export type LngLat = [lng: number, lat: number];
export type Mode = 'flight' | 'car';
export type Ratio = '9:16' | '16:9' | '1:1' | '4:5';
export type MapStyleId = 'satellite' | 'light' | 'dark' | 'color' | 'terrain';
export type Pace = 'slow' | 'normal' | 'fast';
export type CameraMode = 'cinematic' | 'follow' | 'overview';
export type Unit = 'km' | 'mi';

/** Result of any place lookup. `country` is an upper-case ISO 3166-1 alpha-2 code ('' when unknown). HK, MO and TW keep their own codes. */
export interface Place {
  name: string;
  /** Secondary line in search results: region, country. */
  detail?: string;
  country: string;
  lng: number;
  lat: number;
}

export interface Stop extends Place {
  id: string;
  /** How we travel FROM this stop TO the next one. Ignored on the last stop. */
  modeToNext: Mode;
  /** Hand-picked color of the line FROM this stop, used when `settings.routeColors` is on. Unset = automatic. */
  lineColor?: string;
  /** ISO date yyyy-mm-dd, optional. */
  date?: string;
  /**
   * Track id that starts when the trip arrives here and keeps playing until the next stop
   * that has its own track. 'lib:<slug>' = built-in, 'user:<uuid>' = uploaded file.
   */
  music?: string;
}

/** Geometry of the leg stops[i] -> stops[i+1]. */
export interface Route {
  coords: LngLat[];
  km: number;
  /** Car leg that could not be routed by road, so a straight line is drawn. */
  direct?: boolean;
}

export interface Settings {
  ratio: Ratio;
  mapStyle: MapStyleId;
  /** One color for all routes. */
  lineColor: string;
  /** Gives every route its own color instead. See engine/colors.ts. */
  routeColors: boolean;
  lineWidth: number; // 1..6, default 3.5
  vehicleScale: number; // 0.6..1.8, default 1
  vehicleColor: string;
  pace: Pace;
  camera: CameraMode;
  unit: Unit;
  labels: boolean;
  flags: boolean;
  counter: boolean;
  countryBanner: boolean;
  highlightCountries: boolean;
  intro: boolean;
  outro: boolean;
  muted: boolean;
  volume: number; // 0..1
}

export interface Trip {
  id: string;
  title: string;
  year: number;
  stops: Stop[];
  settings: Settings;
  updatedAt: number;
}

export interface TripStats {
  places: number; // distinct places
  countries: string[]; // ISO2 in order of first visit
  flights: number;
  drives: number;
  flightKm: number;
  driveKm: number;
  totalKm: number;
  earthLaps: number;
  longest?: { from: string; to: string; km: number; mode: Mode };
  furthest?: { name: string; km: number }; // from the first stop
  mostVisited?: { name: string; count: number };
  busiestMonth?: { month: number; count: number }; // 1..12, only when dates exist
}

/** One stretch of the animation, in seconds. */
export type Segment =
  | { kind: 'intro'; start: number; end: number }
  | { kind: 'hold'; stop: number; start: number; end: number }
  | { kind: 'leg'; leg: number; start: number; end: number }
  | { kind: 'outro'; start: number; end: number };

export interface Timeline {
  duration: number;
  segments: Segment[];
  /** Arrival time of each stop. */
  arrivals: number[];
}

/** What the audio engine needs: track `id` is audible from `start` to `end`, crossfading with its neighbours. */
export interface MusicCue { id: string; start: number; end: number }

export const DEFAULT_SETTINGS: Settings = {
  ratio: '9:16', mapStyle: 'satellite', lineColor: '#FFC800', routeColors: true, lineWidth: 3.5, vehicleScale: 1,
  vehicleColor: '#FFFFFF', pace: 'normal', camera: 'cinematic', unit: 'km', labels: true, flags: true,
  counter: true, countryBanner: true, highlightCountries: true, intro: true, outro: true, muted: false, volume: 0.8,
};

/** Logical stage size. Everything (camera zoom, type, line width) is designed at this size and scaled. */
export const STAGE: Record<Ratio, [w: number, h: number]> = {
  '9:16': [540, 960], '16:9': [960, 540], '1:1': [720, 720], '4:5': [640, 800],
};
