"""Graph forced alignment of known chant text against CTC letter posteriors (see emit.py).

The text is turned into units (a line, a mantra, a verse). A small graph says which unit may
follow which, so one Viterbi pass both decides WHAT was chanted (which line, how many
repetitions) and WHEN each character starts. Three ready-made graphs:

  linear(units)   every unit once, in order            (prayers, sung verses with known text)
  loop(units)     the units in order, any number of rounds (mantra repetitions, no period finder)
  free(units)     any unit after any unit              (litanies whose line order is not known)

Each character's time is the first frame of its first letter; snap() then moves it to the
nearest energy rise, which matters for long sung syllables.
"""
import re, numpy as np
from pypinyin import lazy_pinyin
FPS = 50.0
VOCAB = {c: i for i, c in enumerate(['<blank>', '<pad>', '</s>', '<unk>'] + list("aienoutsrmkldghybpwcvjzf'qx"))}
NEG = -1e30
# readings the teacher actually uses for mantra characters (override pypinyin)
READ = {'嗡': 'ong', '吽': 'hong', '唄': 'bei', '咩': 'mei', '南': 'na', '無': 'mo', '啊': 'a', '阿': 'a'}

def tokens(text, read=None):
    """-> [(char_index, letters)] one per caption token (Han character or Latin syllable)."""
    rd = dict(READ); rd.update(read or {}); out = []; i = 0
    while i < len(text):
        ch = text[i]
        m = re.match(r'[A-Za-z]+', text[i:])
        if m:
            out.append((i, m.group(0).lower())); i += len(m.group(0)); continue
        if '一' <= ch <= '鿿':
            p = rd.get(ch) or lazy_pinyin(ch)[0]
            p = re.sub(r'[^a-z]', '', p.replace('ü', 'u').replace('v', 'u'))
            out.append((i, p or 'a'))
        i += 1
    return out

class Unit:
    """One stretch of text. filler=True makes a unit that absorbs any voiced sound (talk, hum)."""
    def __init__(self, text='', name=None, read=None, filler=False, pen=0.0, say=None):
        """say: romanised sound per caption token ("la ma la kyab su chi o"), when the characters
        are a transliteration that pinyin would get wrong."""
        self.text = text; self.name = name or text[:8]; self.filler = filler; self.pen = pen
        self.tok = [] if filler else tokens(text, read)
        if say:
            sy = say.split(); assert len(sy) == len(self.tok), (text, len(sy), len(self.tok))
            self.tok = [(i, re.sub(r'[^a-z]', '', s.lower())) for (i, _), s in zip(self.tok, sy)]

def _build(units):
    lab = []; uo = []; tokstate = []       # labels per state (-1 blank, -2 filler); unit offsets
    for u in units:
        uo.append(len(lab)); ts = []
        if u.filler:
            lab += [-1, -2]
        else:
            for _, letters in u.tok:
                for k, c in enumerate(letters):
                    lab.append(-1)
                    if k == 0: ts.append(len(lab))
                    lab.append(VOCAB[c])
        tokstate.append(ts)
    uo.append(len(lab))
    return np.array(lab), uo, tokstate

