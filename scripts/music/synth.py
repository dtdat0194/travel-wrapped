"""Small offline synth used by songs.py. Everything wraps around the loop length, so a finished
buffer is periodic: playing it end to end again has no seam."""
import numpy as np
from scipy.signal import lfilter, butter, sosfilt
from scipy.ndimage import minimum_filter1d, uniform_filter1d

SR = 48000
_N = {'C': 0, 'D': 2, 'E': 4, 'F': 5, 'G': 7, 'A': 9, 'B': 11}


def midi(n):
    if not isinstance(n, str):
        return n
    acc = n[1:-1]
    return _N[n[0]] + acc.count('#') - acc.count('b') + 12 * (int(n[-1]) + 1)


def hz(n):
    return 440.0 * 2 ** ((midi(n) - 69) / 12)


def chord(s):
    return [midi(x) for x in s.split()]


def melody(s, beats=4):
    """'0 C5 1; 1.5 D5 .5 | 0 E5 2' -> [(beat, midi, duration)], bars separated by |"""
    out = []
    for b, bar in enumerate(s.split('|')):
        for ev in bar.split(';'):
            if ev.strip():
                t, n, d = ev.split()
                out.append((b * beats + float(t), midi(n), float(d)))
    return out


def tt(dur):
    return np.arange(int(dur * SR)) / SR


def gate(t, dur, attack=.004, release=.08):
    a = np.clip(t / attack, 0, 1)
    return (.5 - .5 * np.cos(np.pi * a)) * np.where(t < dur, 1, np.exp(-(t - dur) / release))


def band(x, lo=None, hi=None, order=2):
    if lo:
        x = sosfilt(butter(order, lo, 'high', fs=SR, output='sos'), x)
    if hi:
        x = sosfilt(butter(order, hi, 'low', fs=SR, output='sos'), x)
    return x


_tables = {}


def wave(amps, phase):
    """Band-limited wavetable oscillator; phase in cycles."""
    key = tuple(np.round(amps, 5))
    if key not in _tables:
        spec = np.zeros(4097, complex)
        ph = np.random.default_rng(3).uniform(0, 2 * np.pi, len(amps)) * .35
        spec[1:len(amps) + 1] = np.asarray(amps) * np.exp(1j * ph) * -1j
        w = np.fft.irfft(spec, 8192) * 4096
        _tables[key] = np.append(w, w[0])
    w = _tables[key]
    p = (phase % 1) * 8192
    i = p.astype(int)
    fr = p - i
    return w[i] * (1 - fr) + w[i + 1] * fr


def harm(f, cutoff, slope=1.0, formants=(), top=15000):
    n = np.arange(1, max(2, min(400, int(top / f))) + 1)
    a = n ** -slope / np.sqrt(1 + (n * f / cutoff) ** 4)
    for c, w, g in formants:
        a = a * (1 + g * np.exp(-((n * f - c) / w) ** 2))
    return a


# ---------- instruments (return mono or [2,n]) ----------
def rhodes(n, dur, v, rng):
    f = hz(n); t = tt(dur + .7)
    ks = np.clip((261 / f) ** .4, .5, 1.5)
    idx = (.35 + 1.5 * v) * ks * np.exp(-t / .55) + .12
    w = 2 * np.pi * f * t
    body = np.sin(w + idx * np.sin(w * 1.0007)) * np.exp(-t / (1.9 * ks))
    tine = np.sin(w * 2.001 + .9 * v * np.exp(-t / .05) * np.sin(w * 13.98)) * np.exp(-t / .28)
    x = (body + (.08 + .2 * v) * tine) * v * gate(t, dur, .003, .13)
    trem = .17 * np.sin(2 * np.pi * 4.3 * t + rng.uniform(0, 6))
    return np.stack([x * (1 + trem), x * (1 - trem)])


def vibes(n, dur, v, rng):
    f = hz(n); t = tt(max(dur, .5) + 1.0)
    w = 2 * np.pi * f * t
    x = np.sin(w) * np.exp(-t / 1.5) + .22 * v * np.sin(w * 3.99) * np.exp(-t / .35) + .09 * v * np.sin(w * 9.6) * np.exp(-t / .05)
    return x * v * gate(t, max(dur, .5), .003, .3) * (1 + .16 * np.sin(2 * np.pi * 5.1 * t))


