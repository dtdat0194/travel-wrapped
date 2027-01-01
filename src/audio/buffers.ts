import { LIB_PRE_ROLL, TRACKS } from './library';
import { readUserTrack } from './userTracks';
import type { LoopRegion } from './curves';

export interface Loaded { buffer: AudioBuffer; loop: LoopRegion; /** Loudness match, 1 for built-in tracks. */ trim: number }

const MAX_SECONDS = 600; // longest part of an upload that is kept decoded
const files = new Map<string, Promise<ArrayBuffer>>();

/** Encoded library file, downloaded once per page. */
function libraryBytes(id: string): Promise<ArrayBuffer> {
  let p = files.get(id);
  if (!p) {
    const track = TRACKS.find((t) => t.id === id);
    p = track
      ? fetch(track.url).then((r) => {
          if (!r.ok) throw new Error(`HTTP ${r.status}`);
          return r.arrayBuffer();
        })
      : Promise.reject(new Error('unknown track'));
    files.set(id, p);
    p.catch(() => files.delete(id)); // a failed download can be retried
  }
  return p;
}

/** Starts the download early so the first play is quick. Needs no audio context. */
export function prefetch(id: string): void {
  if (id.startsWith('lib:')) libraryBytes(id).catch(() => undefined);
}

/** Decodes a track at the context's rate. Resolves null, with a warning, when it is missing or unreadable. */
export async function loadTrack(ctx: BaseAudioContext, id: string): Promise<Loaded | null> {
  try {
    const lib = TRACKS.find((t) => t.id === id);
    const bytes = lib ? await libraryBytes(id) : await readUserTrack(id);
    if (!bytes) throw new Error('track not found in this browser');
    const buffer = await ctx.decodeAudioData(bytes.slice(0)); // decoding detaches its input
    if (lib) return { buffer, trim: 1, loop: { start: LIB_PRE_ROLL, length: lib.duration, builtin: true } };
    return prepareUpload(ctx, buffer);
  } catch (e) {
    console.warn(`[audio] skipping ${id}:`, e);
    return null;
  }
}

/** Trims very long files, softens the ends so the repeat does not click, and matches loudness to the library. */
function prepareUpload(ctx: BaseAudioContext, full: AudioBuffer): Loaded {
  let buffer = full;
  const rate = full.sampleRate;
  if (full.duration > MAX_SECONDS) {
    buffer = ctx.createBuffer(Math.min(2, full.numberOfChannels), MAX_SECONDS * rate, rate);
    for (let c = 0; c < buffer.numberOfChannels; c++) buffer.copyToChannel(full.getChannelData(c).subarray(0, buffer.length), c);
  }
  const fade = Math.min(Math.round(0.03 * rate), buffer.length >> 2);
  let sum = 0, peak = 0;
  for (let c = 0; c < buffer.numberOfChannels; c++) {
    const d = buffer.getChannelData(c);
    for (let i = 0; i < d.length; i++) {
      const a = Math.abs(d[i]!);
      if (a > peak) peak = a;
      sum += a * a;
    }
    for (let i = 0; i < fade; i++) {
      d[i]! *= i / fade;
      d[d.length - 1 - i]! *= i / fade;
    }
  }
  const rms = Math.sqrt(sum / (buffer.length * buffer.numberOfChannels));
  // Built-in tracks sit near -18 dBFS RMS; lift quiet files only as far as their peaks allow.
  const trim = rms > 1e-5 ? Math.max(0.25, Math.min(0.12 / rms, 2, peak > 0 ? 0.9 / peak : 1)) : 1;
  return { buffer, trim, loop: { start: 0, length: buffer.duration, builtin: false } };
}
