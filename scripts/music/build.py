"""Render the built-in music: python3 scripts/music/build.py [slug ...]   (needs numpy, scipy, ffmpeg)
Each file holds PRE seconds of the loop's end, the loop, then POST seconds of its start, so looping
[PRE, PRE + length) is seamless whatever padding the mp3 encoder or decoder adds."""
import os, subprocess, sys, tempfile
from multiprocessing import Pool
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from scipy.io import wavfile
from songs import SONGS
from synth import SR, lufs

PRE, POST = .15, .25
OUT = os.path.join(os.path.dirname(os.path.abspath(__file__)), '../../public/music')
WAV = os.environ.get('MUSIC_WAV_DIR')  # keep the lossless loops here when set


def build(slug):
    x = SONGS[slug]()
    y = np.concatenate([x[:, -int(PRE * SR):], x, x[:, :int(POST * SR)]], axis=1)
    with tempfile.TemporaryDirectory() as d:
        w = os.path.join(d, 'a.wav'); wavfile.write(w, SR, y.T.astype(np.float32))
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', w, '-c:a', 'libmp3lame', '-b:a', '128k', '-map_metadata', '-1', os.path.join(OUT, slug + '.mp3')], check=True)
    if WAV:
        wavfile.write(os.path.join(WAV, slug + '.wav'), SR, x.T.astype(np.float32))
    return slug, x.shape[1] / SR, lufs(x), 20 * np.log10(np.abs(x).max())


if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    with Pool(4) as p:
        for slug, d, l, pk in p.imap(build, sys.argv[1:] or list(SONGS)):
            print(f'{slug:12s} {d:.6f}s {l:.1f} LUFS peak {pk:.1f} dBFS', flush=True)