def piano(n, dur, v, rng, felt=1.0):
    f = hz(n); t = tt(dur + 1.1)
    B = 2.2e-4 * (f / 220) ** .8 + 1e-4
    T = 5.5 * (220 / f) ** .55
    out = np.zeros((2, len(t)))
    cut = (700 + 2600 * v) * (1.0 if felt else 2)
    for k in range(1, 26):
        fk = k * f * np.sqrt(1 + B * k * k)
        if fk > 9000:
            break
        a = k ** -.75 * np.exp(-(fk - f) / cut) * (abs(np.sin(np.pi * k * .121)) + .05)
        tau = T / (1 + fk / 1300)
        e = .7 * np.exp(-t / (.3 * tau)) + .3 * np.exp(-t / (1.5 * tau))
        for s, det in ((0, .00018), (1, -.00022)):
            x = a * e * np.sin(2 * np.pi * fk * (1 + det * (1 + .3 * rng.normal())) * t + .3 * k)
            out[s] += .8 * x; out[1 - s] += .45 * x
    out *= 1.0 / (.38 + .2)
    th = band(rng.normal(size=len(t)) * np.exp(-t / .018), 90, 750) * .10 * felt
    return (out + th) * v * gate(t, dur, .005, .16)


def string(n, dur, v, rng, pick=.18, bright=2600, decay=2.2, bend=None, body=True, noise=.05):
    """Additive plucked string (guitar, zither); bend = cents curve(t)."""
    f = hz(n); t = tt(dur + .5)
    c = np.zeros_like(t) if bend is None else bend(t)
    ph = np.cumsum(2 ** (c / 1200)) / SR * f
    x = np.zeros_like(t)
    p = pick * rng.uniform(.9, 1.1)
    T = decay * (220 / f) ** .5
    for k in range(1, 40):
        fk = f * k
        if fk > 11000:
            break
        a = np.sin(np.pi * k * p) / k ** .9 * np.exp(-fk / (bright * (.5 + v)))
        if body:
            a *= 1 + .7 * np.exp(-((fk - 210) / 90) ** 2) + .4 * np.exp(-((fk - 430) / 160) ** 2)
        x += a * np.exp(-t * (1 + (fk / 1500) ** 1.1) / T) * np.sin(2 * np.pi * ph * k * (1 + 4e-5 * k * k))
    x += band(rng.normal(size=len(t)) * np.exp(-t / .006), 1200, 6000) * noise * v
    return x * v * gate(t, dur, .0015, .09)


def karplus(n, dur, v, rng, damp=.5, decay=1.2, bright=5000, pick=.22):
    """Karplus-Strong lute, tuned with a fractional loop delay."""
    f = hz(n); t = tt(dur + .3)
    period = SR / f
    N = int(period - damp - .02); fr = period - damp - N
    g = 10 ** (-3 / (f * decay * 2.2))
    loop = np.convolve([1 - damp, damp], [1 - fr, fr] if fr <= 1 else [0, 2 - fr, fr - 1]) * g
    ex = np.zeros(len(t)); m = int(period)
    b = band(rng.uniform(-1, 1, m * 3), None, bright * (.4 + .8 * v))[m:2 * m]
    b = b - b.mean(); b -= np.roll(b, max(1, int(pick * m))) * .7
    ex[:m] = b / (np.abs(b).max() + 1e-9)
    a = np.zeros(N + len(loop)); a[0] = 1; a[N:] -= loop
    return lfilter([1], a, ex) * v * gate(t, dur, .001, .06)


def marimba(n, dur, v, rng):
    f = hz(n); t = tt(.9)
    w = 2 * np.pi * f * t; s = (330 / f) ** .5
    x = np.sin(w) * np.exp(-t / (.30 * s)) + .32 * v * np.sin(w * 3.93) * np.exp(-t / (.07 * s)) + .12 * v * np.sin(w * 9.3) * np.exp(-t / .022)
    return (x + band(rng.normal(size=len(t)) * np.exp(-t / .004), 400, 3500) * .12) * v * gate(t, .8, .0015, .05)


