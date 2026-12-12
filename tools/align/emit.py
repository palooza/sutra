"""CTC letter posteriors for a recording (MMS forced-alignment model, 20 ms frames).
usage: python3 emit.py audio.(wav|mp3|flac) out.npy
The model is language-independent: it scores romanised letters, so Chinese (pinyin),
mantra syllables and Tibetan transliteration all go through the same path."""
import sys, subprocess, numpy as np, torch
MODEL = 'MahmoudAshraf/mms-300m-1130-forced-aligner'
FPS = 50.0

def load16k(path, speed=1.0, t0=None, t1=None):
    """mono 16 kHz samples; speed != 1 time-stretches without changing pitch (ffmpeg atempo)."""
    cmd = ['ffmpeg', '-v', 'error']
    if t0 is not None: cmd += ['-ss', str(t0)]
    if t1 is not None: cmd += ['-t', str(t1 - (t0 or 0))]
    cmd += ['-i', path, '-ac', '1', '-ar', '16000']
    if speed != 1.0: cmd += ['-af', f'atempo={speed}']
    raw = subprocess.run(cmd + ['-f', 'f32le', '-'], capture_output=True, check=True).stdout
    return np.frombuffer(raw, dtype=np.float32).copy()

_model = None
def cached(path, speed=1.0, cache_dir=None):
    """emissions for a whole file at one speed, cached as <name>.<content hash>.em<speed>.npy.
    The hash keeps two practices' audio.mp3 apart in one cache folder, and a re-exported file
    from being read with the old emissions."""
    import os, hashlib
    h = hashlib.sha1(open(path, 'rb').read()).hexdigest()[:10]
    base = os.path.join(cache_dir or os.path.dirname(os.path.abspath(path)), os.path.basename(path))
    f = f'{base}.{h}.em{speed:g}.npy'
    if not os.path.exists(f): np.save(f, emissions(load16k(path, speed)))
    return np.load(f)

def emissions(wav, win=30.0, ctx=2.0, threads=4):
    """log-softmax emissions [T, V]; windows of `win` s with `ctx` s of context each side."""
    global _model
    torch.set_num_threads(threads)
    if _model is None:
        from transformers import AutoModelForCTC
        _model = AutoModelForCTC.from_pretrained(MODEL).eval()
    model = _model
    sr = 16000; W = int(win * sr); C = int(ctx * sr); out = []
    wav = (wav - wav.mean()) / (wav.std() + 1e-9)
    n = len(wav); pos = 0
    while pos < n:
        a = max(0, pos - C); b = min(n, pos + W + C)
        x = torch.from_numpy(wav[a:b])[None]
        with torch.inference_mode():
            lp = torch.log_softmax(model(x).logits[0], -1).numpy()
        f0 = int(round((pos - a) / 320)); f1 = f0 + int(round((min(n, pos + W) - pos) / 320))
        out.append(lp[f0:f1]); pos += W
    return np.concatenate(out).astype(np.float32)

if __name__ == '__main__':
    em = emissions(load16k(sys.argv[1], float(sys.argv[3]) if len(sys.argv) > 3 else 1.0))
    np.save(sys.argv[2], em); print(em.shape, 'frames', em.shape[0] / FPS, 's')
