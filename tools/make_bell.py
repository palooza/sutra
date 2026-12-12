#!/usr/bin/env python3
"""Synthesize the 打坐 bell (a singing-bowl tone, no recording, no licence) and the silent MP3 frame.

Writes sounds/bell1.mp3 (one strike: start of a sit), sounds/bell3.mp3 (three strikes: end of a timed sit)
and sounds/silence.mp3 (ONE silent MPEG-2 Layer III frame, 576 samples at 22.05 kHz, self-contained:
main_data_begin = 0). app.js builds a timed sit as bell1 + silence × K + bell3, joined frame by frame,
so the end bell sounds at the chosen time even with the screen locked (the <audio> element keeps playing).
Needs numpy and ffmpeg with libmp3lame. Run from the repo root: python3 tools/make_bell.py
"""
import subprocess, tempfile, os, wave
import numpy as np

SR = 22050
OUT = 'sounds'

def strike(dur=9.0, f0=196.0, amp=1.0):
    t = np.arange(int(dur * SR)) / SR
    # bowl modes (inharmonic), each a pair of slightly detuned partials so the tone beats gently
    modes = [(1.0, 1.0, 7.5), (2.76, 0.55, 4.5), (5.40, 0.28, 2.4), (8.93, 0.12, 1.2), (13.3, 0.05, 0.6)]
    y = np.zeros_like(t)
    for r, a, tau in modes:
        for d, w in ((0, 1.0), (0.9 + r * 0.4, 0.6)):
            y += a * w * np.sin(2 * np.pi * (f0 * r + d) * t + r) * np.exp(-t / tau)
    att = np.minimum(1, t / 0.004)  # soft mallet: 4 ms attack
    y *= att
    knock = np.random.default_rng(1).standard_normal(len(t)) * np.exp(-t / 0.012) * 0.15
    y += np.convolve(knock, np.ones(8) / 8, 'same')
    fade = np.ones_like(t); n = int(0.5 * SR); fade[-n:] = np.linspace(1, 0, n)
    return y * fade * amp

def norm(y, peak_db=-4.0):
    return y / np.max(np.abs(y)) * 10 ** (peak_db / 20)

def mp3(y, path, br='48k'):
    with tempfile.TemporaryDirectory() as d:
        w = os.path.join(d, 'a.wav')
        with wave.open(w, 'wb') as f:
            f.setnchannels(1); f.setsampwidth(2); f.setframerate(SR)
            f.writeframes((np.clip(y, -1, 1) * 32767).astype('<i2').tobytes())
        subprocess.run(['ffmpeg', '-v', 'error', '-y', '-i', w, '-ac', '1', '-ar', str(SR), '-c:a', 'libmp3lame', '-b:a', br,
                        '-write_xing', '0', '-id3v2_version', '0', '-write_id3v1', '0', '-f', 'mp3', path], check=True)

def frames(b):
    """Split an MPEG-2 Layer III mono stream into frames; returns (offset, length, main_data_begin)."""
    BR = [0, 8, 16, 24, 32, 40, 48, 56, 64, 80, 96, 112, 128, 144, 160]
    out, i = [], 0
    while i + 4 <= len(b):
        h = int.from_bytes(b[i:i + 4], 'big')
        assert h >> 21 == 0x7FF and (h >> 19) & 3 == 2 and (h >> 17) & 3 == 1, f'bad header at {i}'
        br = BR[(h >> 12) & 15] * 1000; pad = (h >> 9) & 1
        n = 72 * br // SR + pad
        crc = 0 if (h >> 16) & 1 else 2
        mdb = b[i + 4 + crc]  # mono LSF: main_data_begin is the first 8 bits of side info
        out.append((i, n, mdb)); i += n
    return out

if __name__ == '__main__':
    os.makedirs(OUT, exist_ok=True)
    one = strike()
    mp3(norm(one), f'{OUT}/bell1.mp3')
    gap = int(3.6 * SR); three = np.zeros(2 * gap + len(one))
    for k, a in enumerate((1.0, 0.9, 0.8)):
        three[k * gap:k * gap + len(one)] += strike(f0=196.0, amp=a)
    mp3(norm(three), f'{OUT}/bell3.mp3')
    with tempfile.TemporaryDirectory() as d:
        p = os.path.join(d, 's.mp3'); mp3(np.zeros(SR * 2), p, '8k')
        b = open(p, 'rb').read()
    fr = frames(b)
    off, n, mdb = fr[0]  # the first frame never borrows from earlier frames (main_data_begin = 0)
    assert mdb == 0
    open(f'{OUT}/silence.mp3', 'wb').write(b[off:off + n])
    for f in ('bell1', 'bell3'):
        bb = open(f'{OUT}/{f}.mp3', 'rb').read(); fr = frames(bb)
        assert fr[0][2] == 0
        print(f, len(bb), 'bytes', len(fr), 'frames', round(len(fr) * 576 / SR, 2), 's')
    print('silence frame', n, 'bytes')
