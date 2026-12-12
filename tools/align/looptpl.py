"""Repetition finder for short chants, working on what is SAID rather than on the tune.

The CTC letter posteriors (emit.py) are nearly the same every time the mantra is said,
whatever melody, pitch or loudness it is sung with. So:
  1. period()   autocorrelation of the posteriors gives candidate periods; the one whose number
                of letter spikes matches the text's letters is the real one (this is what tells
                one repetition from a two-repetition breath or a melody that alternates)
  2. cut()      a template of one repetition is learned from the recording itself and looped over
                the chant by Viterbi (tempo may drift, breaths are absorbed); template and cuts are
                re-estimated a few times
  3. the text is force-aligned inside every cut (falign.linear) for the per-syllable times
No romanisation is needed for 1-2, so odd transliterations cannot spoil the count."""
import numpy as np
FPS = 50.0

def feats(em, t0, t1, smooth=3):
    X = np.exp(em[int(t0 * FPS):int(t1 * FPS)]).astype(np.float64)
    X = np.concatenate([X[:, :1], X[:, 4:]], 1)                       # blank + letters
    if smooth > 1:
        k = np.ones(smooth) / smooth
        X = np.stack([np.convolve(X[:, j], k, 'same') for j in range(X.shape[1])], 1)
    return X / X.sum(1, keepdims=True)

def spikes(em, t0, t1, th=0.3):
    """letter events between t0 and t1 (greedy CTC, repeats merged)"""
    E = em[int(t0 * FPS):int(t1 * FPS)]; am = E.argmax(1); n = 0; last = 0
    for k in am:
        if k != 0 and k != last: n += 1
        last = k
    return n

