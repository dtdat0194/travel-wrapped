import type { MusicCue } from '../types';
import { loadTrack, prefetch, type Loaded } from './buffers';
import { bufferOffset, buildVoices, gainPoints, type Voice } from './curves';
import { TRACKS } from './library';
import { listUserTracks } from './userTracks';

const DECLICK = 0.003; // time constant: about 10 ms to settle
const LEAD = 0.012;

/** Creates the looping source and gain automation for one voice. `at(t)` maps timeline time to context time. */
function scheduleVoice(ctx: BaseAudioContext, out: AudioNode, v: Voice, track: Loaded, duration: number, from: number, to: number, at: (t: number) => number): AudioBufferSourceNode | null {
  const points = gainPoints(v, duration, from, to);
  if (!points.length) return null;
  const src = ctx.createBufferSource();
  src.buffer = track.buffer;
  src.loop = true;
  src.loopStart = track.loop.start;
  src.loopEnd = track.loop.start + track.loop.length;
  const gain = ctx.createGain();
  gain.gain.value = 0;
  points.forEach(([t, g], i) => {
    if (i === 0) gain.gain.setValueAtTime(g * track.trim, at(t));
    else gain.gain.linearRampToValueAtTime(g * track.trim, at(t));
  });
  src.connect(gain).connect(out);
  const t0 = points[0]![0], t1 = points[points.length - 1]![0];
  src.start(at(t0), bufferOffset(v, t0, track.loop));
  src.stop(at(t1));
  src.onended = () => { src.disconnect(); gain.disconnect(); };
  return src;
}

/** One play-through from a seek point. Dropping it fades its bus, so a seek never clicks or leaves nodes behind. */
interface Take { bus: GainNode; sources: Set<AudioBufferSourceNode>; dead: boolean }

/** Plays the trip's music in the preview, following the player's clock. */
export class MusicMixer {
  private ctx: AudioContext | null = null;
  private master: GainNode | null = null;
  private cues: MusicCue[] = [];
  private voices: Voice[] = [];
  private duration = 0;
  private gain = 0.8;
  private volume = 0.8;
  private take: Take | null = null;
  private playing = false;
  private anchor = { time: 0, clock: 0 }; // timeline time at a performance.now() moment
  private cache = new Map<string, Promise<Loaded | null>>();
  private failed = new Set<string>();
  private previewTake: (Take & { id: string }) | null = null;

  /** Called whenever the previewed track changes, null when it stops. */
  onPreviewChange: ((id: string | null) => void) | null = null;

  get previewing(): string | null { return this.previewTake?.id ?? null; }

  setCues(cues: MusicCue[], duration: number): void {
    if (duration === this.duration && JSON.stringify(cues) === JSON.stringify(this.cues)) return;
    this.cues = cues.map((c) => ({ ...c }));
    this.duration = duration;
    this.voices = buildVoices(cues, duration);
    for (const id of this.cache.keys()) {
      // Decoded audio is large: forget tracks that are no longer used.
      if (id !== this.previewing && !this.voices.some((v) => v.id === id)) this.cache.delete(id);
    }
    if (this.playing) this.restart(this.now());
    else if (this.ctx) for (const v of this.voices) void this.load(v.id); // warm up for the next play
    else for (const v of this.voices) prefetch(v.id);
  }

  setGain(volume: number, muted: boolean): void {
    this.volume = Math.max(0, Math.min(1, volume));
    this.gain = muted ? 0 : this.volume;
    if (this.ctx && this.master) this.master.gain.setTargetAtTime(this.gain, this.ctx.currentTime, 0.03);
    if (this.ctx && this.previewTake) this.previewTake.bus.gain.setTargetAtTime(this.volume, this.ctx.currentTime, 0.03);
  }

  play(t: number): void {
    this.stopPreview();
    this.forgetFailed();
    this.playing = true;
    this.restart(t);
  }

  pause(): void {
    this.anchor = { time: this.now(), clock: performance.now() };
    this.playing = false;
    this.drop(this.take);
    this.take = null;
  }

  seek(t: number): void {
    if (this.playing) this.restart(t);
    else this.anchor = { time: t, clock: performance.now() };
  }

  /** Plays a track from its start; the same id again stops it. Ignores mute, because the user asked to hear it. */
  preview(id: string): void {
    if (this.previewing === id) { this.stopPreview(); return; }
    this.stopPreview();
    this.forgetFailed();
    if (this.playing) this.pause();
    const ctx = this.context();
    const take = { ...this.newTake(ctx.destination, this.volume), id };
    this.previewTake = take;
    this.onPreviewChange?.(id);
    void Promise.all([this.load(id), resume(ctx)]).then(([track]) => {
      if (take.dead) return;
      if (!track) { this.stopPreview(); return; }
      const long = 3600;
      const voice: Voice = { id, start: 0, end: long, a0: 0, a1: 0.05, r0: long, r1: long };
      const base = ctx.currentTime + LEAD;
      const src = scheduleVoice(ctx, take.bus, voice, track, long, 0, long, (t) => base + t);
      if (src) take.sources.add(src);
    });
  }

  stopPreview(): void {
    if (!this.previewTake) return;
    this.drop(this.previewTake);
    this.previewTake = null;
    this.onPreviewChange?.(null);
  }

  destroy(): void {
    this.stopPreview();
    this.playing = false;
    this.drop(this.take);
    this.take = null;
    this.cache.clear();
    void this.ctx?.close().catch(() => undefined);
    this.ctx = this.master = null;
  }

  private context(): AudioContext {
    if (!this.ctx) {
      this.ctx = new AudioContext({ latencyHint: 'interactive' });
      this.master = this.ctx.createGain();
      this.master.gain.value = this.gain;
      this.master.connect(this.ctx.destination);
    }
    return this.ctx;
  }

