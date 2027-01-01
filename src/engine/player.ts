import 'maplibre-gl/dist/maplibre-gl.css';
import { MusicMixer } from '../audio/mixer.ts';
import type { LngLat, Route, Timeline, Trip } from '../types.ts';
import { clamp } from './geo.ts';
import { Globe } from './globe.ts';
import { THEMES } from './mapstyle.ts';
import { drawSpace, loadAssets, Overlay } from './overlay.ts';
import { Scene } from './scene.ts';
import { musicCues } from './timeline.ts';

interface Events { time: (t: number) => void; state: (playing: boolean) => void; mapclick: (p: LngLat) => void; explore: (on: boolean) => void }

/** Interactive preview. Plays the scene in real time and lets people move the map while paused. */
export class Player {
  playing = false;
  time = 0;
  timeline: Timeline = { duration: 0, segments: [], arrivals: [] };
  private scene: Scene | null = null;
  private globe: Globe | null = null;
  private overlay = new Overlay();
  private mixer = new MusicMixer();
  private space = document.createElement('canvas');
  private mapBox = document.createElement('div');
  private canvas = document.createElement('canvas');
  private listeners: { [K in keyof Events]: Set<Events[K]> } = { time: new Set(), state: new Set(), mapclick: new Set(), explore: new Set() };
  private raf = 0;
  private clock = 0;
  private exploring = false;
  private tripId = '';
  private spaceKey = '';

  constructor(private container: HTMLElement) {
    for (const el of [this.space, this.mapBox, this.canvas]) {
      Object.assign(el.style, { position: 'absolute', inset: '0', width: '100%', height: '100%' });
      container.append(el);
    }
    this.canvas.style.pointerEvents = 'none';
    this.canvas.setAttribute('aria-hidden', 'true');
  }

  on<K extends keyof Events>(ev: K, cb: Events[K]): () => void {
    this.listeners[ev].add(cb);
    return () => { this.listeners[ev].delete(cb); };
  }
  private emit<K extends keyof Events>(ev: K, ...args: Parameters<Events[K]>) {
    this.listeners[ev].forEach((cb) => (cb as (...a: Parameters<Events[K]>) => void)(...args));
  }

  setData(trip: Trip, routes: (Route | undefined)[]) {
    const scene = new Scene(trip, routes);
    this.scene = scene;
    this.timeline = scene.timeline;
    if (trip.id !== this.tripId) { this.tripId = trip.id; this.time = 0; this.pause(); }
    this.time = clamp(this.time, 0, this.timeline.duration);
    if (!this.globe) this.createGlobe(scene); else this.globe.setStyle(trip.settings);
    this.mixer.setCues(musicCues(trip, scene.timeline), scene.timeline.duration);
    this.mixer.setGain(trip.settings.volume, trip.settings.muted);
    void loadAssets(scene).then(() => this.globe?.map.triggerRepaint());
    this.paintSpace();
    if (!this.exploring) this.show();
    else this.globe!.map.triggerRepaint();
  }

  private createGlobe(scene: Scene) {
    this.globe = new Globe(this.mapBox, scene.settings, { interactive: true });
    const { map } = this.globe;
    map.on('render', () => this.paint());
    map.on('click', (e) => this.emit('mapclick', [e.lngLat.lng, e.lngLat.lat]));
    map.on('load', () => this.show());
    map.on('error', (e) => console.warn('map', e.error?.message));
    const explore = (e: { originalEvent?: unknown }) => {
      if (!e.originalEvent || this.exploring) return;
      this.pause();
      this.exploring = true;
      this.emit('explore', true);
    };
    for (const ev of ['dragstart', 'zoomstart', 'rotatestart', 'pitchstart'] as const) map.on(ev, explore);
  }

  private get k() { return this.scene ? this.mapBox.clientWidth / this.scene.size[0] : 1; }

  private show() {
    if (!this.scene || !this.globe || !this.mapBox.clientWidth) return;
    this.globe.setView(this.scene.view(this.time, this.k));
    this.globe.map.triggerRepaint();
  }

