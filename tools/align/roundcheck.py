"""Is each chant cut one real round? For every chant section, the letters the model hears per cut
(greedy peaks) are compared with the letters of the mantra text.
  about 1.0     one whole mantra per cut
  0.5 or less   look closer: either a cut holds only part of a round (綠度母 was 0.27 with four
                cuts per sung round) or every other round is too quiet to read (金剛薩埵心咒, fine)
  1.5 or more   long sung vowels, or two rounds inside one cut
It does not use the old count as truth. For the ones that stand out, read the letters over two or
three breaths with peek() and see whether the whole mantra appears once per cut.
usage: python3 tools/align/roundcheck.py <cache root> [id ...]     (cache root holds <id>/ folders)
       python3 tools/align/roundcheck.py <cache root> --peek <id> <section> <from s> <to s>"""
import sys, os, json, glob
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
import numpy as np
from falign import tokens, VOCAB
import emit
ROOT = os.path.join(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))), 'data')
INV = {v: k for k, v in VOCAB.items()}

def peaks(em, a, b, th=0.08):
    """[(time, letter)] greedy letters between a and b seconds"""
    E = em[int(a * 50):int(b * 50), 4:]; out = []; last = -1
    for i, (k, q) in enumerate(zip(E.argmax(1), np.exp(E.max(1)))):
        if q > th and k != last: out.append((a + i / 50, INV[k + 4]))
        last = k if q > th else -1
    return out

def peek(em, a, b, gap=0.3):
    s = ''; lt = -9
    for t, c in peaks(em, a, b):
        s += (f' [{t:.1f}]' if t - lt > gap else '') + c; lt = t
    return s

if __name__ == '__main__':
    cache = sys.argv[1]
    def em_of(pid, m, s): return emit.cached(os.path.join(ROOT, pid, m['files'][s['file']]), 1.0, os.path.join(cache, pid))
    if '--peek' in sys.argv:
        pid, sid, a, b = sys.argv[3], sys.argv[4], float(sys.argv[5]), float(sys.argv[6])
        m = json.load(open(os.path.join(ROOT, pid, 'manifest.json'))); s = [x for x in m['sections'] if x['id'] == sid][0]
        print(s['text'], '| cuts:', [c for c in s.get('cuts', []) if a <= c <= b]); print(peek(em_of(pid, m, s), a, min(b, a + 60))); sys.exit()
    for mf in sorted(glob.glob(ROOT + '/*/manifest.json')):
        m = json.load(open(mf)); pid = m['id']
        if sys.argv[2:] and pid not in sys.argv[2:]: continue
        for s in m['sections']:
            if s.get('kind') != 'chant' or 'cuts' not in s or 'file' not in s: continue
            os.makedirs(os.path.join(cache, pid), exist_ok=True); em = em_of(pid, m, s)
            tk = tokens(s['text']); L = sum(len(l) for _, l in tk); c = s['cuts'] + [s['end']]; d = np.diff(c)
            r = np.median([len(peaks(em, c[i], c[i + 1])) for i in range(len(d))]) / max(L, 1)
            print(f"{pid:18s} {s['id']:6s} rounds={len(d):3d} each={np.median(d):6.2f}s syll/s={len(tk) / np.median(d):4.1f} letters/round={r:4.2f} {'<-- look' if r <= 0.5 or r >= 1.5 else ''} {'(盡力念誦) ' if s.get('free') else ''}{s['label']}")