  /** Tracks that could not be loaded are tried again on the next play, not on every seek. */
  private forgetFailed(): void {
    for (const id of this.failed) this.cache.delete(id);
    this.failed.clear();
  }

  private now(): number {
    return this.playing ? this.anchor.time + (performance.now() - this.anchor.clock) / 1000 : this.anchor.time;
  }

  private load(id: string): Promise<Loaded | null> {
    let p = this.cache.get(id);
    if (!p) {
      p = loadTrack(this.context(), id);
      this.cache.set(id, p);
      void p.then((x) => { if (!x) this.failed.add(id); });
    }
    return p;
  }

  private newTake(out: AudioNode, level: number): Take {
    const ctx = this.context();
    const bus = ctx.createGain();
    bus.gain.value = level;
    bus.connect(out);
    return { bus, sources: new Set(), dead: false };
  }

  private restart(t: number): void {
    this.anchor = { time: t, clock: performance.now() };
    this.drop(this.take);
    this.take = null;
    const voices = this.voices.filter((v) => v.r1 > t);
    if (!voices.length) return;
    const ctx = this.context();
    const take = (this.take = this.newTake(this.master!, 0));
    const ready = resume(ctx);
    for (const v of voices) {
      void Promise.all([this.load(v.id), ready]).then(([track]) => {
        if (take.dead || !track) return;
        // Read both clocks now: loading or resuming may have taken a while, and the picture has moved on.
        const start = this.now() + LEAD, base = ctx.currentTime + LEAD;
        const src = scheduleVoice(ctx, take.bus, v, track, this.duration, start, this.duration, (x) => base + (x - start));
        if (!src) return;
        if (!take.sources.size) take.bus.gain.setTargetAtTime(1, base, DECLICK);
        take.sources.add(src);
      });
    }
  }

  private drop(take: Take | null): void {
    if (!take || take.dead || !this.ctx) return;
    take.dead = true;
    // The audio thread runs ahead of currentTime; a fade dated "now" would start part-way down and click.
    const at = this.ctx.currentTime + LEAD;
    take.bus.gain.cancelScheduledValues(at);
    take.bus.gain.setTargetAtTime(0, at, DECLICK);
    for (const s of take.sources) s.stop(at + 0.03);
    take.sources.clear();
    setTimeout(() => take.bus.disconnect(), 120);
  }
}

async function resume(ctx: AudioContext): Promise<void> {
  if (ctx.state !== 'running') await ctx.resume().catch(() => undefined);
}

const RATE = 48000;

/**
 * The mix in consecutive pieces of `chunk` seconds, 48 kHz stereo, sample-exact when joined.
 * Use it for long videos: one minute of audio takes 23 MB, so a whole long mix may not fit in a phone's memory.
 */
export async function* renderMixChunks(cues: MusicCue[], duration: number, volume: number, chunk = 60): AsyncGenerator<AudioBuffer> {
  const voices = buildVoices(cues, duration);
  if (!voices.length || !(volume > 0)) return;
  const decoder = new OfflineAudioContext(2, 1, RATE);
  const tracks = new Map<string, Loaded>();
  const missing = new Set<string>();
  const total = Math.ceil(duration * RATE), size = Math.round(chunk * RATE);
  for (let s = 0; s < total; s += size) {
    const frames = Math.min(size, total - s), from = s / RATE, to = (s + frames) / RATE;
    const ctx = new OfflineAudioContext(2, frames, RATE);
    const master = ctx.createGain();
    master.gain.value = Math.min(1, volume);
    master.connect(ctx.destination);
    for (const v of voices) {
      if (v.r1 <= from || v.a0 >= to || missing.has(v.id)) continue;
      let track = tracks.get(v.id);
      if (!track) {
        const loaded = await loadTrack(decoder, v.id);
        if (!loaded) { missing.add(v.id); continue; }
        tracks.set(v.id, (track = loaded));
      }
      scheduleVoice(ctx, master, v, track, duration, from, to, (t) => Math.max(0, t - from));
    }
    yield await ctx.startRendering();
    // Free decoded tracks that are not needed again.
    for (const id of tracks.keys()) if (!voices.some((v) => v.id === id && v.r1 > to)) tracks.delete(id);
  }
}

/** Whole mix for the video file, null when nothing is audible. Same curves and track positions as the preview. */
export async function renderMix(cues: MusicCue[], duration: number, volume: number): Promise<AudioBuffer | null> {
  const total = Math.ceil(duration * RATE);
  const ids = new Set(buildVoices(cues, duration).map((v) => v.id));
  if (!ids.size || !(volume > 0)) return null;
  let out: AudioBuffer | null = null, pos = 0, heard = false;
  for await (const part of renderMixChunks(cues, duration, volume, duration > 300 ? 60 : Math.max(duration, 1))) {
    if (part.length === total) return silent(part) ? null : part;
    out ??= new AudioBuffer({ length: total, numberOfChannels: 2, sampleRate: RATE });
    for (let c = 0; c < 2; c++) out.copyToChannel(part.getChannelData(c), c, pos);
    heard ||= !silent(part);
    pos += part.length;
  }
  return heard ? out : null;
}

function silent(b: AudioBuffer): boolean {
  for (let c = 0; c < b.numberOfChannels; c++) if (b.getChannelData(c).some((x) => x !== 0)) return false;
  return true;
}

/** Display name of a built-in or uploaded track. */
export async function trackName(id: string): Promise<string> {
  const lib = TRACKS.find((t) => t.id === id);
  if (lib) return lib.name;
  return (await listUserTracks()).find((t) => t.id === id)?.name ?? 'Bài nhạc đã bị xóa';
}
