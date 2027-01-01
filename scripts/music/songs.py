"""Eight original loops for Tripwrap. Each function returns a periodic [2, n] buffer."""
import numpy as np
from synth import *


def spread(song, bus, inst, notes, beat, dur, v, strum=.012, **kw):
    """Chord with a slight roll and a gentle stereo spread."""
    for i, n in enumerate(notes):
        song.add(bus, inst(n, dur / song.bps, song.vel(v), song.rng, **kw), beat + i * strum * song.bps, 1, (i / max(1, len(notes) - 1) - .5) * .5, .003)


def pho_dem():
    s = Song(84, 16, seed=11, swing=.13, human=.008); r = s.rng
    F, B, E, C = 'Ab3 C4 Eb4 G4', 'Ab3 C4 D4 G4', 'G3 Bb3 D4 F4', 'G3 Bb3 D4 Eb4'
    G, C7, A = 'F3 Bb3 D4 F4', 'E3 Bb3 Db4 G4', 'G3 Bb3 C4 Eb4'
    prog = [('F2', F), ('Bb1', B), ('Eb2', E), ('C2', C), ('F2', F), ('Bb1', B), ('G1', G), ('C2', C7),
            ('Ab1', A), ('G1', G), ('C2', C), ('Bb1', E), ('F2', F), ('Db2', 'F3 B3 Eb4 Ab4'), ('Eb2', E), ('Bb1', 'Ab3 C4 Eb4 G4')]
    for b, (root, ch) in enumerate(prog):
        t = b * 4; c = chord(ch); rt = midi(root); nx = midi(prog[(b + 1) % 16][0])
        spread(s, 'keys', rhodes, c, t, 2.2 if b % 2 else 1.6, .5)
        if b == 15:
            c = chord('Ab3 C4 D4 G4')
        spread(s, 'keys', rhodes, c[1:] if b % 2 else c, t + 2.5, 1.3, .36)
        if b % 4 == 3:
            s.add('keys', rhodes(c[-1] + 12, .5, .25, r), t + 3.5, 1, .3)
        ap = nx + (1 if nx < rt else -1)
        for bt, n, d, v in ((0, rt, 1.4, .8), (1.5, rt + 7 if rt < 36 else rt - 5, .4, .45), (2.5, rt, .9, .68), (3.5, ap, .45, .5)):
            s.add('bass', bass(n, d / s.bps, s.vel(v), r, 1.3, .22, .012), t + bt)
        # drums: brushed, laid back
        for bt, v in ((0, .9), (2.5, .7)) + (((1.75, .35),) if b % 2 else ()):
            s.add('kick', kick(s.vel(v), r, 50, 70, .17, .06), t + bt)
        for bt in (1, 3):
            s.add('snare', snare(s.vel(.7), r, 190, .09, 5200), t + bt + .03, 1, .05)
        if b % 4 == 3:
            s.add('snare', snare(.22, r, 190, .05, 5000), t + 3.75)
        for i in range(8):
            s.add('hat', hat(s.vel(.55 if i % 2 == 0 else .36, .16), r, .03 if i != 7 else .07, 6500, 11000), t + i * .5, 1, .22)
    lead = melody("""1 C5 .5; 1.5 Eb5 .5; 2 G5 1.5 | .5 F5 .5; 1 D5 1; 2.5 C5 .5; 3 Bb4 1 | .5 Bb4 .5; 1 D5 2 | 2 Eb5 .5; 2.5 D5 .5; 3 C5 .5; 3.5 Bb4 .5 |
      0 C5 1; 1.5 Eb5 .5; 2 G5 1; 3 Ab5 .5; 3.5 G5 .5 | 0 F5 1.5; 2 D5 1; 3.5 C5 .5 | 0 D5 2; 2.5 Bb4 .5; 3 F5 1 | 0 E5 1; 1.5 Db5 .5; 2 Bb4 1.5 |
      .5 Eb5 .5; 1 G5 .5; 1.5 Bb5 1.5; 3.5 Ab5 .5 | 0 G5 1; 1.5 F5 .5; 2 D5 1.5 | .5 Eb5 .5; 1 D5 .5; 1.5 Eb5 .5; 2 G5 1.5 | 0 F5 1; 1.5 D5 .5; 2 Bb4 2 |
      1 C5 .5; 1.5 Eb5 .5; 2 G5 1.5 | 0 Ab5 1; 1.5 F5 .5; 2 Eb5 1.5 | .5 F5 .5; 1 D5 .5; 1.5 Bb4 2 | 2.5 Eb5 .5; 3 D5 1""")
    s.play('lead', vibes, lead, .55, -.15)
    # faint vinyl texture
    cr = np.zeros(s.L); idx = r.integers(0, s.L, 260); cr[idx] = r.exponential(1, 260) * r.choice([-1, 1], 260)
    cr = fft_eq(cr, lambda f: hp(900)(f) * lp(5200)(f)); nz = fft_eq(r.normal(size=(2, s.L)), lambda f: hp(400)(f) * lp(3500)(f))
    s.bus['vinyl'] = np.stack([cr, np.roll(cr, 90)]) + nz * .0025
    return s.mix(dict(keys=-3, bass=-7.5, kick=-9, snare=-10.5, hat=-20, lead=-7.5, vinyl=-30),
                 eq=dict(keys=[hp(130), lp(7500), bell_eq(350, -2), bell_eq(2400, 6, .6)], lead=[hp(250), bell_eq(3200, 5, .7)], hat=[lp(9500)], bass=[lp(1400), hp(52, 1), bell_eq(200, 3)], kick=[hp(50, 1)]),
                 sends=dict(keys=-15, lead=-9, snare=-14), rt=1.5, delay=dict(lead=(.75, .4, .22)), tone=[bell_eq(2200, 3.5, .5)])


