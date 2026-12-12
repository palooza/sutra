"""Find known phrases in audio whose other content is unknown (partial text).

Keyword spotting on the CTC letter posteriors (emit.py) with a background model: a frame that
belongs to no phrase costs nothing; a frame inside a phrase scores log p(its letter) minus the
best log p of that frame, so a phrase can never beat the background on fit alone. What pays for
a phrase is an entry reward of `bonus` per letter. A phrase therefore wins only where nearly
every frame of it is the frame's best guess. All phrases are decoded together, so phrases that
sound alike (罪障 / 罪根) compete for the same stretch and the better one takes it.

  hits = spot(em, [Unit('懺悔三世罪'), Unit('大願地藏王菩薩')], bonus=1.5)
  -> [(unit, t_start, t_end, fit, [onset per caption token])], fit = mean log-ratio <= 0

Use it when only some of the words are known (a litany inside talk, a 聖號 between unknown
verses), to count a phrase, or to place anchors before a full falign pass. Measured on 超度懺悔
(11 phrases, 37 occurrences, tempos 1 and 1.5 merged): bonus 1.5 and fit >= -0.12 find 35."""
import numpy as np
from falign import Unit, _build, FPS, NEG

def spot(em, units, t0=0.0, t1=None, bonus=1.5, min_fit=-0.12, blank_cost=0.002):
    f0 = int(t0 * FPS); f1 = len(em) if t1 is None else min(len(em), int(t1 * FPS))
    E = em[f0:f1]; T = len(E)
    lab, uo, tokst = _build(units); S = len(lab); BG = S
    cols = np.where(lab >= 0, lab, 0); isb = lab == -1
    first = np.zeros(S, bool); first[uo[:-1]] = True
    can1 = ~first
    can2 = np.zeros(S, bool)
    can2[2:] = (lab[2:] >= 0) & (lab[:-2] >= 0) & (lab[2:] != lab[:-2]) & ~first[2:] & ~first[1:-1]
    ent0 = np.array(uo[:-1]); ent1 = ent0 + 1                       # leading blank or first letter
    ex1 = np.array(uo[1:]) - 1; ex2 = ex1 - 1                         # trailing blank or last letter
    reward = np.array([bonus * int((lab[uo[u]:uo[u + 1]] >= 0).sum()) for u in range(len(units))])
    bg = E.max(1)
    sc = np.full(S + 1, NEG); sc[BG] = 0.0
    bp = np.zeros((T, S + 1), np.int32)                               # 0 stay, 1 / 2 step, -1 - u from bg; bg: src state + 10
    for t in range(T):
        em_ = np.where(isb, E[t, 0] - bg[t] - blank_cost, E[t, cols] - bg[t])
        prev = sc.copy()
        best = prev[:S].copy(); b = np.zeros(S + 1, np.int32)
        s1 = np.full(S, NEG); s1[1:] = prev[:S - 1]; s1[~can1] = NEG; m = s1 > best; best[m] = s1[m]; b[:S][m] = 1
        s2 = np.full(S, NEG); s2[2:] = prev[:S - 2]; s2[~can2] = NEG; m = s2 > best; best[m] = s2[m]; b[:S][m] = 2
        for ent in (ent0, ent1):
            v = prev[BG] + reward; m = v > best[ent]; best[ent[m]] = v[m]; b[ent[m]] = -1
        cand = np.concatenate([[prev[BG]], prev[ex1], prev[ex2]])
        k = int(cand.argmax()); sc[BG] = cand[k]
        b[BG] = 10 + (BG if k == 0 else ex1[k - 1] if k <= len(ex1) else ex2[k - 1 - len(ex1)])
        sc[:S] = best + em_; bp[t] = b
    s = int(np.argmax(np.concatenate([sc[ex1], sc[ex2], [sc[BG]]])))
    s = BG if s == 2 * len(ex1) else (ex1[s] if s < len(ex1) else ex2[s - len(ex1)])
    path = np.zeros(T, np.int32)
    for t in range(T - 1, -1, -1):
        path[t] = s
        if t == 0: break
        m = bp[t, s]
        if s == BG: s = m - 10
        elif m == 1: s -= 1
        elif m == 2: s -= 2
        elif m == -1: s = BG
    unit_of = np.searchsorted(uo, np.minimum(path, S - 1), side='right') - 1
    hits = []; t = 0
    while t < T:
        if path[t] == BG: t += 1; continue
        u = unit_of[t]; a = t; t += 1
        while t < T and path[t] != BG and unit_of[t] == u and not (path[t] <= uo[u] + 1 < path[t - 1]): t += 1
        seg = path[a:t]
        fit = float(np.mean([(E[a + i, 0] if isb[st] else E[a + i, cols[st]]) - bg[a + i] for i, st in enumerate(seg)]))
        on = []
        for st in tokst[u]:
            w = np.nonzero(seg == st)[0]; on.append(round((f0 + a + int(w[0])) / FPS, 2) if len(w) else None)
        if fit >= min_fit and None not in on:
            hits.append((int(u), round((f0 + a) / FPS, 2), round((f0 + t) / FPS, 2), round(fit, 3), on))
    return hits

def spot_multi(ems, units, t0=0.0, t1=None, merge=1.0, **kw):
    """ems: {speed: emissions}. Hits from every speed, in seconds of the original audio; a hit
    found at several speeds within `merge` s is kept once (the best fit). -> hits sorted by time"""
    allh = []
    for sp, em in ems.items():
        for u, a, b, f, on in spot(em, units, t0 / sp, None if t1 is None else t1 / sp, **kw):
            allh.append((u, round(a * sp, 2), round(b * sp, 2), f, [round(x * sp, 2) for x in on], sp))
    allh.sort(key=lambda h: h[4][0]); out = []
    for h in allh:
        if out and out[-1][0] == h[0] and abs(h[4][0] - out[-1][4][0]) <= merge:
            if h[3] > out[-1][3]: out[-1] = h
        else: out.append(h)
    return out
