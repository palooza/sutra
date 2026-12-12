"""蓮師七句 (data/lianshi-qiju): 除病魔 is in the recording. 「病魔退 人鬼緣障 薩瓦 撅撅 衛衛」 is recited
three times at 361-372 s, after the last slow 蓮師心咒 rounds; it had been inside the 蓮師心咒 × 108
section while a text-only 除病魔 block followed. The text-only 讓養康 嗡啊吽 block is dropped: it is
not recited here (the recording goes straight on to 龍王法, which has its own 三字總持咒).
usage: python3 tools/align/recipes/lianshi_qiju_bingmo.py <cache root>"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from falign import *
import emit
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
D = os.path.join(ROOT, 'data', 'lianshi-qiju'); AUD = os.path.join(D, 'audio.mp3')
m = json.load(open(os.path.join(D, 'manifest.json'))); S = {s['id']: s for s in m['sections']}
ems = {sp: emit.cached(AUD, sp, os.path.join(sys.argv[1], 'lianshi-qiju')) for sp in (0.8, 1.0, 1.5)}; wav = emit.load16k(AUD)
LINE = '病魔退 人鬼緣障 薩瓦 撅撅 衛衛'; A = 360.0
units = [Unit(LINE + '\n') for _ in range(3)]; e, st, en = linear(3)
res = fill_doubt(align_multi(ems, units, e, st, en, A, m['dur']), wav)
B = round(res[0][2][0] - 0.4, 2)
x = S['xin2']; keep = [i for i, c in enumerate(x['cuts']) if c < B - 0.5]
x['cuts'] = [x['cuts'][i] for i in keep]; x['timing'] = [x['timing'][i] for i in keep]; x['end'] = B
t1 = {'id': 't1', 'kind': 'prayer', 'label': '除病魔 × 3', 'text': '\n'.join([LINE] * 3), 'start': B, 'end': m['dur'],
      'timing': flat_times(res), 'file': x['file']}
assert len(t1['timing']) == caption_count(t1['text'])
m['sections'] = [t1 if s['id'] == 't1' else s for s in m['sections'] if s['id'] != 't2']
json.dump(m, open(os.path.join(D, 'manifest.json'), 'w'), ensure_ascii=False)
print('除病魔 from', B, [r[2] for r in res], '| 蓮師心咒 cuts kept', len(keep), 'last', x['cuts'][-3:])
print('check by ear:', [(round(t, 1), c) for t, c in doubts(res, units)])
