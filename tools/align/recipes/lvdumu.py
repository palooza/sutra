"""綠度母心咒 (data/lvdumu): the mantra is sung, one round per breath (about 8.7 s, ~0.7 s a
syllable): 18 rounds. The old cuts (67, then 68) had four "rounds" inside each real one, found
by a period finder that locked onto the pulse of the tune, so the captions ran four times too fast.
Check that settles it: the greedy letters (ong da le du da le du le su ha) appear once per breath
at every tempo, and loop() counts 18.
usage: python3 tools/align/recipes/lvdumu.py [cache_dir]"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from falign import *
import emit
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
D = os.path.join(ROOT, 'data', 'lvdumu'); AUD = os.path.join(D, 'audio.mp3')
CACHE = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
ems = {sp: emit.cached(AUD, sp, CACHE) for sp in (0.8, 1.0, 1.5)}
wav = emit.load16k(AUD)
m = json.load(open(os.path.join(D, 'manifest.json'))); s = [x for x in m['sections'] if x['id'] == 'xin'][0]
SAY = 'ong da le du da le du le su ha'
one = [Unit(s['text'] + ' ', say=SAY)]
print('loop count:', {sp: count_rounds(ems[sp], one, s['start'] / sp, s['end'] / sp)[::2] for sp in ems})
N = 18
units = [Unit(s['text'] + ' ', say=SAY) for _ in range(N)]
e, st, en = linear(N)
res = fill_doubt(align_multi(ems, units, e, st, en, s['start'], s['end']), wav)
LEAD = 0.3
def steady(t, tol=0.3):
    """the tune keeps an even pulse: a syllable more than `tol` off the round's own line is put on it"""
    i = np.arange(len(t)); step = float(np.median(np.diff(t))); off = float(np.median(np.array(t) - i * step))
    return [round(off + k * step, 3) if abs(x - (off + k * step)) > tol else x for k, x in enumerate(t)]
s['timing'] = [steady(r[2]) for r in res]
s['cuts'] = [s['start']] + [round(r[2][0] - LEAD, 2) for r in res[1:]]
s['loopStart'] = round(res[0][2][0] - LEAD, 2); s['count'] = N
assert all(len(t) == caption_count(s['text']) for t in s['timing'])
json.dump(m, open(os.path.join(D, 'manifest.json'), 'w'), ensure_ascii=False)
print(s['cuts'], s['loopStart'])
for t in s['timing']: print(t)
print('check by ear:', [(round(t, 1), c) for t, c in doubts(res, units)])
