"""超度・懺悔 (data/chaodu-chanhui): slow sung verse × 3, sung litany, fast 皈依咒.
usage: python3 tools/align/recipes/chaodu_chanhui.py [cache_dir]
Text was taken down from the recording: Whisper for the outline, then every doubtful word
decided by scoring the candidate lines against the audio (chain() alternatives)."""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
import numpy as np
from falign import *
import emit
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
D = os.path.join(ROOT, 'data', 'chaodu-chanhui'); AUD = os.path.join(D, 'audio.mp3')
CACHE = sys.argv[1] if len(sys.argv) > 1 else '/tmp'
U = Unit
wav = emit.load16k(AUD)
slow = {sp: emit.cached(AUD, sp, CACHE) for sp in (0.8, 1.0, 1.5, 2.0)}   # sung: mostly read better sped up
fast = {sp: emit.cached(AUD, sp, CACHE) for sp in (0.6, 0.8, 1.0)}     # rapid recitation: read slowed down
report = []

def run(ems, stages, a, b, ref=1.0):
    units, e, s, en = chain(stages)
    res = fill_doubt(align_multi(ems, units, e, s, en, a, b, ref=ref), wav)
    report.extend(doubts(res, units))
    return units, res

def text_of(units, res, sep):
    return ''.join(units[r[0]].text + sep(k) for k, r in enumerate(res))

# 1. 懺悔偈, sung three times; the last line differs each time
V = ['往昔所造諸惡業', '皆由無始貪嗔癡', '從身語意之所生']
GA = {'惡': 'ga'}        # sung with a hard onset; as 'e' the model cannot find it
L4 = ['一切我今皆懺悔', '一切我今求懺悔', '今對佛前求懺悔', '今在佛前求懺悔', '一切罪障皆懺悔', '一切罪障求懺悔',
      '一切罪根皆懺悔', '一切罪根求懺悔']
st = []
for p in range(3): st += [[U(v, read=GA)] for v in V] + [[U(x) for x in L4]]
u1, r1 = run(slow, st, 0, 340)
t1 = text_of(u1, r1, lambda k: '。' if k % 4 == 3 else '，')

# 2. spoken invitation, then 懺悔 lines answered by the 聖號
SJ = '南無本師釋迦牟尼佛'
st = [[U('所有的有緣眾生')], [U('來和我一起')], [U('在本師釋迦牟尼佛面前求懺悔')]]
for k in range(3): st += [[U('弟子求懺悔'), U('一心求懺悔')], [U(SJ)], [U('懺悔三世罪')], [U(SJ)]]
u2, r2 = run(slow, st, 344.5, 478)
t2 = text_of(u2, r2, lambda k: '，' if k < 2 else '。' if k == 2 or k % 2 == 0 else '，')

DZ = '大願地藏王菩薩'
st = []
for k in range(3): st += [[U('弟子代眾生求懺悔')], [U('南無' + DZ), U(DZ)], [U('懺悔三世罪')], [U('南無' + DZ)]]
u3, r3 = run(slow, st, 478, 606)
t3 = text_of(u3, r3, lambda k: '。' if k % 2 else '，')

# 3. 皈依咒, recited fast: rounds counted by the loop itself
G = [U('喇嘛拉 嘉森切奧 ', say='la ma la kyab su chi o'), U('桑傑拉 嘉森切奧 ', say='sang gye la kyab su chi o'),
     U('秋拉 嘉森切奧 ', say='cho la kyab su chi o'), U('給敦拉 嘉森切奧 ', say='gen dun la kyab su chi o')]
rounds, pen, got = count_rounds(fast[0.8], G, 617.6 / 0.8, 631.9 / 0.8); print('皈依咒 rounds', rounds, got)
e, s, en = loop(4)
r4 = fill_doubt(align_multi(fast, G, e, s, en, 617.6, 631.9, ref=0.8, blank_pen=pen, tol=0.15), wav)
weak4 = sum(1 for r in r4 for d in r[4] if d); n4 = sum(len(r[4]) for r in r4)
uo = [U('嗡啊吽', say='om a hum')]; e, s, en = linear(1)
r5 = align_multi(fast, uo, e, s, en, 631.6, 634.2, ref=1.0)
# 608-618 s: recited without caption (Hoshun, 2026-12-12); dots keep the caption moving
PRE = [[-1, 608.3, [608.3, 610.6, 613.0, 615.5], [1, 1, 1, 1], [0, 0, 0, 0]]]
t4 = '⋯⋯ ⋯⋯ ' + ''.join(G[r[0]].text for r in r4).strip() + '。嗡啊吽'

def sec(id, label, text, start, end, res):
    T = flat_times(res); assert len(T) == caption_count(text), (id, len(T), caption_count(text))
    assert all(b >= a for a, b in zip(T, T[1:])), id
    return {'id': id, 'kind': 'prayer', 'label': label, 'text': text, 'start': start, 'end': end, 'timing': T, 'file': 'a'}

m = json.load(open(os.path.join(D, 'manifest.json')))
b1 = 341.0; b2 = round(r3[0][2][0] - 1.5, 2); b3 = 606.26
m['sections'] = [
    sec('chj', '懺悔偈（唱誦）× 3', t1, 0.0, b1, r1),
    sec('sj', '禮佛懺悔・釋迦牟尼佛', t2, b1, b2, r2),
    sec('dz', '禮佛懺悔・地藏王菩薩', t3, b2, b3, r3),
    sec('gy', f'皈依咒 × {rounds}', t4, b3, m['dur'], PRE + r4 + r5)]
json.dump(m, open(os.path.join(D, 'manifest.json'), 'w'), ensure_ascii=False)
for s_ in m['sections']: print(s_['label'], s_['start'], s_['end'], '\n ', s_['text'])
print('check by ear:', [(round(t, 1), c) for t, c in report])
print(f'皈依咒: {weak4} of {n4} syllables weak (recited at ~8 syllables a second)')
json.dump({'sj': r2, 'dz': r3, 'chj': r1, 'gy': r4}, open(os.path.join(CACHE, 'res.json'), 'w'))
