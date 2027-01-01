import { create } from 'zustand';
import { englishName } from '../data/places.ts';
import { getRoute } from '../data/routing.ts';
import { suggestTrack } from '../audio/library.ts';
import { haversineKm } from '../engine/geo.ts';
import { DEFAULT_SETTINGS, type LngLat, type Mode, type Place, type Route, type Settings, type Stop, type Trip } from '../types.ts';
import { cleanTrip, uid } from './validate.ts';

/** In January and February people are still looking back at last year. */
const recapYear = (d = new Date()) => d.getFullYear() - (d.getMonth() < 2 ? 1 : 0);

const KEY = 'tripwrap.v1';
const HISTORY = 100;
const COALESCE_MS = 900;
/** Below this distance a new leg starts as a drive; above it, as a flight. */
const DRIVE_KM = 320;
/** Within one country, a new track is suggested only after moving this far. */
const REGION_KM = 350;

export interface Toast { id: string; text: string; action?: { label: string; run: () => void }; tone?: 'error' }
type NewStop = Place & { mode?: Mode; date?: string };

export interface State {
  trips: Trip[];
  trip: Trip;
  routes: (Route | undefined)[];
  past: Trip[];
  future: Trip[];
  /** Index the next chosen place is inserted at; null = at the end. */
  insertAt: number | null;
  mapPick: boolean;
  toasts: Toast[];
  saveFailed: boolean;

  addPlaces(places: NewStop[]): void;
  updateStop(id: string, patch: Partial<Pick<Stop, 'name' | 'date' | 'music' | 'lineColor'>>): void;
  removeStop(id: string): void;
  moveStop(from: number, to: number): void;
  setMode(index: number, mode: Mode): void;
  setAllModes(mode: Mode): void;
  /** Forgets every hand-picked route color. */
  resetRouteColors(): void;
  returnHome(): void;
  suggestMusic(): number;
  setTrip(patch: Partial<Pick<Trip, 'title' | 'year'>>): void;
  setSettings(patch: Partial<Settings>): void;
  undo(): void;
  redo(): void;
  setInsertAt(i: number | null): void;
  setMapPick(on: boolean): void;

  newTrip(): void;
  openTrip(id: string): void;
  duplicateTrip(): void;
  deleteTrip(id: string): void;
  importTrip(json: unknown): boolean;
  loadSample(trip: Trip): void;

  toast(text: string, opts?: Omit<Toast, 'id' | 'text'>): void;
  dismissToast(id: string): void;
}

export const point = (p: Place): LngLat => [p.lng, p.lat];

export const blankTrip = (): Trip => ({
  id: uid(),
  title: 'My trip',
  year: recapYear(),
  stops: [],
  settings: { ...DEFAULT_SETTINGS },
  updatedAt: Date.now(),
});

/** Trips saved before the app was in English still hold Vietnamese built-in names. */
let english = true;

function load(): { trips: Trip[]; trip: Trip } {
  try {
    const raw = JSON.parse(localStorage.getItem(KEY) ?? 'null') as { trips?: unknown[]; currentId?: string; lang?: string } | null;
    const trips = (raw?.trips ?? []).map(cleanTrip).filter((t): t is Trip => t !== null);
    english = !trips.length || raw?.lang === 'en';
    if (trips.length) return { trips, trip: trips.find((t) => t.id === raw?.currentId) ?? trips[0] };
  } catch { /* first visit, blocked storage or damaged data: start clean */ }
  const trip = blankTrip();
  return { trips: [trip], trip };
}

const guessMode = (a: Place, b: Place): Mode => (haversineKm(point(a), point(b)) <= DRIVE_KM ? 'car' : 'flight');

let lastKey = '';
let lastAt = 0;

