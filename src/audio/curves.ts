import type { MusicCue } from '../types';

/** Pure timing and gain maths shared by the live mixer and the offline render. */
export const CROSSFADE = 1.2;
export const FADE_IN = 0.6;
export const END_FADE = 2;
const STEP = 0.02;
const TOUCH = 0.05; // cues closer than this count as neighbours

/** A cue with its audible window. Fades are equal-power from a0 to a1 and from r0 to r1. */
export interface Voice { id: string; start: number; end: number; a0: number; a1: number; r0: number; r1: number }

/** Sorts and clamps cues, joins neighbours that use the same track, and works out fades. */
export function buildVoices(cues: readonly MusicCue[], duration: number): Voice[] {
  const list: MusicCue[] = [];
  for (const c of [...cues].sort((a, b) => a.start - b.start)) {
    const start = Math.max(0, c.start), end = Math.min(duration, c.end);
    if (!c.id || !(end - start > 0.01)) continue;
    const prev = list[list.length - 1];
    if (prev && prev.end > start) prev.end = start;
    if (prev && prev.id === c.id && start - prev.end < TOUCH) prev.end = end;
    else list.push({ id: c.id, start, end });
  }
  const used = list.filter((c) => c.end - c.start > 0.01);
  return used.map((c, i) => {
    const prev = used[i - 1], next = used[i + 1], len = c.end - c.start;
    // Half a crossfade, shortened so that fades never overlap inside a very short cue.
    const half = (o: MusicCue) => Math.min(CROSSFADE / 2, len / 2, (o.end - o.start) / 2);
    const inJoin = prev && c.start - prev.end < TOUCH ? half(prev) : 0;
    const outJoin = next && next.start - c.end < TOUCH ? half(next) : 0;
    const a0 = inJoin ? c.start - inJoin : c.start;
    const a1 = inJoin ? c.start + inJoin : c.start + Math.min(FADE_IN, len / 2);
    const r1 = outJoin ? c.end + outJoin : c.end;
    // The end of the timeline has its own longer fade, see endFade.
    const r0 = outJoin ? c.end - outJoin : c.end >= duration - TOUCH ? c.end : c.end - Math.min(CROSSFADE, len / 2);
    return { ...c, a0, a1, r0, r1 };
  });
}

const clamp01 = (x: number) => (x < 0 ? 0 : x > 1 ? 1 : x);

/** Closing fade of the whole timeline. */
export function endFade(t: number, duration: number): number {
  return Math.sin((clamp01((duration - t) / Math.min(END_FADE, duration / 2)) * Math.PI) / 2);
}

/** Gain of one voice at timeline time t, 0..1, before volume. */
export function voiceGain(v: Voice, t: number, duration: number): number {
  if (t < v.a0 || t > v.r1) return 0;
  const a = v.a1 > v.a0 ? Math.sin((clamp01((t - v.a0) / (v.a1 - v.a0)) * Math.PI) / 2) : 1;
  const r = v.r1 > v.r0 ? Math.cos((clamp01((t - v.r0) / (v.r1 - v.r0)) * Math.PI) / 2) : 1;
  return a * r * endFade(t, duration);
}

/** [time, gain] points to join with straight lines, from `from` to `to`; dense only where the gain moves. */
export function gainPoints(v: Voice, duration: number, from = 0, to = duration): [number, number][] {
  const t0 = Math.max(from, v.a0), t1 = Math.min(to, v.r1);
  if (!(t1 > t0)) return [];
  const times = new Set<number>([t0, t1]);
  const end = duration - Math.min(END_FADE, duration / 2);
  for (const [s, e] of [[v.a0, v.a1], [v.r0, v.r1], [end, duration]] as const) {
    const n = Math.max(1, Math.ceil((e - s) / STEP));
    for (let i = 0; i <= n; i++) {
      const t = s + ((e - s) * i) / n;
      if (t > t0 && t < t1) times.add(t);
    }
  }
  return [...times].sort((a, b) => a - b).map((t) => [t, voiceGain(v, t, duration)]);
}

/** Region of a decoded buffer that repeats, in seconds. */
export interface LoopRegion { start: number; length: number; builtin: boolean }

/**
 * Position inside the buffer at timeline time t. A built-in loop has its downbeat exactly on cue.start, and the
 * crossfade before it plays the loop's own ending. An uploaded song begins with the fade, so its opening is never
 * preceded by its last second.
 */
export function bufferOffset(v: Voice, t: number, loop: LoopRegion): number {
  const pos = t - (loop.builtin ? v.start : v.a0);
  return loop.start + (((pos % loop.length) + loop.length) % loop.length);
}