def bien_xanh():
    s = Song(104, 16, seed=22, human=.005); r = s.rng
    prog = [('F2', 'A3 C4 F4 G4'), ('E2', 'G3 C4 E4 G4'), ('D2', 'A3 C4 D4 F4'), ('Bb1', 'A3 Bb3 D4 F4'), ('A1', 'A3 C4 F4 G4'), ('Bb1', 'Bb3 D4 F4 A4'), ('G1', 'Bb3 D4 F4 G4'), ('C2', 'G3 C4 E4 G4'),
            ('Bb1', 'A3 D4 F4 A4'), ('C2', 'G3 C4 E4 G4'), ('A1', 'G3 C4 E4 A4'), ('D2', 'A3 C4 F4 A4'), ('G1', 'Bb3 D4 F4 G4'), ('C2', 'Bb3 D4 F4 A4'), ('F2', 'A3 C4 F4 G4'), ('C2', 'G3 Bb3 C4 E4')]
    for b, (root, ch) in enumerate(prog):
        t = b * 4; c = chord(ch); rt = midi(root); full = b >= 8
        up = [n + 12 for n in c]
        pat = (0, .75, 1.5, 2, 2.75, 3.5)
        for i, p in enumerate(pat):  # two-mallet marimba
            lo, hi = c[(i * 2) % 4], up[(i + b) % 3] if i % 2 else c[(i * 2 + 2) % 4]
            s.add('mar', marimba(lo, .5, s.vel(.72 if i in (0, 3) else .55), r), t + p, 1, -.35)
            s.add('mar', marimba(hi, .5, s.vel(.6), r), t + p, 1, .1)
            if full:
                s.add('mar', marimba(up[(i * 3 + 1) % 4], .5, s.vel(.35), r), t + p + .25, 1, .45)
        for p in (.5, 1.5, 2.5, 3.5):  # nylon off-beats
            for i, n in enumerate(c):
                s.add('gtr', string(n, .22, s.vel(.5), r, .25, 1900, 1.0), t + p + i * .012, 1, .4)
        for p, d, v in ((0, .7, .9), (.75, .6, .6), (1.5, 1.0, .75), (3, .45, .65), (3.5, .4, .55)):
            s.add('bass', bass(rt + (12 if p == 3.5 and rt < 36 else 7 if p == 3 and rt < 36 else 0), d / s.bps, s.vel(v), r, 1.2, .3), t + p)
        for p in range(4):
            s.add('kick', kick(s.vel(.85 if p % 2 == 0 else .7), r, 50, 90, .16, .1), t + p, human=.002)
        for p in (.75, 1.5, 2.75, 3.5):
            s.add('perc', drum(s.vel(.5 if p != 1.5 else .7), r, 235 if p in (.75, 2.75) else 180, .1, .3, .2), t + p, 1, -.4)
        for p in (1, 3):
            s.add('rim', rim(s.vel(.7), r), t + p, 1, .25)
            if full:
                s.add('rim', clap(s.vel(.25), r), t + p)
        for i in range(16):
            s.add('shk', shaker(s.vel((.8, .35, .55, .4)[i % 4], .12), r, .05), t + i * .25, 1, .5)
        spread(s, 'pad', pad, c, t, 3.9, .5, 0, cutoff=800, attack=.25, release=.35)
    lead = melody("""0 C5 .75; .75 D5 .75; 1.5 F5 1; 3 A5 .5; 3.5 G5 .5 | 0 G5 1.5; 2 E5 .5; 2.5 F5 .5; 3 G5 1 | 0 F5 .75; .75 D5 .75; 1.5 A4 1; 3 C5 .5; 3.5 D5 .5 | 0 D5 1.5; 2 F5 .5; 2.5 D5 .5; 3 C5 1 |
      0 C5 .75; .75 D5 .75; 1.5 F5 1; 3 A5 .5; 3.5 C6 .5 | 0 Bb5 1; 1 A5 .5; 1.5 F5 1; 3 D5 1 | 0 D5 .75; .75 F5 .75; 1.5 G5 1; 3 A5 .5; 3.5 Bb5 .5 | 0 G5 2.5; 3 E5 .5; 3.5 C5 .5 |
      0 D5 .5; .5 F5 .5; 1 A5 1; 2.5 G5 .5; 3 F5 1 | 0 E5 .5; .5 G5 .5; 1 C6 1; 2.5 G5 .5; 3 E5 1 | 0 E5 .75; .75 G5 .75; 1.5 A5 1.5; 3.5 G5 .5 | 0 F5 1.5; 2 D5 .5; 2.5 F5 .5; 3 A5 1 |
      0 Bb5 .75; .75 A5 .75; 1.5 G5 1; 3 F5 .5; 3.5 G5 .5 | 0 A5 .75; .75 G5 .75; 1.5 F5 1; 3 D5 1 | 0 F5 .75; .75 C5 .75; 1.5 A4 1; 3 C5 .5; 3.5 A4 .5 | 0 G4 1.5; 2 C5 .5; 2.5 E5 .5; 3 G5 1""")
    s.play('lead', steel, lead, .7, .08)
    s.play('lead', steel, [(b, n - 9 if n % 12 == 9 else n - 8, d) for b, n, d in lead if b >= 32 and d >= 1 and n % 12 in (9, 5)], .3, -.3)
    return s.mix(dict(mar=-7, gtr=-13, bass=-8, kick=-9, perc=-15, rim=-17, shk=-23, pad=-15, lead=-5.5),
                 eq=dict(mar=[hp(150)], gtr=[hp(220)], pad=[hp(250)], lead=[hp(300), bell_eq(2800, 4, .6)], bass=[lp(1800), hp(50, 1), bell_eq(200, 3)], kick=[hp(50, 1)]),
                 sends=dict(mar=-14, gtr=-13, lead=-10, rim=-10, perc=-13, pad=-12), rt=1.3, delay=dict(lead=(.75, .35, .2)), tone=[bell_eq(300, -1.5), bell_eq(2600, 4, .5), shelf(7000, 3)])


