"""蓮師心咒 (data/lianshi): slow sung mantra, 14 rounds of about 10 s.
The old cuts sat in the middle of the mantra (at 貝瑪／悉地), so every caption ran ahead.
usage: python3 tools/align/recipes/lianshi.py [cache_dir]"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from falign import *
import emit
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
D = os.path.join(ROOT, 'data', 'lianshi'); AUD = os.path.join(D, 'audio.mp3')
CACHE = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
ems = {sp: emit.cached(AUD, sp, CACHE) for sp in (0.8, 1.0, 1.5)}
wav = emit.load16k(AUD)
m = json.load(open(os.path.join(D, 'manifest.json'))); s = [x for x in m['sections'] if x['id'] == 'xin'][0]
SAY = 'ong a hong ban za gu lu bei ma si di hong'
N = len(s['cuts'])                              # 14: loop() and looptpl.chant() both agree
units = [Unit(s['text'] + ' ', say=SAY) for _ in range(N)]
e, st, en = linear(N)
res = fill_doubt(align_multi(ems, units, e, st, en, s['start'], s['end']), wav)
LEAD = 0.3
s['timing'] = [r[2] for r in res]
s['cuts'] = [s['start']] + [round(r[2][0] - LEAD, 2) for r in res[1:]]
s['loopStart'] = round(res[0][2][0] - LEAD, 2)
assert all(len(t) == caption_count(s['text']) for t in s['timing'])
json.dump(m, open(os.path.join(D, 'manifest.json'), 'w'), ensure_ascii=False)
print(s['cuts'], s['loopStart']); print('check by ear:', [(round(t, 1), c) for t, c in doubts(res, units)])