def align(em, units, edges, start, end, t0=0.0, t1=None, fill_pen=1.5, blank_pen=0.0):
    """Viterbi over the unit graph between t0 and t1 (seconds).
    edges: {(u, v): penalty >= 0}; start / end: lists of unit indexes.
    -> (score per frame, [(unit, t_start, [char onset times], [char confidence 0..1])] in time order)"""
    f0 = int(t0 * FPS); f1 = em.shape[0] if t1 is None else min(em.shape[0], int(t1 * FPS))
    E = em[f0:f1]; T = len(E)
    lab, uo, tokstate = _build(units); S = len(lab); U = len(units)
    blank = E[:, 0] - blank_pen       # > 0 makes silence dearer: needed for loop() and free(),
                                      # where saying less is otherwise always the cheaper path
    fill = np.max(E[:, 4:], axis=1) - fill_pen
    cols = np.where(lab >= 0, lab, 0)
    isb = lab == -1; isf = lab == -2
    # same-unit moves: stay, step from previous state, skip a blank between different letters
    first = np.zeros(S, bool); first[uo[:-1]] = True
    can1 = ~first
    can2 = np.zeros(S, bool)
    can2[2:] = (lab[2:] >= 0) & (lab[:-2] >= 0) & (lab[2:] != lab[:-2]) & ~first[2:] & ~first[1:-1]
    lastst = np.array([uo[i + 1] - 1 for i in range(U)])
    Wm = np.full((U, U), NEG)
    for (a, b), p in edges.items(): Wm[a, b] = -p - units[b].pen
    sc = np.full(S, NEG)
    for u in start: sc[uo[u]] = 0.0
    bp = np.zeros((T, S), np.int8); src = np.zeros((T, U), np.int16)
    ent = np.array(uo[:-1])
    for t in range(T):
        emit = np.where(isb, blank[t], np.where(isf, fill[t], E[t, cols]))
        if t == 0:
            sc = sc + emit; continue
        s1 = np.full(S, NEG); s1[1:] = sc[:-1]; s1[~can1] = NEG
        s2 = np.full(S, NEG); s2[2:] = sc[:-2]; s2[~can2] = NEG
        best = sc.copy(); b = np.zeros(S, np.int8)
        m = s1 > best; best[m] = s1[m]; b[m] = 1
        m = s2 > best; best[m] = s2[m]; b[m] = 2
        ex = sc[lastst][:, None] + Wm                     # leave unit a, enter unit b
        sa = ex.argmax(0); se = ex[sa, np.arange(U)]
        m = se > best[ent]; idx = ent[m]
        best[idx] = se[m]; b[idx] = 3; src[t] = sa
        sc = best + emit; bp[t] = b
    fin = [lastst[u] for u in end] + [uo[u] for u in end if not units[u].filler and uo[u] == lastst[u]]
    s = max(fin, key=lambda i: sc[i]); total = sc[s]
    # backtrack
    path = np.zeros(T, np.int32)
    for t in range(T - 1, -1, -1):
        path[t] = s
        if t == 0: break
        m = bp[t, s]
        if m == 1: s -= 1
        elif m == 2: s -= 2
        elif m == 3:
            u = int(np.searchsorted(uo, s, side='right') - 1); s = lastst[src[t, u]]
    unit_of = np.searchsorted(uo, path, side='right') - 1
    out = []; t = 0
    while t < T:
        u = unit_of[t]; a = t
        # a unit visit ends when the unit changes or the path re-enters its first state
        t += 1
        while t < T and unit_of[t] == u and not (path[t] == uo[u] and path[t - 1] != uo[u]): t += 1
        seg = path[a:t]; times = []; conf = []
        ts = tokstate[u] + [uo[u + 1] + 1]
        for k, st in enumerate(tokstate[u]):
            w = np.nonzero(seg == st)[0]
            times.append(round((f0 + a + int(w[0])) / FPS, 3) if len(w) else None)
            # confidence: mean over the token's letters of the best posterior on their frames
            c = []
            for ls in range(st, ts[k + 1] - 1, 2):
                fr = np.nonzero(seg == ls)[0]
                if len(fr): c.append(float(np.exp(E[a + fr, lab[ls]].max())))
            conf.append(round(float(np.mean(c)), 2) if c else 0.0)
        out.append((int(u), round((f0 + a) / FPS, 3), times, conf))
    return total / max(T, 1), out

def linear(n):
    return {(i, i + 1): 0.0 for i in range(n - 1)}, [0], [n - 1]

def loop(n, pen=0.0):
    e = {(i, i + 1): 0.0 for i in range(n - 1)}; e[(n - 1, 0)] = pen
    return e, [0], [n - 1]