def nui_cao():
    s = Song(66, 12, seed=33, human=.012); r = s.rng
    prog = [(0, 8, 'D2', 'A2 D3', 'A3 D4 E4 F#4'), (8, 8, 'C#2', 'A2 E3', 'A3 C#4 E4 B4'), (16, 8, 'B1', 'F#2 D3', 'A3 D4 E4 F#4'),
            (24, 8, 'G1', 'D2 B2', 'B3 D4 F#4 C#5'), (32, 8, 'F#2', 'A2 D3', 'A3 D4 E4 A4'), (40, 4, 'E2', 'B2 G3', 'G3 B3 D4 F#4'), (44, 4, 'A1', 'E2 A2', 'A3 D4 E4 B4')]
    for t, d, root, lo, hi in prog:
        s.add('sub', bass(midi(root), d * .97 / s.bps, .7, r, .8, .25, .5), t)
        for i, n in enumerate(chord(hi)):
            s.add('pad', pad(n, d / s.bps, .6, r, 1100, 1.5, .7, 1.1, 8), t, 1, (-.6, .5, -.2, .7)[i])
        for n in chord(lo):
            s.add('low', pad(n, d / s.bps, .6, r, 500, 1.4, .7, 1.2, 5), t)
        s.add('str', strings(chord(hi)[-1] + 12, d / s.bps, .4, r, 2.2, .8, 1500), t, 1, .2)
        a = chord(lo) + chord(hi)
        for i, k in enumerate((0, 1, 2, 3, 4, 5, 4, 3)[:int(d)]):  # slow broken chord
            s.add('pno', piano(a[k], 3.2, s.vel(.30 if i else .42), r), t + i + (.0 if i % 2 == 0 else .03), 1, -.2 + k * .08)
    mel = melody("""0 F#5 3; 3 E5 1 | 0 A5 3.9 | 0 E5 2; 2 C#5 1; 3 B4 1 | 0 E5 3.5 | 0 D5 1.5; 1.5 E5 .5; 2 F#5 2 | 0 A5 2; 2 B5 2 |
       0 C#6 3; 3 B5 1 | 0 F#5 4 | 0 A5 2; 2 F#5 1; 3 E5 1 | 0 D5 3.5 | 0 B4 1; 1 D5 1; 2 F#5 1.5; 3.5 G5 .5 | 0 E5 3; 3 A4 1""")
    for b, n, d in mel:
        s.add('mel', piano(n, d / s.bps + 1.2, s.vel(.58), r), b, 1, .12)
        if d >= 3:  # distant octave answer
            s.add('air', bell(n + 12, 1, .4, r), b + 1.5, 1, -.5); s.add('air', bell(n + 7 if (n + 7) % 12 in (1, 2, 4, 6, 9, 11) else n + 12, 1, .25, r), b + 2.5, 1, .6)
    w = r.normal(size=(2, s.L)); lfo = .55 + .45 * np.sin(2 * np.pi * np.arange(s.L) / s.L * 3 + np.array([[0], [.9]]))
    s.bus['wind'] = fft_eq(w, lambda f: hp(350)(f) * lp(1400)(f)) * lfo
    return s.mix(dict(sub=-10, pad=-5.5, low=-10, str=-14, pno=-9, mel=-5, air=-20, wind=-29),
                 eq=dict(pad=[hp(160), bell_eq(400, -2)], low=[hp(70)], mel=[hp(200), bell_eq(2500, 2)], pno=[hp(90)], air=[lp(6000)]),
                 sends=dict(pad=-9, str=-6, pno=-8, mel=-5.5, air=0, low=-16), rt=4.2, delay=dict(mel=(1.5, .45, .16)), tone=[shelf(5000, 3)], glue=1.5)