def steel(n, dur, v, rng):
    """Steel-pan / kalimba hybrid lead."""
    f = hz(n); t = tt(dur + .6)
    w = 2 * np.pi * f * t
    x = np.sin(w + .5 * v * np.exp(-t / .12) * np.sin(2 * w)) * np.exp(-t / .55) + .42 * np.sin(w * 2.003 + .5) * np.exp(-t / .38) * np.clip(t / .012, 0, 1) + .16 * np.sin(w * 3.01) * np.exp(-t / .16)
    return x * v * gate(t, dur, .002, .18)


def bell(n, dur, v, rng):
    f = hz(n); t = tt(1.8)
    w = 2 * np.pi * f * t
    return (np.sin(w) * np.exp(-t / .5) + .35 * np.sin(w * 2.76) * np.exp(-t / .18) + .12 * np.sin(w * 5.4) * np.exp(-t / .06)) * v * gate(t, 1.6, .002, .1)


def pad(n, dur, v, rng, cutoff=900, attack=.8, release=1.2, slope=1.0, spread=7, sweep=.5):
    f = hz(n); t = tt(dur + release * 4)
    lo, hi = harm(f, cutoff * .55, slope), harm(f, cutoff * 1.6, slope)
    m = np.clip(.5 + sweep * np.sin(2 * np.pi * t / (dur * 1.1) - .8), 0, 1)
    out = np.zeros((2, len(t)))
    for ch in (0, 1):
        for d in (-1, .1, 1.1):
            ph = f * 2 ** (spread * (d + rng.uniform(-.25, .25)) / 1200) * t + rng.uniform()
            out[ch] += wave(lo, ph) * (1 - m) + wave(hi, ph) * m
    return out / 3 * v * gate(t, dur, attack, release)


def strings(n, dur, v, rng, attack=.35, release=.35, cutoff=1900):
    f = hz(n); t = tt(dur + release * 4)
    a = harm(f, cutoff, 1.05, ((450, 150, .5), (1000, 260, .4), (2600, 500, .6)))
    out = np.zeros((2, len(t)))
    for i in range(6):
        vib = 5.5 * np.clip(t / .8, 0, 1) * np.sin(2 * np.pi * rng.uniform(4.7, 5.8) * t + rng.uniform(0, 6))
        ph = np.cumsum(f * 2 ** ((rng.normal() * 4.5 + vib) / 1200)) / SR + rng.uniform()
        p = .12 + .76 * i / 5
        x = wave(a, ph)
        out[0] += x * np.cos(p * np.pi / 2); out[1] += x * np.sin(p * np.pi / 2)
    return out / 4 * v * gate(t, dur, attack, release)


def bass(n, dur, v, rng, drive=1.2, bright=.3, attack=.006):
    f = hz(n); t = tt(dur + .2); w = 2 * np.pi * f * t
    x = np.sin(w) + bright * np.exp(-t / .25) * np.sin(2 * w) + bright * .5 * np.exp(-t / .12) * np.sin(3 * w) + bright * .2 * np.exp(-t / .05) * np.sin(5 * w)
    return np.tanh(x * drive) * np.exp(-t / 1.6) * v * gate(t, dur, attack, .05)