  /** Runs inside MapLibre's own render, so map and overlay always belong to the same camera. */
  private paint() {
    const { scene, globe, canvas } = this;
    if (!scene || !globe) return;
    const w = this.mapBox.clientWidth;
    const h = this.mapBox.clientHeight;
    if (!w || !h) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
    const pw = Math.round(w * dpr);
    const ph = Math.round(h * dpr);
    if (canvas.width !== pw || canvas.height !== ph) { canvas.width = pw; canvas.height = ph; }
    globe.setCountries(scene, this.time);
    const k = w / scene.size[0];
    const { map } = globe;
    const c = map.getCenter();
    const pad = map.getPadding();
    const ctx = canvas.getContext('2d')!;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, pw, ph);
    ctx.setTransform(dpr * k, 0, 0, dpr * k, 0, 0);
    this.overlay.draw(ctx, scene, this.time, {
      center: [c.lng, c.lat], zoom: map.getZoom() - Math.log2(k), pitch: map.getPitch(), bearing: map.getBearing(),
      width: scene.size[0], height: h / k,
      ox: ((pad.left ?? 0) - (pad.right ?? 0)) / 2 / k, oy: ((pad.top ?? 0) - (pad.bottom ?? 0)) / 2 / k,
    });
  }

  private paintSpace() {
    if (!this.scene) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const w = Math.round(this.mapBox.clientWidth * dpr);
    const h = Math.round(this.mapBox.clientHeight * dpr);
    const key = `${w}x${h}${this.scene.settings.mapStyle}`;
    if (!w || !h || key === this.spaceKey) return;
    this.spaceKey = key;
    this.space.width = w;
    this.space.height = h;
    drawSpace(this.space.getContext('2d')!, w, h, w / this.scene.size[0], THEMES[this.scene.settings.mapStyle]);
  }

  private tick = (now: number) => {
    if (!this.playing) return;
    // After a long stall (hidden tab, slow device) the film continues from where it was; music is realigned.
    const dt = (now - this.clock) / 1000;
    this.clock = now;
    this.time += Math.min(dt, 0.25);
    if (dt > 0.5) this.mixer.seek(this.time);
    const end = this.timeline.duration;
    if (this.time >= end) this.time = end;
    this.show();
    this.emit('time', this.time);
    if (this.time >= end) { this.pause(); return; }
    this.raf = requestAnimationFrame(this.tick);
  };

  play() {
    if (this.playing || !this.timeline.duration) return;
    if (this.time >= this.timeline.duration - 0.05) this.time = 0;
    this.leaveExplore();
    this.playing = true;
    this.clock = performance.now();
    this.mixer.play(this.time);
    this.emit('state', true);
    this.raf = requestAnimationFrame(this.tick);
  }

  pause() {
    if (!this.playing) return;
    this.playing = false;
    cancelAnimationFrame(this.raf);
    this.mixer.pause();
    this.emit('state', false);
  }

  toggle() { if (this.playing) this.pause(); else this.play(); }

  seek(t: number) {
    this.time = clamp(t, 0, this.timeline.duration);
    this.leaveExplore();
    this.mixer.seek(this.time);
    this.show();
    this.emit('time', this.time);
  }

  focusStop(i: number) {
    const at = this.timeline.arrivals[i];
    if (at === undefined) return;
    this.pause();
    this.seek(at + 0.35);
  }

  private leaveExplore() {
    if (!this.exploring) return;
    this.exploring = false;
    this.globe?.map.stop();
    this.emit('explore', false);
  }

  resize() {
    if (!this.globe) return;
    this.globe.map.resize();
    this.paintSpace();
    if (!this.exploring) this.show();
  }

  destroy() {
    this.pause();
    this.mixer.destroy();
    this.overlay.destroy();
    this.globe?.destroy();
    this.globe = null;
    this.container.replaceChildren();
  }
}