def thao_nguyen():
    s = Song(120, 20, seed=44, human=.006); r = s.rng
    R = ['D', 'D', 'C', 'D', 'D', 'D', 'C', 'D', 'F', 'C', 'G', 'D', 'D', 'D', 'C', 'D', 'F', 'G', 'C', 'D']
    fifth = {'D': ('D3', 'A3', 'D4'), 'C': ('C3', 'G3', 'C4'), 'F': ('F3', 'C4', 'F4'), 'G': ('G3', 'D4', 'G4')}
    top = {'D': 'D4 F4 G4 A4 G4 F4 D4 C4', 'C': 'C4 D4 G4 D4 C4 A3 C4 D4', 'F': 'F4 G4 A4 C5 A4 G4 F4 G4', 'G': 'G4 A4 G4 D4 F4 G4 A4 G4'}
    for b, k in enumerate(R):
        t = b * 4; lo, mid, hi = (midi(x) for x in fifth[k]); tp = chord(top[k]); intro = b < 4
        lift = b >= 12
        for q in range(4):  # gallop: long, short-short
            n1 = tp[(q * 2 + (b % 2) * 2) % 8]; n2 = tp[(q * 2 + 1 + (b % 2) * 2) % 8]
            s.add('lute', karplus(lo, .45, s.vel(.62), r, .45, 1.1, 3800), t + q, 1, -.25)
            s.add('lute', karplus(n1, .4, s.vel(.85 if q % 2 == 0 else .7), r, .42, .9, 5200), t + q, 1, -.15)
            s.add('lute', karplus(mid, .2, s.vel(.42), r, .45, .8, 4200), t + q + .5, 1, -.3)
            s.add('lute', karplus(n2, .24, s.vel(.6), r, .42, .8, 5200), t + q + .75, 1, -.15)
        if k == 'D' and b % 4 == 3:  # strummed flourish
            for i, n in enumerate((lo, mid, hi, hi + 7)):
                s.add('lute', karplus(n, 1.2, .6, r, .4, 1.6, 5200), t + 3 + i * .03, 1, -.2 + i * .12)
        for q in range(4):  # hooves
            s.add('drum', drum(s.vel(.95 if q % 2 == 0 else .6), r, 82, .2, .12), t + q)
            s.add('hoof', drum(s.vel(.45), r, 170, .07, .5, .25), t + q + .5, 1, .3)
            s.add('hoof', drum(s.vel(.62), r, 205, .06, .5, .25), t + q + .75, 1, -.3)
            if lift:
                s.add('hoof', shaker(s.vel(.5), r, .05), t + q + .5, .5, .4)
        if b % 4 == 3:
            for i in range(4):
                s.add('drum', drum(s.vel(.5 + i * .1), r, 110 - i * 6, .13, .2), t + 3 + i * .25, 1, -.2 + i * .1)
        s.add('bass', bass(lo - 12, 1.9 / s.bps, .7, r, 1.3, .35), t); s.add('bass', bass(lo - 12, 1.4 / s.bps, .55, r, 1.3, .35), t + 2.5)
        for i, n in enumerate((lo - 12, mid - 12)):  # bowed drone
            s.add('drone', strings(n, 4 / s.bps, .55, r, .18, .12, 1300), t, .8 if intro else 1, -.3 + .6 * i)
        if lift:
            for i, n in enumerate((mid, hi, hi + 7)):
                s.add('hi', strings(n, 4 / s.bps, .5, r, .3, .15, 2200), t, 1, (-.5, .5, .1)[i])
    mel = melody("""0 A4 1.5; 1.5 C5 .5; 2 D5 2 | 0 C5 .5; .5 A4 .5; 1 G4 1; 2 A4 2 | 0 G4 1.5; 1.5 A4 .5; 2 C5 1; 3 G4 1 | 0 F4 .5; .5 G4 .5; 1 D4 2.7 |
      0 A4 1.5; 1.5 C5 .5; 2 F5 2 | 0 G5 1; 1 F5 .5; 1.5 D5 .5; 2 C5 2 | 0 D5 1; 1 C5 .5; 1.5 A4 .5; 2 G4 1; 3 A4 .5; 3.5 C5 .5 | 0 D5 3.4 |
      0 D5 1; 1 F5 .5; 1.5 D5 .5; 2 A5 2 | 0 G5 .5; .5 F5 .5; 1 D5 1; 2 F5 1; 3 G5 1 | 0 G5 1.5; 1.5 F5 .5; 2 C5 2 | 0 D5 1; 1 C5 .5; 1.5 A4 .5; 2 D5 1.8 |
      0 C5 .5; .5 D5 .5; 1 F5 1; 2 A5 1.5; 3.5 G5 .5 | 0 G5 1; 1 F5 .5; 1.5 D5 .5; 2 G5 1; 3 D5 1 | 0 C5 1; 1 D5 .5; 1.5 C5 .5; 2 A4 .5; 2.5 G4 .5; 3 G4 1 | 0 F4 .5; .5 G4 .5; 1 A4 .5; 1.5 G4 .25; 1.75 F4 .25; 2 D4 1.9""")
    s.add('lead', line(mel, s.bps, 'bow', r), 16, 1, .12, 0)
    # overtone whistle over a throat-like drone: one harmonic of D2 at a time
    L = 16 / s.bps; t = tt(L)
    seq = np.repeat([8, 9, 10, 12, 10, 9, 8, 6], int(np.ceil(len(t) / 8)))[:len(t)].astype(float)
    al = np.exp(-1 / (.05 * SR)); seq = lfilter([1 - al], [1, -al], seq - 8) + 8
    f0 = hz('D2'); x = np.zeros_like(t)
    for h in range(1, 22):
        x += (.35 / h + 1.1 * np.exp(-((h - seq) / .45) ** 2) * .5 + .2 * np.exp(-((h * f0 - 450) / 160) ** 2)) * np.sin(2 * np.pi * h * f0 * t + h)
    s.add('throat', x * np.sin(np.pi * np.clip(t / L, 0, 1)) ** .5, 0)
    return s.mix(dict(lute=-5.5, drum=-9, hoof=-15, bass=-11, drone=-12, hi=-14, lead=-5, throat=-15),
                 eq=dict(lute=[hp(110), bell_eq(2800, 1.5)], drone=[hp(75)], hi=[hp(250)], lead=[hp(200)], hoof=[hp(150)]),
                 sends=dict(lute=-16, drum=-16, hoof=-12, drone=-14, hi=-9, lead=-8, throat=-7), rt=2.2, tone=[bell_eq(260, -1.5)])


