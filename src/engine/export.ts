import {
  AudioBufferSource, BufferTarget, CanvasSource, canEncodeAudio, getFirstEncodableAudioCodec, getFirstEncodableVideoCodec, Mp4OutputFormat, Output,
} from 'mediabunny';
import { renderMixChunks } from '../audio/mixer.ts';
import type { Route, Trip } from '../types.ts';
import { Globe } from './globe.ts';
import { THEMES } from './mapstyle.ts';
import { drawSpace, loadAssets, Overlay } from './overlay.ts';
import { Scene } from './scene.ts';
import { musicCues } from './timeline.ts';

export interface ExportOptions { height: 720 | 1080 | 1440 | 2160; fps: 30 | 60 }
export interface ExportHooks { onProgress(p: { ratio: number; stage: 'prepare' | 'render' | 'finish'; etaSec?: number }): void; signal: AbortSignal }

const slug = (trip: Trip) => `tripwrap-${trip.title.normalize('NFD').replace(/[\u0300-\u036f]/g, '').replace(/[đĐ]/g, 'd').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'hanh-trinh'}-${trip.year}`;
/** Not throttled in background tabs, unlike timers and animation frames. */
const yieldNow = () => new Promise<void>((resolve) => {
  const c = new MessageChannel();
  c.port1.onmessage = () => { c.port1.close(); resolve(); };
  c.port2.postMessage(0);
});
const sleep = (ms: number) => new Promise<void>((r) => setTimeout(r, ms));

/** Off-screen stage at the exact output size, drawn by the same code as the preview. */
export class FilmStage {
  readonly canvas = document.createElement('canvas');
  private host = document.createElement('div');
  private space = document.createElement('canvas');
  private globe: Globe;
  private overlay: Overlay;
  private ctx: CanvasRenderingContext2D;
  private k: number;
  /** Frames drawn before every tile had arrived. */
  incomplete = 0;

  constructor(private scene: Scene, shortSide: number) {
    const [w, h] = scene.size;
    this.k = shortSide / Math.min(w, h);
    const even = (x: number) => Math.round(x / 2) * 2;
    this.canvas.width = even(w * this.k);
    this.canvas.height = even(h * this.k);
    this.ctx = this.canvas.getContext('2d', { alpha: false })!;
    Object.assign(this.host.style, { position: 'fixed', left: '-20000px', top: '0', width: `${w}px`, height: `${h}px`, pointerEvents: 'none' });
    document.body.append(this.host);
    this.globe = new Globe(this.host, scene.settings, { interactive: false, pixelRatio: this.k });
    this.overlay = new Overlay(Math.min(Math.round(150 * this.k * Math.max(1, scene.settings.vehicleScale)), 1024));
    this.space.width = this.canvas.width;
    this.space.height = this.canvas.height;
    drawSpace(this.space.getContext('2d')!, this.space.width, this.space.height, this.k, THEMES[scene.settings.mapStyle]);
  }

  ready() { return Promise.race([Promise.all([this.globe.ready(), loadAssets(this.scene)]), sleep(20000).then(() => { throw new Error('map-timeout'); })]); }

  async frame(t: number, signal?: AbortSignal, patience = 6000) {
    const { map } = this.globe;
    const view = this.scene.view(t);
    this.globe.setView(view);
    this.globe.setCountries(this.scene, t);
    map.redraw();
    const until = performance.now() + patience;
    // Wait for the tiles without redrawing in between, otherwise slow GPUs pile up a queue of wasted frames.
    while (!map.areTilesLoaded()) {
      if (signal?.aborted) return;
      if (performance.now() > until) { this.incomplete++; map.redraw(); break; }
      // Tile events keep arriving in background tabs, where timers slow to a crawl.
      await Promise.race([new Promise<void>((r) => { void map.once('data', () => r()); }), sleep(150)]);
      await yieldNow();
      if (map.areTilesLoaded()) map.redraw();
    }
    const { ctx, canvas } = this;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.drawImage(this.space, 0, 0);
    ctx.drawImage(map.getCanvas(), 0, 0, canvas.width, canvas.height);
    ctx.setTransform(this.k, 0, 0, this.k, 0, 0);
    this.overlay.draw(ctx, this.scene, t, view);
  }

  destroy() {
    this.overlay.destroy();
    this.globe.destroy();
    this.host.remove();
    this.canvas.width = this.canvas.height = 0;
  }
}