def free(n, pen=0.0):
    return {(i, j): pen for i in range(n) for j in range(n)}, list(range(n)), list(range(n))

# ---------- acoustic refinement ----------
def envelope(wav, sr=16000, hop=0.01):
    import librosa
    S = librosa.feature.melspectrogram(y=wav, sr=sr, n_fft=512, hop_length=int(sr * hop), n_mels=40, fmin=80, fmax=6000)
    return np.log1p(S * 100)

def snap(times, wav, sr=16000, back=0.20, fwd=0.10, hop=0.01):
    """Move each onset to the strongest spectral-flux rise within [-back, +fwd] s; keep order."""
    M = envelope(wav, sr, hop)
    flux = np.maximum(0, np.diff(M, axis=1)).sum(0); flux = np.concatenate([[0], flux])
    k = np.ones(3) / 3; flux = np.convolve(flux, k, 'same'); thr = np.percentile(flux, 75)
    out = []; prev = -1.0
    for t in times:
        if t is None: out.append(None); continue
        a = max(0, int((t - back) / hop)); b = min(len(flux), int((t + fwd) / hop) + 1)
        seg = flux[a:b]
        if len(seg) and seg.max() > thr:
            w = np.arange(a, b) * hop
            cand = seg - 0.5 * seg.max() * np.abs(w - t) / back      # prefer close rises
            nt = float(w[int(cand.argmax())])
        else: nt = t
        nt = max(nt, prev + 0.04); out.append(round(nt, 3)); prev = nt
    return out

def chain(stages, loop_pen=None):
    """stages: list of lists of Units (alternatives). -> (units, edges, start, end).
    Every stage is passed once, taking exactly one of its alternatives."""
    units = []; idx = []
    for st in stages:
        idx.append(list(range(len(units), len(units) + len(st)))); units += st
    edges = {(a, b): 0.0 for i in range(len(idx) - 1) for a in idx[i] for b in idx[i + 1]}
    if loop_pen is not None:
        for a in idx[-1]:
            for b in idx[0]: edges[(a, b)] = loop_pen
    return units, edges, idx[0], idx[-1]

# ---------- several tempos, one answer ----------
def align_multi(ems, units, edges, start, end, t0=0.0, t1=None, ref=1.0, tol=0.4, low=0.2, blank_pen=0.0):
    """ems: {speed: emissions of the audio time-stretched by that speed}.
    The acoustic model was trained on speech, so slow singing is read better sped up (1.5-2x)
    and very fast recitation slowed down (0.6-0.8x). The unit sequence (which lines, how many
    rounds) is decided at speed `ref`; every speed then aligns that fixed sequence and each
    character takes the confidence-weighted median of the speeds.
    -> [[unit, t_start, times, conf, doubt]]
    doubt: 0 sure; 1 weak (speeds agree, nobody is confident: time kept, worth a listen);
           2 lost (speeds disagree by more than `tol` s: fill_doubt() re-places it)."""
    sc, out = align(ems[ref], units, edges, start, end, t0 / ref, None if t1 is None else t1 / ref, blank_pen=blank_pen)
    seq = [o[0] for o in out]
    lin_units = [units[u] for u in seq]; le, ls, len_ = linear(len(lin_units)); runs = {}
    for sp, em in ems.items():
        runs[sp] = align(em, lin_units, le, ls, len_, t0 / sp, None if t1 is None else t1 / sp)[1]
    res = []
    for k, u in enumerate(seq):
        T = []; C = []; D = []
        for i in range(len(units[u].tok)):
            ts = np.array([runs[sp][k][2][i] * sp for sp in runs]); cs = np.array([runs[sp][k][3][i] for sp in runs])
            o = np.argsort(ts); cw = np.cumsum(cs[o] + 0.02)
            med = float(ts[o][np.searchsorted(cw, cw[-1] / 2)])
            near = np.abs(ts - med) <= tol
            T.append(round(med, 3)); C.append(round(float(cs[near].max()), 2))
            D.append(2 if near.sum() < min(2, len(ts)) else 1 if cs[near].max() < low else 0)
        res.append([u, round(float(np.median([runs[sp][k][1] * sp for sp in runs])), 3), T, C, D])
    return res