def a_dong():
    s = Song(88, 16, seed=55, human=.009); r = s.rng
    prog = [('A1', 'A3 B3 C#4 E4'), ('F#1', 'A3 C#4 E4 F#4'), ('D2', 'A3 B3 E4 F#4'), ('E2', 'B3 E4 F#4 A4'), ('C#2', 'A3 C#4 E4 B4'), ('D2', 'A3 B3 E4 F#4'), ('F#1', 'A3 C#4 E4 F#4'), ('E2', 'B3 E4 F#4 B4'),
            ('D2', 'A3 D4 F#4 B4'), ('E2', 'B3 E4 G#4 B4'), ('C#2', 'B3 C#4 E4 G#4'), ('F#1', 'A3 C#4 E4 A4'), ('D2', 'A3 D4 E4 F#4'), ('C#2', 'A3 C#4 E4 A4'), ('B1', 'A3 D4 F#4 B4'), ('E2', 'B3 E4 F#4 A4')]
    pent = sorted(midi(n) for n in [x + o for o in '3456' for x in ('A', 'B', 'C#', 'E', 'F#')])
    zi = lambda n, d, v, rng, bend=None: string(n, d, v, rng, .11, 3600, 2.6, bend, False, .09)
    press = lambda t: -200 * (1 - np.clip((t - .05) / .11, 0, 1)) * 1.0 + 14 * np.clip((t - .25) / .3, 0, 1) * np.sin(2 * np.pi * 5.6 * t)
    wob = lambda t: 16 * np.clip((t - .15) / .3, 0, 1) * np.exp(-t / 1.6) * np.sin(2 * np.pi * 5.4 * t)
    hook = melody("""0 E5 1; 1 F#5 .5; 1.5 E5 .5; 2 C#5 1; 3 B4 .5; 3.5 C#5 .5 | 0 A4 1.5; 1.5 B4 .5; 2 F#4 2 | 0 F#4 .5; .5 A4 .5; 1 B4 1; 2 E5 1; 3 C#5 1 | 0 B4 3""")
    for b, n, d in hook:
        s.add('zith', zi(n, d / s.bps + .6, s.vel(.8), r, press if (d >= 1 and n in (midi('E5'), midi('B4'))) else wob), b, 1, -.12)
        if d >= 1:
            s.add('zith', zi(n - 12, d / s.bps + .5, s.vel(.4), r), b + .02, 1, -.25)
    for b, (root, ch) in enumerate(prog):
        t = b * 4; c = chord(ch); rt = midi(root)
        for i, n in enumerate(c):
            s.add('pad', strings(n, 4 / s.bps, .5, r, .7, .35, 1300), t, 1, (-.6, .4, -.2, .6)[i])
        s.add('bass', bass(rt + (12 if rt < 33 else 0), 2.6 / s.bps, .7, r, 1, .25, .02), t); s.add('bass', bass(rt + (19 if rt < 33 else 7), .9 / s.bps, .4, r, 1, .25, .02), t + 3)
        if b >= 4:  # broken chords, denser in the second half
            a = c + [c[1] + 12, c[2] + 12]
            pat = [0, 2, 3, 4, 5, 4, 3, 2] if b % 2 == 0 else [0, 1, 3, 5, 4, 3, 2, 3]
            for i, k in enumerate(pat):
                s.add('arp', zi(a[k], 1.1, s.vel(.62 if i == 0 else .42), r), t + i * .5, 1, .15 + .07 * k)
            if b >= 8:
                for p, k in ((.75, 5), (2.25, 3), (2.75, 5), (3.75, 2)):
                    s.add('arp', zi(a[k] + (12 if k < 4 else 0), .7, s.vel(.28), r), t + p, 1, -.45)
        if b in (3, 7, 11, 15):  # glissando into the next phrase
            run = pent[4:18] if b != 7 else pent[4:18][::-1]
            for i, n in enumerate(run):
                s.add('gliss', zi(n, 1.2, .22 + .025 * i, r), t + 2.6 + i * .1, 1, -.5 + i / 14, .002)
        s.add('drum', drum(s.vel(.8 if b % 4 == 0 else .55), r, 62, .42, .05, .35), t)
        if b >= 4:
            s.add('drum', drum(s.vel(.4), r, 74, .3, .06, .3), t + 2.5)
            for p, v in ((1, .5), (3, .55)) + (((3.5, .3),) if b % 2 else ()):
                s.add('wood', rim(s.vel(v), r), t + p, 1, .4)
        if b % 2 == 0:
            s.add('bell', bell(midi('E6') if b % 4 == 0 else midi('B5'), 1, .4, r), t + .5 * (b % 4), 1, .5)
    fl = melody("""0 C#5 1.5; 1.5 E5 .5; 2 F#5 2 | 0 A5 1; 1 F#5 .5; 1.5 E5 .5; 2 F#5 1.8 | 0 E5 .5; .5 C#5 .5; 1 A4 1; 2 C#5 1; 3 E5 1 | 0 B4 3.3 |
      0 F#5 1.5; 1.5 A5 .5; 2 B5 1.5; 3.5 A5 .5 | 0 B5 1; 1 A5 .5; 1.5 F#5 .5; 2 E5 1.8 | 0 E5 1; 1 C#5 1; 2 B4 .5; 2.5 C#5 .5; 3 E5 1 | 0 F#5 3; 3 E5 .5; 3.5 C#5 .5 |
      0 B4 .5; .5 A4 .5; 1 F#4 1; 2 A4 1; 3 B4 1 | 0 C#5 1.5; 1.5 E5 .5; 2 C#5 1.8 | 0 F#5 1; 1 E5 .5; 1.5 C#5 .5; 2 B4 1.8 | 0 A4 .5; .5 B4 .5; 1 E5 2.3""")
    s.add('flute', line(fl, s.bps, 'flute', r), 16, 1, .05, 0)
    return s.mix(dict(zith=-3.5, arp=-7.5, gliss=-13, pad=-12, bass=-9.5, drum=-12, wood=-21, bell=-22, flute=-4.5),
                 eq=dict(zith=[hp(150)], arp=[hp(150)], pad=[hp(170), lp(4000)], flute=[hp(300)]),
                 sends=dict(zith=-10, arp=-11, gliss=-7, pad=-9, flute=-7, wood=-5, bell=-2, drum=-12), rt=2.6, delay=dict(flute=(.75, .35, .12)), tone=[bell_eq(3000, 2, .6), shelf(6000, 3)])