def line(notes, bps, kind, rng):
    """Monophonic legato line with glide, vibrato and breath/bow noise. Starts at beat 0."""
    end = max(b + d for b, _, d in notes) / bps + .6
    t = tt(end)
    pitch = np.full(len(t), float(notes[0][1])); amp = np.zeros(len(t)); vib = np.zeros(len(t))
    for i, (b, n, d) in enumerate(notes):
        s = int(b / bps * SR); e = int((b + d) / bps * SR)
        pitch[s:] = n
        m = min(e, len(t)) - s; u = np.arange(m) / SR; L = d / bps
        lv = .74 + .2 * min(1, L / 1.2) + rng.normal() * .03
        swell = 1 + (.16 * np.sin(np.pi * np.clip(u / L, 0, 1)) if L > .5 else 0)
        amp[s:s + m] = lv * swell
        nxt = notes[i + 1][0] if i + 1 < len(notes) else 1e9
        if nxt - (b + d) < .05:  # tiny articulation dip between slurred notes
            amp[max(s, e - int(.025 * SR)):e] *= .55
        vib[s:s + m] = np.clip((u - .22) / .5, 0, 1)
    g = .045 if kind == 'bow' else .028
    al = np.exp(-1 / (g / 2.2 * SR))
    pitch = lfilter([1 - al], [1, -al], pitch - pitch[0]) + pitch[0]
    at = .05 if kind == 'bow' else .035
    al = np.exp(-1 / (at / 2 * SR))
    for _ in range(2):
        amp = lfilter([1 - al], [1, -al], amp)
    wob = uniform_filter1d(rng.normal(size=len(t)), 9000); wob /= wob.std()
    cents = vib * (16 if kind == 'bow' else 20) * np.sin(2 * np.pi * np.cumsum(5.1 + .25 * wob) / SR) + 2.5 * wob
    f = 440 * 2 ** ((pitch - 69 + cents / 100) / 12)
    ph = np.cumsum(f) / SR
    noise = rng.normal(size=len(t))
    if kind == 'bow':
        fm = float(np.median(f))
        a = harm(fm, 1900, .95, ((320, 110, .8), (700, 180, .9), (1500, 300, .7)), 11000)
        x = wave(a, ph) + .35 * wave(a, ph * 1.0012 + .3) + band(noise, 900, 4200) * .05 * (1 + .6 * wave([1], ph))
    elif kind == 'flute':
        bright = np.clip(amp, 0, 1.2)
        x = wave([1, .05, .10, .015, .02], ph) + .34 * bright * wave([0, 1, .32, .15, .07, .03], ph)
        br = band(noise, 1100, 7000) * .045 + band(noise, 500, 1600) * .035
        x = x * (1 + .07 * vib * np.sin(2 * np.pi * 5.1 * t)) + br
    else:  # soft whistle-like synth lead
        x = wave([1, .22, .16, .05, .05, .02], ph) + .5 * wave([1, .25, .12, .05], ph * 1.0035 + .2)
    return x * amp


# ---------- drums ----------
def kick(v, rng, f0=48, punch=110, decay=.22, click=.15):
    t = tt(decay * 3.2)
    ph = np.cumsum(f0 + punch * np.exp(-t / .022)) / SR
    return (np.sin(2 * np.pi * ph) * np.exp(-t / decay) + band(rng.normal(size=len(t)) * np.exp(-t / .003), 800, 5000) * click) * v * gate(t, decay * 2.6, .0015, .03)


def snare(v, rng, tone=185, decay=.11, hi=7000, body=.55):
    t = tt(.45)
    nz = band(rng.normal(size=len(t)), 900, hi) * np.exp(-t / decay)
    return (nz * .7 + body * np.sin(2 * np.pi * (tone * t + 1.1 * (1 - np.exp(-t / .012)))) * np.exp(-t / .07)) * v * gate(t, .4, .001, .02)


def rim(v, rng):
    t = tt(.12)
    return (np.sin(2 * np.pi * 1650 * t) * np.exp(-t / .012) + .6 * np.sin(2 * np.pi * 820 * t) * np.exp(-t / .02)) * v * gate(t, .1, .0007, .01)


def hat(v, rng, decay=.035, lo=7000, hi=14000):
    t = tt(decay * 6 + .01)
    return band(rng.normal(size=len(t)), lo, hi) * np.exp(-t / decay) * v * gate(t, decay * 5, .001, .01)


def shaker(v, rng, L=.07):
    t = tt(L * 2)
    return band(rng.normal(size=len(t)), 4500, 11000) * np.sin(np.pi * np.clip(t / (L * 2), 0, 1) ** .6) ** 2 * v


def clap(v, rng):
    t = tt(.4); e = np.zeros_like(t)
    for d, g in ((0, .7), (.011, .8), (.023, 1)):
        e += g * np.where(t >= d, np.exp(-(t - d) / (.006 if d < .02 else .075)), 0)
    return np.stack([band(rng.normal(size=len(t)), 850, 6500) * e for _ in (0, 1)]) * v * gate(t, .36, .001, .02)