export const useStore = create<State>()((set, get) => {
  /** Applies an edit to the open trip. Edits sharing `key` in quick succession become one undo step. */
  const edit = (fn: (t: Trip) => Partial<Trip>, key = '', history = true) => {
    const s = get();
    const patch = fn(s.trip);
    const trip: Trip = { ...s.trip, ...patch, updatedAt: Date.now() };
    const now = Date.now();
    const merge = key !== '' && key === lastKey && now - lastAt < COALESCE_MS && s.past.length > 0;
    if (history) { lastKey = key; lastAt = now; }
    set({
      trip,
      trips: s.trips.map((t) => (t.id === trip.id ? trip : t)),
      ...(history ? { past: merge ? s.past : [...s.past, s.trip].slice(-HISTORY), future: [] } : {}),
    });
  };

  const travel = (from: 'past' | 'future') => {
    const s = get();
    const target = from === 'past' ? s.past.at(-1) : s.future[0];
    if (!target) return;
    lastKey = '';
    // Sound on/off is a listening choice, not an edit, so undo leaves it alone.
    const { muted, volume } = s.trip.settings;
    const trip = { ...target, settings: { ...target.settings, muted, volume }, updatedAt: Date.now() };
    set({
      trip,
      trips: s.trips.map((t) => (t.id === trip.id ? trip : t)),
      past: from === 'past' ? s.past.slice(0, -1) : [...s.past, s.trip],
      future: from === 'past' ? [s.trip, ...s.future] : s.future.slice(1),
      insertAt: null,
    });
  };

  const open = (trip: Trip, trips = get().trips) => {
    lastKey = '';
    set({ trip, trips, past: [], future: [], insertAt: null, mapPick: false });
  };

  return {
    ...load(),
    routes: [],
    past: [],
    future: [],
    insertAt: null,
    mapPick: false,
    toasts: [],
    saveFailed: false,

    addPlaces: (places) => {
      if (!places.length) return;
      edit((t) => {
        const stops = [...t.stops];
        const at = Math.min(get().insertAt ?? stops.length, stops.length);
        const fresh: Stop[] = places.map(({ mode, ...p }) => ({ ...p, id: uid(), modeToNext: mode ?? 'flight' }));
        stops.splice(at, 0, ...fresh);
        // Choose a sensible vehicle for every leg that did not exist before.
        for (let i = Math.max(0, at - 1); i < at + fresh.length && i < stops.length - 1; i++) {
          const given = i >= at ? places[i - at].mode : undefined;
          stops[i] = { ...stops[i], modeToNext: given ?? guessMode(stops[i], stops[i + 1]) };
        }
        return { stops };
      });
      set({ insertAt: null });
    },
    updateStop: (id, patch) =>
      edit((t) => ({ stops: t.stops.map((s) => (s.id === id ? { ...s, ...patch } : s)) }), `stop:${id}:${Object.keys(patch).join()}`),
    removeStop: (id) => {
      const stop = get().trip.stops.find((s) => s.id === id);
      if (!stop) return;
      edit((t) => ({ stops: t.stops.filter((s) => s.id !== id) }));
      set({ insertAt: null });
      get().toast(`Deleted ${stop.name}`, { action: { label: 'Undo', run: () => get().undo() } });
    },
    moveStop: (from, to) => {
      const n = get().trip.stops.length;
      if (from === to || from < 0 || to < 0 || from >= n || to >= n) return;
      edit((t) => {
        const stops = [...t.stops];
        stops.splice(to, 0, ...stops.splice(from, 1));
        return { stops };
      });
      set({ insertAt: null });
    },
    setMode: (index, mode) =>
      edit((t) => ({ stops: t.stops.map((s, i) => (i === index ? { ...s, modeToNext: mode } : s)) })),
    setAllModes: (mode) => edit((t) => ({ stops: t.stops.map((s) => ({ ...s, modeToNext: mode })) })),
    resetRouteColors: () => edit((t) => ({ stops: t.stops.map(({ lineColor: _, ...s }) => s) })),
    returnHome: () => {
      const first = get().trip.stops[0];
      if (!first) return;
      set({ insertAt: null });
      const { name, detail, country, lng, lat } = first;
      get().addPlaces([{ name, detail, country, lng, lat }]);
    },
    suggestMusic: () => {
      const stops = get().trip.stops;
      let last: Stop | undefined;
      let previous: string | undefined;
      let added = 0;
      const next = stops.map((s, i) => {
        const moved = !last || s.country !== last.country || haversineKm(point(last), point(s)) > REGION_KM;
        if (s.music) { last = s; previous = s.music; return s; }
        if (!moved) return s;
        let music = suggestTrack(s, i);
        for (let k = 1; music === previous && k < 12; k++) music = suggestTrack(s, i + k);
        last = s;
        if (music === previous) return s;
        previous = music;
        added++;
        return { ...s, music };
      });
      if (added) edit(() => ({ stops: next }));
      return added;
    },
    setTrip: (patch) => edit(() => patch, `trip:${Object.keys(patch).join()}`),
    setSettings: (patch) => {
      const keys = Object.keys(patch);
      const listening = keys.every((k) => k === 'muted' || k === 'volume');
      edit((t) => ({ settings: { ...t.settings, ...patch } }), `set:${keys.join()}`, !listening);
    },
    undo: () => travel('past'),
    redo: () => travel('future'),
    setInsertAt: (insertAt) => set({ insertAt }),
    setMapPick: (mapPick) => set({ mapPick }),

    newTrip: () => { const t = blankTrip(); open(t, [t, ...get().trips]); },
    openTrip: (id) => { const t = get().trips.find((x) => x.id === id); if (t) open(t); },
    duplicateTrip: () => {
      const t = { ...get().trip, id: uid(), title: `${get().trip.title} (copy)`.slice(0, 120), updatedAt: Date.now() };
      open(t, [t, ...get().trips]);
    },
    deleteTrip: (id) => {
      const rest = get().trips.filter((t) => t.id !== id);
      const trips = rest.length ? rest : [blankTrip()];
      if (get().trip.id === id) open(trips[0], trips);
      else set({ trips });
    },
    importTrip: (json) => {
      const t = cleanTrip(json);
      if (!t) return false;
      const trip = { ...t, id: uid(), updatedAt: Date.now() };
      open(trip, [trip, ...get().trips]);
      return true;
    },
    loadSample: (sample) => {
      const trip = { ...sample, id: uid(), updatedAt: Date.now() };
      // An untouched blank trip is replaced rather than left behind.
      open(trip, [trip, ...get().trips.filter((t) => t.id !== get().trip.id || t.stops.length > 0)]);
    },

    toast: (text, opts) => set((s) => ({ toasts: [...s.toasts.slice(-2), { id: uid(), text, ...opts }] })),
    dismissToast: (id) => set((s) => ({ toasts: s.toasts.filter((t) => t.id !== id) })),
  };
});