def len_duong():
    s = Song(118, 20, seed=66, human=.005); r = s.rng
    V = {'A': ('A1', 'A2 E3 A3 C#4 E4 A4'), 'D': ('D2', 'D3 A3 D4 E4 A4'), 'D2': ('D2', 'D3 A3 D4 F#4 A4'), 'E': ('E2', 'E2 B2 E3 G#3 B3 E4'), 'E/G#': ('G#1', 'G#2 E3 B3 E4 G#4'), 'F#m': ('F#1', 'F#2 C#3 E3 A3 C#4 E4'),
         'A/C#': ('C#2', 'C#3 E3 A3 C#4 E4 A4'), 'Bm': ('B1', 'B2 F#3 A3 D4 F#4'), 'Es': ('E2', 'E2 B2 E3 A3 B3 E4')}
    prog = ['A', 'D', 'A', 'D', 'A', 'E/G#', 'F#m', 'D', 'A/C#', 'D2', 'Bm', 'E', 'D2', 'E', 'F#m', 'A/C#', 'D2', 'E', 'A', 'Es']
    gt = lambda n, d, v, rng: string(n, d, v, rng, .16, 3300, 1.9, None, True, .12)
    for b, k in enumerate(prog):
        t = b * 4; root, ch = V[k]; c = chord(ch); rt = midi(root); verse = b < 4; big = b >= 12
        #      down          down        up         up         down       up
        for p, d, up, v in ((0, 1, 0, .85), (1, .5, 0, .7), (1.5, 1, 1, .5), (2.5, .5, 1, .55), (3, .5, 0, .75), (3.5, .5, 1, .5)) + (((1.75, .25, 0, .25), (2.75, .25, 0, .3)) if big else ()):
            cc = c if k != 'Es' or p < 2 else chord('E2 B2 E3 G#3 B3 E4')
            notes = cc[::-1][:4] if up else cc
            for side, seed_shift in ((-.55, 0), (.55, .009)):  # double-tracked left and right
                for i, n in enumerate(notes):
                    s.add('gtr', gt(n, d / s.bps, s.vel(v * (.95 if i else 1), .1), r), t + p + (i * (.011 if up else .014) + seed_shift) * s.bps, 1, side, .004)
        for i in range(8):
            if verse and i % 2:
                continue
            n = rt + (12 if i == 7 or (big and i in (3, 6)) else 7 if i == 5 and not verse else 0)
            s.add('bass', bass(n, (.42 if not verse else .9) / s.bps, s.vel(.85 if i % 4 == 0 else .62), r, 1.6, .4), t + i * .5)
        kp = (0, 2) if verse else (0, 1.5, 2) if not big else (0, 1, 2, 3)
        for p in kp:
            s.add('kick', kick(s.vel(.9 if p in (0, 2) else .65), r, 52, 110, .15, .2), t + p)
        for p in (1, 3):
            s.add('clap', clap(s.vel(.8), r), t + p)
            if not verse:
                s.add('clap', snare(s.vel(.5), r, 200, .1, 7000), t + p)
        if b in (11, 19, 3):
            for p in (3.25, 3.5, 3.75):
                s.add('clap', snare(s.vel(.3 + .25 * (p - 3)), r, 210, .08, 7000), t + p)
        for i in range(8 if verse else 16):
            st = .5 if verse else .25
            s.add('hat', shaker(s.vel((.7, .35, .55, .35)[i % 4] if st == .25 else .5, .12), r, .045), t + i * st, 1, .35)
            if big and i % 4 == 2:
                s.add('hat', hat(s.vel(.45), r, .09), t + i * st, 1, -.35)
        if not verse:
            spread(s, 'pad', pad, [n if n > 52 else n + 12 for n in c[-4:]], t, 3.95, .5, 0, cutoff=1500, attack=.1, release=.2)
    riff = '0 A4 .5; .5 E5 .5; 1.5 C#5 .5; 2 B4 .5; 2.5 C#5 1 | 0 A4 .5; .5 F#5 .5; 1.5 E5 .5; 2 D5 .5; 2.5 E5 1'
    s.play('glock', bell, melody(riff + '|' + riff), .6, .2)
    hook = melody("""0 E5 .5; .5 C#5 .5; 1 E5 .5; 1.5 A5 1.5; 3 G#5 .5; 3.5 F#5 .5 | 0 E5 1.5; 2 B4 .5; 2.5 C#5 .5; 3 B4 1 | 0 A4 .5; .5 C#5 .5; 1 E5 .5; 1.5 F#5 1.5; 3 E5 1 | 0 F#5 1; 1 E5 .5; 1.5 D5 .5; 2 F#5 1.8 |
      0 E5 .5; .5 C#5 .5; 1 E5 .5; 1.5 A5 1.5; 3 B5 .5; 3.5 A5 .5 | 0 F#5 1.5; 1.5 D5 .5; 2 A5 1.8 | 0 F#5 .5; .5 D5 .5; 1 F#5 .5; 1.5 B5 1; 2.5 A5 .5; 3 F#5 1 | 0 G#5 1.5; 1.5 F#5 .5; 2 E5 1.6 |
      0 A5 1; 1 F#5 .5; 1.5 A5 1; 2.5 B5 .5; 3 A5 1 | 0 G#5 1.5; 1.5 E5 .5; 2 B5 1.8 | 0 C#6 1; 1 B5 .5; 1.5 A5 1; 2.5 F#5 .5; 3 E5 1 | 0 E5 1.5; 1.5 C#5 .5; 2 E5 1.8 |
      0 F#5 .5; .5 A5 .5; 1 B5 .5; 1.5 D6 1.5; 3 C#6 .5; 3.5 A5 .5 | 0 B5 1.5; 1.5 G#5 .5; 2 E5 1; 3 G#5 1 | 0 A5 2.5; 3 E5 .5; 3.5 F#5 .5 | 0 E5 2""")
    s.add('lead', line(hook, s.bps, 'synth', r), 16, 1, 0, 0)
    s.play('glock', bell, [(b + 16, n + 12, d) for b, n, d in hook if b >= 32 or b % 8 < 4], .4, .25)
    return s.mix(dict(gtr=-4, bass=-8, kick=-8.5, clap=-12, hat=-22, pad=-16, lead=-6, glock=-15),
                 eq=dict(gtr=[hp(140), bell_eq(300, -2.5), bell_eq(3500, 1.5)], pad=[hp(300)], lead=[hp(350), lp(6500)], clap=[hp(180)], bass=[lp(2000)]),
                 sends=dict(gtr=-18, clap=-13, lead=-11, glock=-9, pad=-12), rt=1.3, delay=dict(lead=(.75, .3, .15)), tone=[shelf(7000, 2)])


