#!/usr/bin/env python3
"""Even out loudness between the sections of each recording (quiet 祈請 / 開示 next to loud chants).

    python3 tools/level_audio.py                                  # report: loudness (LUFS) of every section, MP3 and HD
    python3 tools/level_audio.py data/<id>/audio.mp3=<source.wav>[@<start s>]   # rebuild that recording, leveled

Rule: a section quieter than -28.5 LUFS in the MP3 is raised to -24 LUFS; every other section keeps its
level, and the HD file is brought to the same levels. The gain changes at the quietest moment near each section
boundary (0.3 s ramp), and a look-ahead limiter keeps peaks under -1 dBFS.

Always level from the original lossless recording (GarageBand WAV, mono mix), never from the MP3 or HD file:
boosting an already compressed file by 10-20 dB and compressing it again makes speech sound rough. The span
cut from the source starts at <start s> and is as long as the current MP3; the result is encoded once as MP3
64 kb/s and AAC 160 kb/s (new <stem>.<sha1[:8]>.m4a, renamed in every manifest that uses it). Lengths and
timings do not change. Then run tools/build_assets.py.

Needs ffmpeg and: pip install numpy scipy pyloudnorm soundfile
"""
import glob, hashlib, json, os, subprocess, sys, tempfile
import numpy as np, pyloudnorm as pyln, soundfile as sf
from scipy.ndimage import minimum_filter1d
from scipy.signal import resample_poly

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
SR, TARGET, QUIET, CEIL, HOP = 44100, -24.0, -28.5, 10 ** (-1.0 / 20), 441
meter = pyln.Meter(SR)


def decode(p):
    out = subprocess.run(['ffmpeg', '-v', 'error', '-i', p, '-f', 'f32le', '-ac', '1', '-ar', str(SR), '-'], capture_output=True, check=True).stdout
    return np.frombuffer(out, np.float32).astype(np.float64)


def lufs(x, s, e):
    return meter.integrated_loudness(x[int(s * SR):int(e * SR)])


def recordings():
    """{mp3 path: {'hd': m4a path, 'secs': {(start, end): label}, 'users': [manifest paths]}}"""
    out = {}
    for mf in sorted(glob.glob(os.path.join(ROOT, 'data/*/manifest.json'))):
        m, d = json.load(open(mf)), os.path.dirname(mf)
        first = next(iter(m.get('files', {})), None)
        for k, fn in m.get('hd', {}).items():
            a = os.path.normpath(os.path.join(d, m['files'][k]))
            r = out.setdefault(a, {'hd': os.path.normpath(os.path.join(d, fn)), 'secs': {}, 'users': []})
            r['users'].append(mf)
            for s in m['sections']:
                if s.get('start') is not None and s.get('file', first) == k and s['end'] - s['start'] >= 0.5:
                    r['secs'][(s['start'], s['end'])] = f"{m['id']}/{s['id']} {s['label']}"
    return out


def gain_curve(x, bounds, gains):
    """Per-sample linear gain: constant per section, 0.3 s ramps at the quietest spot within ±0.8 s of each boundary."""
    n = len(x) // HOP + 1
    rms = np.sqrt(np.convolve((np.pad(x, (0, n * HOP - len(x))) ** 2).reshape(n, HOP).mean(1), np.ones(30) / 30, 'same'))
    env = np.full(n, gains[0])
    for b, g0, g1 in zip(bounds, gains, gains[1:]):
        lo, hi = max(0, int(b * 100) - 80), min(n, int(b * 100) + 80)
        c = lo + int(np.argmin(rms[lo:hi]))
        env[c + 15:] = g1
        env[max(0, c - 15):c + 15] = np.linspace(g0, g1, min(c + 15, n) - max(0, c - 15))
    return 10 ** (np.interp(np.arange(len(x)) / HOP, np.arange(n), env) / 20)


def limit(y):
    """Look-ahead peak limiter (4x oversampled detection, 20 ms attack, ~0.3 s release)."""
    peak = np.abs(resample_poly(y, 4, 1)).reshape(-1, 4).max(1)[:len(y)]
    need = np.minimum(1, CEIL / np.maximum(peak, 1e-9))
    nb = -(-len(need) // HOP)
    blk = minimum_filter1d(np.pad(need, (0, nb * HOP - len(need)), constant_values=1).reshape(nb, HOP).min(1), 5)
    r = blk.copy()
    for i in range(1, nb):
        r[i] = min(blk[i], r[i - 1] + (1 - r[i - 1]) * 0.03)
    for i in range(nb - 2, -1, -1):
        r[i] = min(r[i], r[i + 1] + (1 - r[i + 1]) * 0.5)
    return y * np.interp(np.arange(len(y)) / HOP, np.arange(nb), r)


def main(jobs):
    for a, r in recordings().items():
        secs = sorted(r['secs'].items())
        xs, xh = decode(a), decode(r['hd'])
        rows, targets, change = [], [], False
        for (s, e), label in secs:
            ls, lh = lufs(xs, s, e), lufs(xh, s, e)
            t = TARGET if ls < QUIET else lh  # HD is the closer copy of the source (MP3 reads ~0.4 dB low)
            targets.append(t)
            change |= ls < QUIET or abs(t - lh) > 1.0
            rows.append(f'   {label:36} MP3 {ls:6.1f}  HD {lh:6.1f}' + (f'  -> {t:6.1f}' if abs(t - lh) > 1.0 else ''))
        print(os.path.relpath(a, ROOT) + ('  (needs leveling)' if change else ''), *rows, sep='\n')
        if a not in jobs:
            continue
        src, start = jobs[a]
        x = decode(src)[int(round(start * SR)):][:len(xs)]
        gains = [t - lufs(x, s, e) for ((s, e), _), t in zip(secs, targets)]
        y = limit(x * gain_curve(x, [s for (s, _), _ in secs[1:]], gains))
        with tempfile.TemporaryDirectory() as tmp:
            wav, m4a = os.path.join(tmp, 'x.wav'), os.path.join(tmp, 'x.m4a')
            sf.write(wav, y.astype(np.float32), SR, subtype='FLOAT')
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-c:a', 'libmp3lame', '-b:a', '64k', a], check=True)
            subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', wav, '-c:a', 'aac', '-b:a', '160k', '-movflags', '+faststart', m4a], check=True)
            stem = os.path.splitext(a)[0]
            new = f"{stem}.{hashlib.sha1(open(m4a, 'rb').read()).hexdigest()[:8]}.m4a"
            os.replace(m4a, new)
        if new != r['hd']:
            os.remove(r['hd'])
        for mf in r['users']:
            d = os.path.dirname(mf)
            t = open(mf).read().replace(json.dumps(os.path.relpath(r['hd'], d)), json.dumps(os.path.relpath(new, d)))
            open(mf, 'w').write(t)
        print('   rewritten, HD now', os.path.relpath(new, ROOT))


if __name__ == '__main__':
    jobs = {}
    for arg in sys.argv[1:]:
        mp3, src = arg.split('=', 1)
        src, _, start = src.partition('@')
        jobs[os.path.normpath(os.path.join(ROOT, mp3))] = (src, float(start or 0))
    main(jobs)