/* ---------- routes: one lookup per distinct leg, kept across reorders and undo ---------- */

const cache = new Map<string, Route>();
const pending = new Map<string, AbortController>();
const queue: { key: string; a: LngLat; b: LngLat; mode: Mode }[] = [];
let running = 0;
let publishTimer: ReturnType<typeof setTimeout> | undefined;

const legKey = (a: Stop, b: Stop) =>
  `${a.modeToNext}|${a.lng.toFixed(5)},${a.lat.toFixed(5)}|${b.lng.toFixed(5)},${b.lat.toFixed(5)}`;

function publishRoutes() {
  clearTimeout(publishTimer);
  publishTimer = undefined;
  const { trip, routes } = useStore.getState();
  const next = trip.stops.slice(0, -1).map((s, i) => cache.get(legKey(s, trip.stops[i + 1])));
  if (next.length !== routes.length || next.some((r, i) => r !== routes[i])) useStore.setState({ routes: next });
}

function pump() {
  while (running < 4 && queue.length) {
    const { key, a, b, mode } = queue.shift()!;
    const ctl = new AbortController();
    pending.set(key, ctl);
    running++;
    getRoute(a, b, mode, ctl.signal)
      .catch((): Route | null =>
        ctl.signal.aborted ? null : { coords: [a, b], km: haversineKm(a, b), ...(mode === 'car' ? { direct: true } : {}) })
      .then((route) => {
        if (route && !ctl.signal.aborted) cache.set(key, route);
        if (pending.get(key) === ctl) pending.delete(key);
        running--;
        publishTimer ??= setTimeout(publishRoutes, 60); // many legs finishing together = one redraw
        pump();
      });
  }
}

function syncRoutes() {
  const { stops } = useStore.getState().trip;
  const wanted = new Map<string, { a: LngLat; b: LngLat; mode: Mode }>();
  for (let i = 0; i < stops.length - 1; i++) {
    const key = legKey(stops[i], stops[i + 1]);
    if (!cache.has(key)) wanted.set(key, { a: point(stops[i]), b: point(stops[i + 1]), mode: stops[i].modeToNext });
  }
  for (const [key, ctl] of pending) if (!wanted.has(key)) { ctl.abort(); pending.delete(key); }
  queue.length = 0;
  for (const [key, leg] of wanted) if (!pending.has(key)) queue.push({ key, ...leg });
  publishRoutes();
  pump();
}

useStore.subscribe((s, prev) => { if (s.trip.stops !== prev.trip.stops) syncRoutes(); });
syncRoutes();

/* ---------- one-time move of saved trips to English ---------- */

const TITLES: Record<string, string> = { 'Hành trình của tôi': 'My trip', 'Một năm rong ruổi': 'A year on the move' };

export async function moveToEnglish() {
  if (english) return;
  const names = new Map<string, string>();
  for (const s of useStore.getState().trips.flatMap((t) => t.stops)) {
    const name = await englishName(s);
    if (name === undefined) return; // city list not loaded: try again next visit
    if (name !== s.name) names.set(`${s.id}|${s.name}`, name);
  }
  english = true;
  const move = (t: Trip): Trip => ({
    ...t, title: TITLES[t.title] ?? t.title,
    stops: t.stops.map((s) => { const name = names.get(`${s.id}|${s.name}`); return name ? { ...s, name } : s; }),
  });
  useStore.setState((s) => {
    const trips = s.trips.map(move);
    return { trips, trip: trips.find((t) => t.id === s.trip.id) ?? s.trip, past: s.past.map(move), future: s.future.map(move) };
  });
}

/* ---------- autosave ---------- */

let saveTimer: ReturnType<typeof setTimeout> | undefined;

export function saveNow() {
  clearTimeout(saveTimer);
  saveTimer = undefined;
  const { trips, trip, saveFailed } = useStore.getState();
  try {
    localStorage.setItem(KEY, JSON.stringify({ trips, currentId: trip.id, ...(english && { lang: 'en' }) }));
    if (saveFailed) useStore.setState({ saveFailed: false });
  } catch {
    if (!saveFailed) {
      useStore.setState({ saveFailed: true });
      useStore.getState().toast('Browser storage is full. Download the trip file so you keep your work.', { tone: 'error' });
    }
  }
}

useStore.subscribe((s, prev) => {
  if (s.trips !== prev.trips || s.trip !== prev.trip) {
    clearTimeout(saveTimer);
    saveTimer = setTimeout(saveNow, 400);
  }
});
if (typeof window !== 'undefined') window.addEventListener('pagehide', () => { if (saveTimer) saveNow(); });

void moveToEnglish();