def thanh_pho():
    s = Song(120, 20, seed=77, human=.002); r = s.rng
    D, E, C, F, B = ('Db2', 'F3 Ab3 C4 Eb4'), ('Eb2', 'G3 Bb3 C4 F4'), ('C2', 'G3 Bb3 C4 Eb4'), ('F1', 'Ab3 C4 Eb4 G4'), ('Bb1', 'Ab3 C4 Db4 F4')
    prog = [D, E, C, F] * 3 + [B, C, D, E, D, E, C, F]
    pluck = lambda n, d, v, rng: (lambda t: sum(wave(harm(hz(n), c, .9), hz(n) * t * (1 + dt)) * np.exp(-t / tau) for c, tau, dt in ((600, .22, 0), (2600, .06, .002))) * v * gate(t, d, .002, .05))(tt(d + .25))
    for b, (root, ch) in enumerate(prog):
        t = b * 4; c = chord(ch); rt = midi(root); intro = b < 4; top = b >= 12
        for p, d in ((0, .7), (.75, .5), (1.5, .9), (2.75, .5), (3.5, .45)):  # chord stabs, syncopated
            for i, n in enumerate(c):
                s.add('stab', pad(n, d / s.bps, s.vel(.6 if p in (0, 1.5) else .45), r, 700 if intro else 1500, .006, .05, .9, 9, 0), t + p, 1, (-.5, .3, -.2, .5)[i])
        for i, n in enumerate(c):
            s.add('pad', pad(n + (12 if i == 0 else 0), 4 / s.bps, .5, r, 1000, .15, .12, 1.1, 10), t, 1, (-.7, .5, -.4, .7)[i])
        up = [n + 12 for n in c]; seq = (0, 2, 1, 3, 2, 0, 3, 1, 2, 3, 0, 2, 1, 3, 2, 3)
        for i, k in enumerate(seq):
            if intro and i % 2:
                continue
            s.add('arp', pluck(up[k] + (12 if top and i in (6, 14) else 0), .16, s.vel((.75, .4, .55, .4)[i % 4]), r), t + i * .25, 1, .45 * np.sin(i * 1.3))
        low = rt + 12 if rt < 33 else rt
        for p in ((.5, 1.5, 2.5, 3.5) if b % 4 != 3 else (.5, 1.5, 2.5, 3, 3.5)):
            s.add('bass', bass(low + (12 if p == 3.5 and b % 2 else 0), .42 / s.bps, s.vel(.85), r, 2.0, .45), t + p)
            s.add('bass', bass(low, .2 / s.bps, .4, r, 2, .5), t + p + .25)
        for p in range(4):
            s.add('kick', kick(s.vel(.95, .02), r, 49, 150, .17, .25), t + p, human=0)
            s.add('ohat', hat(s.vel(.6), r, .07, 7500, 15000), t + p + .5, .6 if intro else 1, .15)
        for p in (1, 3):
            s.add('clap', clap(s.vel(.8, .04), r), t + p, .35 if intro else 1)
        for i in range(16):
            s.add('hat', hat(s.vel((.5, .25, .4, .3)[i % 4], .1), r, .018, 8500, 15000), t + i * .25, 1, -.3)
        if b % 4 == 3:
            for p, v in ((3.25, .3), (3.75, .45)):
                s.add('clap', rim(v, r), t + p, 1, -.3)
    hook = melody("""0 C5 .5; .75 Eb5 .5; 1.5 F5 1; 2.75 Eb5 .5; 3.5 C5 .5 | 0 Bb4 .5; .75 C5 .5; 1.5 G4 1.5 | 0 C5 .5; .75 Eb5 .5; 1.5 F5 .75; 2.25 Ab5 .5; 3 G5 .75 | 0 F5 .5; .75 Eb5 .5; 1.5 C5 1.8 |
      0 C5 .5; .75 Eb5 .5; 1.5 F5 1; 2.75 G5 .5; 3.5 Ab5 .5 | 0 Bb5 .75; .75 G5 .5; 1.5 F5 1; 3 Eb5 .5; 3.5 F5 .5 | 0 G5 .5; .75 Eb5 .5; 1.5 C5 .75; 2.25 Bb4 .5; 3 C5 .75 | 0 Ab4 .5; .75 C5 .5; 1.5 F5 1.5""")
    s.add('lead', line(hook, s.bps, 'synth', r), 48, 1, 0, 0)
    s.play('bell', bell, [(b + 16, n + 12, d) for b, n, d in melody('1.5 C5 .5; 2.25 Eb5 .5; 3 G5 .5 | 1.5 Bb4 .5; 2.25 C5 .5; 3 F5 .5 | 1.5 G4 .5; 2.25 C5 .5; 3 Eb5 .5 | 1.5 C5 .5; 2.25 Eb5 .5; 3 Ab5 .5') for b in (b, b + 16)], .5, -.25)
    ph = np.arange(s.L) / SR * s.bps % 1
    duck = .28 + .72 * np.clip((ph - .05) / .5, 0, 1) ** .8; duck = uniform_filter1d(duck, 480, mode='wrap')
    return s.mix(dict(stab=-6, pad=-10, arp=-11, bass=-7, kick=-6, ohat=-19, hat=-24, clap=-13, lead=-7, bell=-15),
                 eq=dict(stab=[hp(180), bell_eq(350, -2)], pad=[hp(250)], arp=[hp(400)], lead=[hp(350), lp(7000)], bass=[lp(2500), hp(50, 1)], kick=[hp(45, 1)], clap=[hp(300)]),
                 sends=dict(stab=-14, pad=-11, arp=-12, lead=-10, clap=-15, bell=-7), rt=1.8, duck=(duck, {'stab', 'pad', 'arp', 'bass'}),
                 delay=dict(arp=(.75, .45, .3), lead=(.75, .35, .2), bell=(.75, .5, .35)), tone=[bell_eq(2600, 3, .5), shelf(8000, 1)])