def count_rounds(em, units, t0, t1, pens=(2, 3, 4, 5, 6, 8)):
    """How many rounds of `units` (in order) fit between t0 and t1: loop() decoded at several
    blank penalties, the most frequent answer wins. -> (rounds, penalty to use, {pen: rounds})"""
    e, s, en = loop(len(units)); got = {}
    for p in pens:
        out = align(em, units, e, s, en, t0, t1, blank_pen=p)[1]
        got[p] = sum(1 for o in out if o[0] == 0)
    vals = list(got.values()); n = max(set(vals), key=lambda v: (vals.count(v), -abs(v - np.median(vals))))
    return n, [p for p in pens if got[p] == n][len([p for p in pens if got[p] == n]) // 2], got

def fill_doubt(res, wav=None, sr=16000):
    """Characters in doubt are re-placed evenly between their sure neighbours (sung verses keep a
    steady pulse), then snapped to a nearby energy rise. Works across unit borders."""
    flat = [(k, i) for k, r in enumerate(res) for i in range(len(r[2]))]
    t = np.array([res[k][2][i] for k, i in flat]); d = np.array([res[k][4][i] == 2 for k, i in flat])
    n = len(t); i = 0
    while i < n:
        if not d[i]: i += 1; continue
        j = i
        while j < n and d[j]: j += 1
        if i > 0 and j < n and (t[j] - t[i - 1]) < 12:
            t[i:j] = t[i - 1] + (t[j] - t[i - 1]) * np.arange(1, j - i + 1) / (j - i + 1)
        i = j
    if wav is not None:
        sn = snap(list(t), wav, sr, back=0.35, fwd=0.35)
        t = np.where(d, np.array(sn), t)
    t = np.maximum.accumulate(t)
    for (k, i), v in zip(flat, t): res[k][2][i] = round(float(v), 3)
    return res

# ---------- manifest helpers ----------
PUN = '，。、！？；：'
def caption_count(text):
    """number of caption tokens the app makes from `text` (must equal len(timing))."""
    return sum(1 for ch in re.findall(r'[A-Za-z]+|[\s\S]', text) if ch not in ' \n' and ch not in PUN)

def flat_times(res):
    return [t for r in res for t in r[2]]

def doubts(res, units):
    """[(time, char)] of the characters that stayed in doubt, for the by-ear checklist."""
    return [(r[2][i], units[r[0]].text[units[r[0]].tok[i][0]] + ('?' if r[4][i] == 2 else '')) for r in res for i in range(len(r[2])) if r[4][i]]


# ---------- very long notes (長調) ----------
def long_notes(wav, t0, t1, sr=16000, min_gap=0.35, drop=18.0):
    """Notes held for many seconds with a breath between them: split at the quiet gaps.
    -> [(note start, note end)]. One caption syllable per note; check the letters with emit."""
    import librosa
    y = wav[int(t0 * sr):int(t1 * sr)]
    db = 20 * np.log10(librosa.feature.rms(y=y, frame_length=1024, hop_length=320)[0] + 1e-6)
    sm = np.convolve(db, np.ones(10) / 10, 'same'); quiet = sm < np.percentile(sm, 60) - drop
    out = []; i = 0; n = len(sm); start = None
    while i < n:
        j = i
        while j < n and quiet[j] == quiet[i]: j += 1
        if quiet[i] and (j - i) / FPS < min_gap: quiet[i:j] = False     # a dip, not a breath
        i = j
    i = 0
    while i < n:
        j = i
        while j < n and quiet[j] == quiet[i]: j += 1
        if not quiet[i] and (j - i) / FPS > 1.0: out.append((round(t0 + i / FPS, 2), round(t0 + j / FPS, 2)))
        i = j
    return out
