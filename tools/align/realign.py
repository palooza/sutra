"""Re-time one practice's existing captions with forced alignment, keeping its text and counts.
usage: python3 tools/align/realign.py <practice id> <cache dir> [--write] [--tempos 0.8,1,1.5]
Prints one line per section: confidence, how far the times moved, and what the two repetition
counters say. A section is rewritten only when it really moved (median over 0.25 s or a tenth of the
characters over 0.5 s), the model is confident enough (--min, default
0.30 mean confidence) and, for a chant, the rounds come out evenly spaced. Short fast mantras
usually fail that test: there the repetition finder checks the old cuts instead."""
import sys, os, json, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from falign import *
import looptpl, emit
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
LEAD = 0.3

def split_units(text):
    """caption lines as units; a unit keeps its punctuation so token counts add up"""
    parts = [p for p in re.split(r'(?<=[，。、！？；：\n])', text) if p]
    out = []
    for p in parts:
        if caption_count(p) == 0 and out: out[-1] += p
        else: out.append(p)
    return out

def run(pid, cache, write=False, tempos=(1.0,), minconf=0.30, only=None, skip=()):
    D = os.path.join(ROOT, 'data', pid); P = os.path.join(D, 'manifest.json'); m = json.load(open(P))
    ems = {}; wavs = {}; rep = []
    for s in m['sections']:
        if 'timing' not in s or (only and s['id'] not in only) or s['id'] in skip: continue
        f = m['files'][s.get('file') or list(m['files'])[0]]; path = os.path.join(D, f)
        if f not in ems:
            ems[f] = {sp: emit.cached(path, sp, cache) for sp in tempos}; wavs[f] = emit.load16k(path)
        E = ems[f]; wav = wavs[f]; chant = s['kind'] == 'chant'
        try:
            if chant:
                N = len(s['cuts']); units = [Unit(s['text'] + ' ') for _ in range(N)]
            else:
                units = [Unit(t) for t in split_units(s['text'])]
            if any(caption_count(u.text) != len(u.tok) for u in units): raise ValueError('characters the aligner cannot read')
            e, st, en = linear(len(units))
            res = fill_doubt(align_multi(E, units, e, st, en, s['start'], s['end'], ref=1.0), wav) if len(E) > 1 else \
                [[o[0], o[1], o[2], o[3], [0 if c >= 0.2 else 1 for c in o[3]]] for o in align(E[1.0], units, e, st, en, s['start'], s['end'])[1]]
        except Exception as ex:
            rep.append((s['id'], s['label'], 'SKIP', str(ex))); continue
        conf = float(np.mean([c for r in res for c in r[3]])); weak = float(np.mean([d > 0 for r in res for d in r[4]]))
        new = [r[2] for r in res] if chant else flat_times(res)
        old = np.array(s['timing'], dtype=float).ravel() if not chant else np.array([t for r in s['timing'] for t in r], dtype=float)
        nw = np.array(new, dtype=float).ravel()
        d = np.abs(old - nw) if len(old) == len(nw) else np.array([np.nan])
        extra = ''; regular = True; agree = None
        if chant:
            try:
                c = looptpl.chant(E[1.0], s['text'], s['start'], s['end'], wav=wav)
                extra = f"finder {len(c['cuts'])} (period {c['period']}s" + (f", lead-in {c['lead_in']}" if c['lead_in'] else '') + ')'
            except Exception as ex: extra = f'finder failed: {ex}'
            else:
                if c['cuts'] and len(s['cuts']) > 1:
                    off = [min(abs(k - f) for f in c['cuts']) for k in s['cuts'][1:]]
                    agree = len(c['cuts']) == len(s['cuts']) and float(np.median(off)) < 0.6
                    extra += f", old cuts within {np.median(off):.2f}s"
            g = np.diff([t[0] for t in new])
            if len(g):
                extra += f"; round gaps {g.min():.1f}-{g.max():.1f}s (median {np.median(g):.1f})"
                regular = g.max() < 1.6 * np.median(g) and g.min() > 0.6 * np.median(g)   # all but the closing round
        moved = np.nanmedian(d) > 0.25 or np.nanpercentile(d, 90) > 0.5
        ok = conf >= minconf and regular and moved
        rep.append((s['id'], s['label'], 'NEW' if ok else 'same' if conf >= minconf and regular else 'KEPT, finder agrees' if agree else 'KEPT, CHECK', f"conf {conf:.2f} weak {weak:.0%} moved median {np.nanmedian(d):.2f}s p90 {np.nanpercentile(d, 90):.2f}s max {np.nanmax(d):.2f}s" + (f" | audited {len(s['cuts'])}, {extra}" if chant else '')))
        if ok:
            s['timing'] = new
            if chant:
                first = new[0][0]
                s['cuts'] = [s['cuts'][0]] + [round(max(t[0] - LEAD, p[-1] + 0.02), 2) for p, t in zip(new, new[1:])]
                if 'loopStart' in s: s['loopStart'] = round(max(s['cuts'][0], first - LEAD), 2)
    if write: json.dump(m, open(P, 'w'), ensure_ascii=False)
    return rep

if __name__ == '__main__':
    a = sys.argv; tempos = tuple(float(x) for x in a[a.index('--tempos') + 1].split(',')) if '--tempos' in a else (1.0,)
    only = a[a.index('--only') + 1].split(',') if '--only' in a else None
    skip = a[a.index('--skip') + 1].split(',') if '--skip' in a else []
    mc = float(a[a.index('--min') + 1]) if '--min' in a else 0.30
    for r in run(a[1], a[2], '--write' in a, tempos, mc, only, skip): print(a[1], *r, sep=' | ')
