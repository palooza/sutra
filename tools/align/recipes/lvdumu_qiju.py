"""Two structural fixes the batch pass (realign.py) pointed at.
usage: python3 tools/align/recipes/lvdumu_qiju.py <cache root>   (cache root holds <id>/ folders)

綠度母 (data/lvdumu): the three 祈請 end at 14.5 s. From 17 s the mantra is sung once slowly
before the fast rounds; the old captions stretched the last 祈請 line over it. That slow round is
now round 1 of the chant (68 rounds instead of 67).

蓮師七句 (data/lianshi-qiju) 蓮師心咒 after the 七句: 8 rounds, not 9. loop() counts 8 at every
penalty and a ninth round only fits into the silence at the end."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from falign import *
import emit
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
CACHE = sys.argv[1]; LEAD = 0.3; TEMPOS = (0.8, 1.0, 1.5)

def load(pid):
    D = os.path.join(ROOT, 'data', pid); aud = os.path.join(D, 'audio.mp3')
    return D, json.load(open(os.path.join(D, 'manifest.json'))), {sp: emit.cached(aud, sp, os.path.join(CACHE, pid)) for sp in TEMPOS}, emit.load16k(aud)

def fit(ems, wav, units, a, b):
    e, s, en = linear(len(units)); res = fill_doubt(align_multi(ems, units, e, s, en, a, b), wav)
    print('  check by ear:', [(round(t, 1), c) for t, c in doubts(res, units)]); return res

# --- 綠度母 ---
D, m, ems, wav = load('lvdumu'); q, x = m['sections'][0], m['sections'][1]
print('lvdumu')
if len(x['cuts']) == 67:
    lines = [l + '\n' for l in q['text'].split('\n')]
    rq = fit(ems, wav, [Unit(l) for l in lines], 0.0, 15.5)
    q['timing'] = flat_times(rq); B = 16.0; old_start = x['start']
    r1 = fit(ems, wav, [Unit(x['text'] + ' ', say='ong da lie du da lie du lie suo ha')], B, old_start)
    q['end'] = B; x['start'] = B
    x['cuts'] = [B] + [round(c, 2) for c in x['cuts']]; x['timing'] = [r1[0][2]] + x['timing']
    x['loopStart'] = round(r1[0][2][0] - LEAD, 2); x['count'] = 68
    assert len(q['timing']) == caption_count(q['text']) and len(x['timing'][0]) == caption_count(x['text'])
    json.dump(m, open(os.path.join(D, 'manifest.json'), 'w'), ensure_ascii=False)
    print('  祈請 ends', q['timing'][-1], '| slow round', x['timing'][0], '| rounds', len(x['cuts']))

# --- 蓮師七句: 蓮師心咒 × 8 ---
D, m, ems, wav = load('lianshi-qiju'); s = [z for z in m['sections'] if z['id'] == 'xin1'][0]
print('lianshi-qiju xin1')
N = 8; SAY = 'hong a hong ban za ge re bei ma si de hong'
res = fit(ems, wav, [Unit(s['text'] + ' ', say=SAY) for _ in range(N)], s['start'], s['end'] - 1.8)
s['timing'] = [r[2] for r in res]
s['cuts'] = [s['start']] + [round(r[2][0] - LEAD, 2) for r in res[1:]]
if 'loopStart' in s: s['loopStart'] = round(max(s['start'], res[0][2][0] - LEAD), 2)
s['count'] = N
json.dump(m, open(os.path.join(D, 'manifest.json'), 'w'), ensure_ascii=False)
print('  cuts', s['cuts'], s.get('count'), s['label'])
