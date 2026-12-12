"""Correct the wording of a chant whose round count is right, and re-time every round.
The cuts stay; each round is aligned again with the new text inside its own cut (multi-tempo).
usage: python3 tools/align/recipes/retext.py <cache root> [id ...]"""
import sys, os, json
import numpy as np
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from falign import *
import emit
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
# id: (section, text as sung, sound per caption token)
FIX = {
    # the teacher sings the Chinese reading 嚩日囉 馱都 鑁 (fu ri la tuo du wan), not 班雜 達都
    'dari': ('xin', '嗡 縛日拉 馱都 旺', 'ong fu ri la tuo du wan'),
    # the ending is sung 娑婆訶 (so ba ha), three syllables, not 梭哈
    'dizang': ('xin', '嗡 巴拉末林陀寧 娑婆訶', 'ong ba la mo ring don yong so ba ha'),
}
LEAD = 0.3
for pid in (sys.argv[2:] or FIX):
    sid, text, say = FIX[pid]
    D = os.path.join(ROOT, 'data', pid); m = json.load(open(os.path.join(D, 'manifest.json')))
    s = [x for x in m['sections'] if x['id'] == sid][0]; aud = os.path.join(D, m['files'][s['file']])
    ems = {sp: emit.cached(aud, sp, os.path.join(sys.argv[1], pid)) for sp in (0.8, 1.0, 1.5)}; wav = emit.load16k(aud)
    c = s['cuts'] + [s['end']]; unit = [Unit(text + ' ', say=say)]; e, st, en = linear(1); T = []; weak = []
    for i in range(len(c) - 1):                      # one round at a time, inside its own cut
        r = align_multi(ems, unit, e, st, en, max(c[i] - 0.1, 0), c[i + 1] + 0.2)[0]
        T.append(r[2]); weak.append(min(np.diff(r[2])) < 0.1 or 2 in r[4] or r[2][0] < c[i])
    # rounds the model could not read take the usual shape of the readable ones, from their cut
    shape = np.median([np.array(t) - c[i] for i, t in enumerate(T) if not weak[i]], axis=0)
    for i in range(len(T)):
        if weak[i]: T[i] = [round(float(c[i] + x), 3) for x in shape]
    s['text'] = text; s['timing'] = T; s['loopStart'] = round(max(T[0][0] - LEAD, s['start']), 2)
    assert all(len(t) == caption_count(text) for t in T) and all(c[i] <= T[i][0] and T[i][-1] < c[i + 1] for i in range(len(T)))
    json.dump(m, open(os.path.join(D, 'manifest.json'), 'w'), ensure_ascii=False)
    print(pid, 'rounds placed by the usual shape:', [i + 1 for i, w in enumerate(weak) if w], 'shape', np.round(shape, 2).tolist())
    for t in T: print('  ', t)
