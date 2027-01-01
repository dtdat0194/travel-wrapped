import { describe, expect, it } from 'vitest';
import { bufferOffset, buildVoices, endFade, gainPoints, voiceGain } from '../src/audio/curves';
import { suggestTrack, TRACKS } from '../src/audio/library';
import { checkTrackFile, trackNameFromFile } from '../src/audio/userTracks';

const D = 30;
const cues = [{ id: 'a', start: 2, end: 10 }, { id: 'b', start: 10, end: 20 }, { id: 'c', start: 20, end: D }];
const [a, b, c] = buildVoices(cues, D) as [ReturnType<typeof buildVoices>[0], ReturnType<typeof buildVoices>[0], ReturnType<typeof buildVoices>[0]];

describe('gain curves', () => {
  it('crossfades at equal power, centred on the boundary', () => {
    expect(voiceGain(a, 10, D)).toBeCloseTo(Math.SQRT1_2, 5);
    for (let t = 9.3; t <= 10.7; t += 0.05) expect(voiceGain(a, t, D) ** 2 + voiceGain(b, t, D) ** 2).toBeCloseTo(1, 5);
    expect(voiceGain(b, 9.39, D)).toBe(0);
    expect(voiceGain(a, 10.61, D)).toBe(0);
  });
  it('fades in over 0.6 s and out over the last 2 s', () => {
    expect(voiceGain(a, 1.99, D)).toBe(0);
    expect(voiceGain(a, 2.3, D)).toBeCloseTo(Math.SQRT1_2, 5);
    expect(voiceGain(a, 2.6, D)).toBeCloseTo(1, 5);
    expect(voiceGain(c, 28, D)).toBeCloseTo(1, 5);
    expect(voiceGain(c, 29, D)).toBeCloseTo(Math.SQRT1_2, 5);
    expect(endFade(D, D)).toBe(0);
  });
  it('has line segments that follow the curve, also from the middle of a fade', () => {
    for (const from of [0, 9.77, 10.2, 29.1]) for (const v of [a, b, c]) {
      const p = gainPoints(v, D, from);
      for (let i = 1; i < p.length; i++) {
        const [t0, g0] = p[i - 1]!, [t1, g1] = p[i]!;
        expect(t1).toBeGreaterThan(t0);
        expect(voiceGain(v, (t0 + t1) / 2, D)).toBeCloseTo((g0 + g1) / 2, 2);
      }
    }
  });
  it('joins repeated tracks, clamps, and survives very short cues', () => {
    expect(buildVoices([{ id: 'a', start: 0, end: 5 }, { id: 'a', start: 5, end: 9 }], 8)).toMatchObject([{ id: 'a', start: 0, end: 8 }]);
    expect(buildVoices([{ id: 'a', start: 4, end: 4 }, { id: 'b', start: 9, end: 12 }], 8)).toEqual([]);
    const v = buildVoices([{ id: 'a', start: 0, end: 5 }, { id: 'b', start: 5, end: 5.4 }, { id: 'c', start: 5.4, end: 9 }], 9);
    for (const x of v) expect(x.a0 <= x.a1 && x.a1 <= x.r0 + 1e-9 && x.r0 <= x.r1).toBe(true);
    for (let t = 1; t < 7; t += 0.01) expect(v.reduce((s, x) => s + voiceGain(x, t, 9) ** 2, 0)).toBeCloseTo(1, 5);
  });
});

describe('track position', () => {
  const lib = { start: 0.15, length: 40, builtin: true }, up = { start: 0, length: 100, builtin: false };
  it('puts the downbeat of a loop on the arrival and wraps', () => {
    expect(bufferOffset(b, 10, lib)).toBeCloseTo(0.15);
    expect(bufferOffset(b, 9.4, lib)).toBeCloseTo(39.55);
    expect(bufferOffset(b, 53, lib)).toBeCloseTo(3.15);
  });
  it('starts an uploaded song with its fade', () => {
    expect(bufferOffset(b, 9.4, up)).toBeCloseTo(0);
    expect(bufferOffset(b, 12, up)).toBeCloseTo(2.6);
  });
});

describe('library', () => {
  it('lists eight tracks whose files exist', () => {
    const files = Object.keys(import.meta.glob('../public/music/*.mp3', { query: '?url' }));
    expect(TRACKS).toHaveLength(8);
    for (const t of TRACKS) {
      expect(files).toContain(`../public/music/${t.id.slice(4)}.mp3`);
      expect(t.duration).toBeGreaterThanOrEqual(32);
      expect(t.duration).toBeLessThanOrEqual(48);
    }
  });
  it('suggests by place and varies by index', () => {
    const s = (name: string, country: string, lat = 20, i = 0) => suggestTrack({ name, country, lat, lng: 100 }, i);
    expect(s('Ulaanbaatar', 'MN', 47)).toBe('lib:thao-nguyen');
    expect(s('Kyoto', 'JP', 35)).toBe('lib:a-dong');
    expect(s('Đà Nẵng', 'VN', 16)).toBe('lib:bien-xanh');
    expect(s('Sa Pa', 'VN', 22)).toBe('lib:nui-cao');
    expect(s('Hà Nội', 'VN', 21)).toBe('lib:thanh-pho');
    expect(s('Mainz', 'DE', 50)).toBe('lib:hoai-niem');
    expect(s('Kyoto', 'JP', 35, 1)).not.toBe(s('Kyoto', 'JP', 35, 0));
    const ids = new Set<string>(TRACKS.map((t) => t.id));
    for (let i = 0; i < 9; i++) expect(ids.has(s('', '', 0, i))).toBe(true);
  });
});

describe('uploads', () => {
  it('checks type and size, and names from the file', () => {
    expect(checkTrackFile({ name: 'a.mp3', type: 'audio/mpeg', size: 9 })).toBeNull();
    expect(checkTrackFile({ name: 'a.M4A', type: '', size: 9 })).toBeNull();
    expect(checkTrackFile({ name: 'a.png', type: 'image/png', size: 9 })).toMatch(/không phải nhạc/);
    expect(checkTrackFile({ name: 'a.mp3', type: 'audio/mpeg', size: 31 * 1024 * 1024 })).toMatch(/30 MB/);
    expect(trackNameFromFile('Bai_hat.cua.toi.mp3')).toBe('Bai hat.cua.toi');
  });
});