export async function exportVideo(trip: Trip, routes: (Route | undefined)[], opts: ExportOptions, hooks: ExportHooks): Promise<{ blob: Blob; filename: string; note?: string }> {
  const { signal, onProgress } = hooks;
  const scene = new Scene(trip, routes);
  const { duration } = scene.timeline;
  if (scene.stops.length < 2) throw new Error('need-stops');
  if (typeof VideoEncoder === 'undefined') throw new Error('Trình duyệt này chưa hỗ trợ xuất video. Hãy mở bằng Chrome, Edge hoặc Safari mới nhất.');
  const abort = () => { if (signal.aborted) throw new DOMException('Aborted', 'AbortError'); };
  abort();
  onProgress({ ratio: 0, stage: 'prepare' });

  const stage = new FilmStage(scene, opts.height);
  let output: Output | null = null;
  let lock: { release(): Promise<void> } | undefined;
  try {
    lock = await navigator.wakeLock?.request('screen').catch(() => undefined);
    await stage.ready();
    abort();
    const { width, height } = stage.canvas;
    const bitrate = Math.round(width * height * (opts.fps === 60 ? 0.17 : 0.12) * 30 * (opts.fps === 60 ? 1.2 : 1));
    const codec = await getFirstEncodableVideoCodec(['avc', 'hevc', 'vp9', 'av1'], { width, height, bitrate });
    if (!codec) throw new Error('Trình duyệt không mã hóa được video ở chất lượng này. Hãy chọn 1080p hoặc 720p.');
    const notes: string[] = [];
    if (codec !== 'avc') notes.push('Trình duyệt này không tạo được video H.264. Nếu video không mở được trên điện thoại, hãy xuất lại bằng Chrome hoặc Safari.');

    output = new Output({ format: new Mp4OutputFormat({ fastStart: 'in-memory' }), target: new BufferTarget() });
    const video = new CanvasSource(stage.canvas, { codec, bitrate, keyFrameInterval: 2, latencyMode: 'quality' });
    output.addVideoTrack(video, { frameRate: opts.fps });

    const cues = musicCues(trip, scene.timeline);
    const wantSound = cues.length > 0 && !trip.settings.muted && trip.settings.volume > 0;
    let audio: AudioBufferSource | null = null;
    if (wantSound) {
      if (!(await canEncodeAudio('aac', { numberOfChannels: 2, sampleRate: 48000, bitrate: 192000 }))) {
        const { registerAacEncoder } = await import('@mediabunny/aac-encoder');
        registerAacEncoder();
      }
      const acodec = await getFirstEncodableAudioCodec(['aac', 'opus'], { numberOfChannels: 2, sampleRate: 48000, bitrate: 192000 });
      if (acodec) { audio = new AudioBufferSource({ codec: acodec, bitrate: 192000 }); output.addAudioTrack(audio); } else notes.push('Trình duyệt này không ghi được nhạc vào video.');
    }
    await output.start();
    // Sound goes in piece by piece, just ahead of the picture, to keep memory flat.
    const mix = audio ? renderMixChunks(cues, duration, trip.settings.volume, 30) : null;
    let heard = 0;
    const feed = async (until: number) => {
      while (mix && audio && heard < until) {
        const { value, done } = await mix.next();
        if (done) { heard = Infinity; audio.close(); break; }
        await audio.add(value);
        heard += value.duration;
      }
    };

    const total = Math.max(1, Math.round(duration * opts.fps));
    const began = performance.now();
    for (let i = 0; i < total; i++) {
      abort();
      const t = i / opts.fps;
      await feed(t + 1);
      await stage.frame(t, signal);
      abort();
      await video.add(t, 1 / opts.fps);
      if (i % 5 === 0) {
        const done = (i + 1) / total;
        const spent = (performance.now() - began) / 1000;
        onProgress({ ratio: done * 0.98, stage: 'render', etaSec: i > 20 ? (spent / done) * (1 - done) : undefined });
        await yieldNow();
      }
    }
    onProgress({ ratio: 0.99, stage: 'finish' });
    video.close();
    await feed(Infinity);
    await output.finalize();
    if (stage.incomplete > opts.fps / 3) notes.push('Mạng chậm nên vài đoạn bản đồ có thể chưa nét. Xuất lại sẽ nhanh và nét hơn vì ảnh đã được lưu tạm.');
    const blob = new Blob([(output.target as BufferTarget).buffer!], { type: 'video/mp4' });
    output = null;
    onProgress({ ratio: 1, stage: 'finish' });
    return { blob, filename: `${slug(trip)}.mp4`, note: notes.join(' ') || undefined };
  } finally {
    if (output) await output.cancel().catch(() => {});
    stage.destroy();
    await lock?.release().catch(() => {});
  }
}

/** The closing frame as a still image, 1080 px on the short side. */
export async function exportPoster(trip: Trip, routes: (Route | undefined)[]): Promise<{ blob: Blob; filename: string }> {
  const scene = new Scene({ ...trip, settings: { ...trip.settings, outro: true } }, routes);
  if (scene.stops.length < 2) throw new Error('need-stops');
  const stage = new FilmStage(scene, 1080);
  try {
    await stage.ready();
    await stage.frame(scene.timeline.duration - 0.5, undefined, 15000);
    const blob = await new Promise<Blob | null>((r) => stage.canvas.toBlob(r, 'image/png'));
    if (!blob) throw new Error('poster');
    return { blob, filename: `${slug(trip)}.png` };
  } finally {
    stage.destroy();
  }
}