def drum(v, rng, f=95, decay=.2, slap=.25, bend=.5):
    """Frame drum / hand drum / taiko."""
    t = tt(decay * 4)
    ph = np.cumsum(f * (1 + bend * np.exp(-t / .03))) / SR
    x = np.sin(2 * np.pi * ph) * np.exp(-t / decay) + .4 * np.sin(2 * np.pi * ph * 1.59) * np.exp(-t / (decay * .45)) + .2 * np.sin(2 * np.pi * ph * 2.3) * np.exp(-t / (decay * .25))
    return (x + slap * band(rng.normal(size=len(t)) * np.exp(-t / .012), 500, 4000)) * v * gate(t, decay * 3.5, .0015, .03)


# ---------- loop buffer and mix ----------
def fft_eq(x, fn):
    X = np.fft.rfft(x, axis=-1); f = np.fft.rfftfreq(x.shape[-1], 1 / SR)
    return np.fft.irfft(X * fn(np.maximum(f, 1e-3)), x.shape[-1], axis=-1)


def hp(fc, o=2): return lambda f: 1 / np.sqrt(1 + (fc / f) ** (2 * o))
def lp(fc, o=2): return lambda f: 1 / np.sqrt(1 + (f / fc) ** (2 * o))
def bell_eq(fc, db, q=1.0): return lambda f: 10 ** (db / 20 * np.exp(-(np.log2(f / fc) * q * 1.4) ** 2))
def shelf(fc, db): return lambda f: 10 ** (db / 20 / (1 + (fc / f) ** 2))


def impulse(seconds, rng, damp=3500, pre=.018, size=1.0):
    n = int((seconds * 1.3 + pre) * SR); t = np.arange(n) / SR
    out = np.zeros((2, n))
    edges = [(120, 400, 1.0), (400, 1200, 1.0), (1200, 3500, .8), (3500, 9000, .5)]
    for ch in (0, 1):
        for lo, hi, g in edges:
            rt = seconds * g * (1 if lo < damp else .6)
            out[ch] += band(rng.normal(size=n), lo, hi) * np.exp(-6.9 * t / rt) * (.6 if lo > 1000 else 1)
        out[ch] *= np.clip(t / (.03 * size), 0, 1) ** .7
        for _ in range(9):
            i = int(rng.uniform(.004, .06) * size * SR); out[ch][i] += rng.choice([-1, 1]) * rng.uniform(2, 5) * np.exp(-i / SR / .04)
        out[ch] = np.roll(out[ch], int(pre * SR)); out[ch][:int(pre * SR)] = 0
    return out / np.sqrt((out ** 2).sum(axis=1, keepdims=True))


def circ_conv(x, ir):
    L = x.shape[-1]; h = np.zeros((2, L))
    for i in range(0, ir.shape[-1], L):
        s = ir[:, i:i + L]; h[:, :s.shape[1]] += s
    return np.fft.irfft(np.fft.rfft(x, axis=-1) * np.fft.rfft(h, axis=-1), L, axis=-1)


_KW = (([1.53512485958697, -2.69169618940638, 1.19839281085285], [1, -1.69065929318241, .73248077421585]),
       ([1, -2, 1], [1, -1.99004745483398, .99007225036621]))