def hoai_niem():
    s = Song(72, 16, 3, seed=88, human=.011); r = s.rng
    prog = [('G2', 'D3 G3 B3', 'B3 D4 G4'), ('F#2', 'D3 A3 D4', 'A3 D4 F#4'), ('E2', 'B2 G3 D4', 'B3 D4 G4'), ('B2', 'F#3 A3 D4', 'A3 D4 F#4'), ('C3', 'G3 B3 E4', 'B3 E4 G4'), ('B2', 'G3 B3 D4', 'B3 D4 G4'), ('A2', 'E3 G3 C4', 'C4 E4 G4'), ('D2', 'A2 G3 A3', 'A3 D4 F#4'),
            ('C2', 'G2 E3 G3', 'C4 E4 G4'), ('C2', 'A2 F#3 A3', 'D4 F#4 A4'), ('B2', 'F#3 A3 D4', 'D4 F#4 A4'), ('E2', 'B2 G3 B3', 'D4 G4 B4'), ('A2', 'E3 G3 C4', 'C4 E4 A4'), ('C2', 'G2 Eb3 A3', 'C4 Eb4 G4'), ('D2', 'B2 G3 B3', 'B3 D4 G4'), ('D2', 'A2 F#3 C4', 'A3 C4 F#4')]
    for b, (root, lh, st) in enumerate(prog):
        t = b * 3; a = chord(lh); big = b >= 8
        s.add('pno', piano(midi(root), 2.6 / s.bps, s.vel(.5), r), t, 1, -.25)
        for p, k, v in ((.5, 0, .28), (1, 1, .36), (1.5, 2, .3), (2, 1, .34), (2.5, 2 if b % 2 else 0, .26)):
            s.add('pno', piano(a[k], 1.3 / s.bps, s.vel(v), r), t + p, 1, -.15 + .1 * k)
        for i, n in enumerate(chord(st)):
            s.add('str', strings(n, 3 / s.bps, .5, r, .55, .35), t, (.7 if b < 4 else 1) * (1.25 if big else 1), (-.5, .1, .5)[i])
        s.add('cello', strings(midi(root) + (12 if midi(root) < 38 else 0), 3 / s.bps, .5, r, .4, .3, 1100), t, .6 if b < 4 else 1, .3)
        s.add('sub', bass(midi(root) - (12 if midi(root) > 42 else 0), 2.8 / s.bps, .5, r, .8, .15, .05), t)
    mel = melody("""0 B4 1; 1 D5 1; 2 G5 1 | 0 F#5 2; 2 D5 1 | 0 E5 1; 1 G5 .5; 1.5 F#5 .5; 2 E5 1 | 0 D5 2.5 | 0 E5 1; 1 C5 1; 2 G5 1 | 0 D5 1.5; 1.5 C5 .5; 2 B4 1 | 0 C5 1; 1 E5 1; 2 D5 1 | 0 A4 2.5 |
      0 G5 1.5; 1.5 E5 .5; 2 G5 1 | 0 A5 1.5; 1.5 F#5 .5; 2 A5 1 | 0 B5 1; 1 A5 .5; 1.5 F#5 .5; 2 D5 1 | 0 G5 2; 2 E5 1 | 0 E5 1; 1 C5 .5; 1.5 E5 .5; 2 A5 1 | 0 G5 1.5; 1.5 Eb5 .5; 2 C5 1 | 0 D5 1; 1 B4 1; 2 G4 1 | 0 A4 2.5""", 3)
    for b, n, d in mel:
        s.add('mel', piano(n, d / s.bps + .45, s.vel(.66 if b >= 24 else .58), r), b, 1, .1)
        if b >= 24 and b % 3 == 0:
            s.add('mel', piano(n - 12, d / s.bps + .3, s.vel(.3), r), b + .02, 1, 0)
    vln = melody("""0 D5 3 | 0 D5 3 | 0 B4 3 | 0 D5 3 | 0 C5 3 | 0 Eb5 3 | 0 D5 2.9 """, 3)
    for b, n, d in vln:  # counter line, second half
        s.add('str', strings(n, d / s.bps, .45, r, .5, .4, 2400), b + 24, 1.1, .35)
    return s.mix(dict(pno=-7.5, mel=-3.5, str=-9.5, cello=-13, sub=-16),
                 eq=dict(pno=[hp(60), bell_eq(260, -2)], mel=[hp(160), bell_eq(2400, 2)], str=[hp(200), lp(5500)], cello=[hp(80)]),
                 sends=dict(pno=-12, mel=-10, str=-8, cello=-10), rt=2.4, tone=[shelf(5000, 2.5)], glue=1.6)


SONGS = {'pho-dem': pho_dem, 'bien-xanh': bien_xanh, 'nui-cao': nui_cao, 'thao-nguyen': thao_nguyen,
         'a-dong': a_dong, 'len-duong': len_duong, 'thanh-pho': thanh_pho, 'hoai-niem': hoai_niem}