def period(em, t0, t1, n_syll, pmin=0.5, pmax=40.0):
    """-> (period s, [(lag s, strength)] autocorrelation peaks).
    The period is the smallest peak lag that (a) leaves 0.06-1.5 s per syllable of the text and
    (b) is a fundamental: its multiples are peaks too. A phrase said twice inside the mantra
    gives a peak without multiples; a two-repetition breath gives a weaker peak at half its lag."""
    X = feats(em, t0, t1)[:, 1:]; X = X - X.mean(0); T = len(X)
    lo = int(pmin * FPS); hi = min(int(pmax * FPS), T // 2)
    ac = np.array([(X[:-l] * X[l:]).sum() / (T - l) for l in range(lo, hi)]); ac /= (X * X).sum() / T
    pk = [(round((i + lo) / FPS, 2), round(float(ac[i]), 3)) for i in range(2, len(ac) - 2)
          if ac[i] > 0.05 and ac[i] == ac[max(0, i - 12):i + 13].max()]
    if not pk: return None, pk
    top = max(p[1] for p in pk)
    def at(lag):
        q = [p[1] for p in pk if abs(p[0] - lag) <= 0.04 * lag + 0.04]
        return max(q) if q else 0.0
    for lag, st in pk:
        if not (0.06 <= lag / n_syll <= 1.5) or st < 0.3 * top: continue
        if at(2 * lag) >= 1.5 * st: continue              # half of a paired text (藥王 / 藥上)
        mult = sum(1 for k in range(2, 9) if k * lag * FPS < hi and at(k * lag) >= 0.25 * top)
        if 3 * lag * FPS >= hi or mult >= 2: return lag, pk
    return max(pk, key=lambda p: p[1])[0], pk

def _viterbi_loop(S, stay=0.35, skip=0.35):
    """S[t, l] similarity of frame t to template frame l. Path moves l -> l, l+1, l+2 (cyclic)."""
    T, L = S.shape; sc = S[0].copy(); bp = np.zeros((T, L), np.int8)
    for t in range(1, T):
        c0 = sc - stay; c1 = np.roll(sc, 1); c2 = np.roll(sc, 2) - skip
        b = np.zeros(L, np.int8); best = c0.copy()
        m = c1 > best; best[m] = c1[m]; b[m] = 1
        m = c2 > best; best[m] = c2[m]; b[m] = 2
        sc = best + S[t]; bp[t] = b
    l = int(sc.argmax()); path = np.zeros(T, np.int32)
    for t in range(T - 1, -1, -1):
        path[t] = l; l = (l - int(bp[t, l])) % L
    return path

def mfcc_feats(wav, t0, t1, sr=16000):
    """timbre features on the same 20 ms grid (tune-independent enough; no chroma on purpose)"""
    import librosa
    y = wav[int(t0 * sr):int(t1 * sr)]
    M = librosa.feature.mfcc(y=y, sr=sr, n_mfcc=14, n_fft=640, hop_length=320, n_mels=40, fmin=80, fmax=7000)[1:]
    M = (M - M.mean(1, keepdims=True)) / (M.std(1, keepdims=True) + 1e-9)
    return M.T

def cut(em, t0, t1, P, iters=4, wav=None, w_mfcc=0.5):
    """Loop a learned template of one repetition over [t0, t1].
    -> (path, tplp, sim, voiced)  path[t] template frame at each 20 ms frame; tplp [L, 31] mean
    letter probabilities of one repetition (a clean, averaged 'recording' of the mantra);
    sim[t] similarity along the path; voiced[t] = 1 - P(blank)."""
    X = feats(em, t0, t1); T = len(X); L = int(round(P * FPS)); sq = np.sqrt(X)
    if wav is not None:
        # mumbled, very fast chanting leaves the letter model unsure; timbre keeps the loop locked
        M = mfcc_feats(wav, t0, t1); n = min(len(M), T); T = n; X = X[:n]; M = M[:n]
        M = M / (np.linalg.norm(M, axis=1, keepdims=True) + 1e-9)
        sq = np.concatenate([np.sqrt(X), M * 1.0], 1); nv = X.shape[1]
    def sim_to(tpl):
        if wav is None:
            tpl = tpl / (np.linalg.norm(tpl, axis=1, keepdims=True) + 1e-9)
            return np.log(sq @ tpl.T + 1e-4)               # Bhattacharyya-style similarity
        a = tpl[:, :nv] / (np.linalg.norm(tpl[:, :nv], axis=1, keepdims=True) + 1e-9)
        b = tpl[:, nv:] / (np.linalg.norm(tpl[:, nv:], axis=1, keepdims=True) + 1e-9)
        return np.log(sq[:, :nv] @ a.T + 1e-4) + w_mfcc * (sq[:, nv:] @ b.T)
    # start from the single stretch of the recording that explains the rest best (an averaged
    # start blurs as soon as the tempo drifts, and a blurred template can only march in step)
    best = None
    for a in np.linspace(T * 0.15, T * 0.85 - L, 14).astype(int):
        S = sim_to(sq[a:a + L]); path = _viterbi_loop(S); v = S[np.arange(T), path].mean()
        if best is None or v > best[0]: best = (v, path)
    path = best[1]
    for it in range(iters + 1):
        tpl = np.stack([sq[path == l].mean(0) if (path == l).any() else np.full(sq.shape[1], 1e-3) for l in range(L)])
        S = sim_to(tpl)
        if it == iters: break
        path = _viterbi_loop(S)
    raw = np.exp(em[int(t0 * FPS):int(t0 * FPS) + T]).astype(np.float64); path = path[:T]
    tplp = np.stack([raw[path == l].mean(0) if (path == l).any() else raw.mean(0) for l in range(L)])
    return path, tplp, S[np.arange(T), path], 1 - raw[:, 0]

def text_phase(tplp, unit):
    """Force-align the text on the template itself. -> [template frame of each caption token]"""
    import falign
    L = len(tplp); em3 = np.log(np.concatenate([tplp] * 3) + 1e-8).astype(np.float32)
    units = [unit, unit, unit]; e, s, en = falign.linear(3)
    out = falign.align(em3, units, e, s, en, blank_pen=1.0)[1]
    mid = out[1][2]; f0 = int(round(mid[0] * FPS))
    return [int(round(t * FPS)) - f0 for t in mid], f0 % L, out[1][3]

def reps(path, sim, L, phase, t0, tokfr, voiced=None, drop=6.0):
    """Cut where the template passes `phase` (the first syllable) and read every syllable time
    off the path. Stretches that do not resemble the template (spoken lead-in, the long closing
    song) are joined to the neighbouring repetition instead of being counted.
    -> (cuts [s], timing [[s per token] per repetition], kept mask before joining)"""
    rel = (path - phase) % L; T = len(path)
    st = [0] + [t for t in range(1, T) if rel[t] < rel[t - 1]] + [T]
    segs = [(a, b) for a, b in zip(st, st[1:]) if b > a]
    sc = np.array([sim[a:b].mean() for a, b in segs]); cov = np.array([(rel[b - 1] - rel[a]) / L for a, b in segs])
    med = np.median(sc); mad = np.median(np.abs(sc - med)) + 1e-6
    # (the share of non-blank frames is NOT a usable test: CTC posteriors are spiky and it
    #  swings 100-fold between good repetitions)
    ok = (sc > med - max(drop * 1.4826 * mad, 0.4 * abs(med))) & (cov > 0.6)
    reps.debug = [(round(t0 + a / FPS, 1), round(float(x), 2), round(float(c), 2)) for (a, b), x, c in zip(segs, sc, cov)]
    good = [i for i in range(len(segs)) if ok[i]]
    if not good: return [], [], ok
    # lead-in before the first good repetition is left out; whatever follows the last good one
    # (the closing song) stays inside the last repetition, which the player always plays last
    keep = list(range(good[0], good[-1] + 1))              # inner odd ones stay: a count must not skip
    cuts = []; timing = []
    for n, i in enumerate(keep):
        a, b = segs[i]
        if n == 0: a0 = 0
        r = rel[a:b]; tm = []
        for f in tokfr:
            w = np.nonzero(r >= f)[0]
            tm.append(round(t0 + (a + (int(w[0]) if len(w) else len(r) - 1)) / FPS, 3))
        cuts.append(round(t0 + a / FPS, 3)); timing.append(tm)
    return cuts, timing, ok
reps.debug = []

def chant(em, text, t0, t1, wav=None, say=None, read=None, P=None, first_at=None):
    """One call for a repeated mantra. -> dict(cuts, timing, period, peaks, ok, conf)
    cuts[i] is the first syllable of repetition i (cuts[0] may come after t0 when there is a
    lead-in); timing[i][k] the onset of caption token k in repetition i.
    lead_in: (time, share of a repetition) when the stretch before cuts[0] deserves a listen."""
    import falign
    u = falign.Unit(text + ' ', say=say, read=read); pk = []
    if P is None: P, pk = period(em, t0, t1, len(u.tok))
    path, tplp, sim, vo = cut(em, t0, t1, P, wav=wav)
    tokfr, phase, conf = text_phase(tplp, u)
    L = len(tplp)
    if first_at is not None:                               # paired texts: say where round 1 starts
        f = int((first_at - t0) * FPS); phase = int(path[min(max(f, 0), len(path) - 1)])
    cuts, timing, ok = reps(path, sim, L, phase, t0, tokfr, vo)
    # a lead-in that covers a good part of a repetition may hide a first, slower repetition
    d = reps.debug; lead = None
    if d and not ok[0] and d[0][2] >= 0.35: lead = (d[0][0], d[0][2])
    return dict(cuts=cuts, timing=timing, period=P, peaks=pk, ok=ok, conf=conf, lead_in=lead)