def lufs(x):
    y = np.concatenate([x[:, -SR:], x], axis=1)
    for b, a in _KW:
        y = lfilter(b, a, y, axis=-1)
    p = (y[:, SR:] ** 2).sum(axis=0)
    c = np.cumsum(np.append(0, p)); w = int(.4 * SR)
    st = np.arange(0, len(p) - w, w // 4); z = (c[st + w] - c[st]) / w
    z = z[z > 10 ** -7]
    if not len(z):
        return -99
    z = z[z > z.mean() * .1]
    return -.691 + 10 * np.log10(z.mean())


class Song:
    def __init__(self, bpm, bars, beats=4, seed=1, swing=0.0, human=.006):
        self.bps = bpm / 60; self.beats = beats; self.bars = bars
        self.L = int(round(bars * beats / self.bps * SR))
        self.rng = np.random.default_rng(seed); self.swing = swing; self.human = human
        self.bus = {}; self.fx = {}

    def add(self, bus, x, beat, gain=1.0, pan=0.0, human=None):
        h = self.human if human is None else human
        fr = beat % 1
        if self.swing and abs(fr - .5) < .01:
            beat += self.swing
        elif self.swing and (abs(fr - .25) < .01 or abs(fr - .75) < .01):
            beat += self.swing * .5
        s = int((beat / self.bps + np.clip(self.rng.normal() * h, -2 * h, 2 * h)) * SR)
        if x.ndim == 1:
            a = (pan + 1) * np.pi / 4
            x = np.stack([x * np.cos(a), x * np.sin(a)]) * 1.414
        b = self.bus.setdefault(bus, np.zeros((2, self.L)))
        x = x * gain; i = 0; s %= self.L
        while i < x.shape[1]:
            m = min(x.shape[1] - i, self.L - s)
            b[:, s:s + m] += x[:, i:i + m]; i += m; s = 0

    def vel(self, v, amt=.07):
        return float(np.clip(v * (1 + self.rng.normal() * amt), .03, 1))

    def play(self, bus, inst, notes, v=.7, pan=0.0, accents=None, **kw):
        for b, n, d in notes:
            a = (1.0 if b % self.beats < .01 else .92 if b % 1 < .01 else .82)
            self.add(bus, inst(n, d / self.bps, self.vel(v * a), self.rng, **kw), b, 1, pan)

    def mix(self, levels, eq={}, sends={}, rt=1.6, duck=None, delay={}, tone=(), glue=2.0, target=-15.6, crush=None):
        """levels = loudness of each bus relative to the master (LU); sends = reverb dB below dry."""
        rng = np.random.default_rng(99)
        dry = np.zeros((2, self.L)); wet = np.zeros((2, self.L))
        for k, x in self.bus.items():
            for fn in eq.get(k, ()):
                x = fft_eq(x, fn)
            x = x * 10 ** ((levels[k] - 20 - lufs(x)) / 20)
            if k in delay:  # ping-pong echo, tempo synced, wraps with the loop
                beats, fb, mixg = delay[k]; e = fft_eq(x.mean(axis=0, keepdims=True).repeat(2, 0), lambda f: hp(300)(f) * lp(3500)(f))
                for i in range(1, 6):
                    d = np.roll(e, int(i * beats / self.bps * SR), axis=1) * mixg * fb ** (i - 1)
                    d[i % 2] *= .35; x = x + d
            if duck is not None and k in duck[1]:
                x = x * duck[0]
            dry += x
            if k in sends:
                wet += x * 10 ** (sends[k] / 20)
        out = dry + fft_eq(circ_conv(wet, impulse(rt, rng)), lambda f: hp(180)(f) * lp(7500)(f))
        for fn in (hp(28, 3),) + tuple(tone):
            out = fft_eq(out, fn)
        # mono bass below 120 Hz, glue compression with a wrapped detector, then loudness and limiter
        low = fft_eq(out, lp(120)); out = out - low + low.mean(axis=0, keepdims=True)
        p = (fft_eq(out, hp(90)) ** 2).mean(axis=0)
        env = np.sqrt(uniform_filter1d(uniform_filter1d(p, int(.06 * SR), mode='wrap'), int(.09 * SR), mode='wrap') + 1e-12)
        db = 20 * np.log10(env); over = db - np.percentile(db, 55)
        g = -np.maximum(0, over) * (1 - 1 / glue)
        out = out * 10 ** (g / 20)
        for _ in range(4):
            out *= 10 ** ((target - lufs(out)) / 20)
            out = limit(out, 10 ** (-1.8 / 20))
        return out


def limit(x, thr):
    w = int(.004 * SR) | 1
    pk = np.abs(x).max(axis=0)
    up = np.maximum(pk, np.abs((x + np.roll(x, -1, 1)) * .5 + (x + np.roll(x, -1, 1) - np.roll(x, 1, 1) - np.roll(x, -2, 1)) * .0735).max(axis=0))  # inter-sample estimate
    g = np.minimum(1, thr / np.maximum(up, 1e-9))
    g = minimum_filter1d(g, 2 * w + 1, mode='wrap')
    rel = minimum_filter1d(g, int(.03 * SR), mode='wrap')
    g = np.minimum(g, uniform_filter1d(rel, int(.05 * SR), mode='wrap') * .5 + g * .5)
    return x * uniform_filter1d(g, w, mode='wrap')
