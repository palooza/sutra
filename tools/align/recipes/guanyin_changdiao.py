"""長調 六字大明咒／嗡啊吽／啊啊啊 (data/guanyin, shared by data/liuzi-changdiao).
Every syllable is one note of about 20 s followed by a breath, so the notes are found from the
quiet gaps and one syllable is given to each: 3 x 6, then 3 x 3, then 2 x 3 notes.
The letters heard at each note start (emit greedy) were checked against this order.
usage: python3 tools/align/recipes/guanyin_changdiao.py"""
import sys, os, json
sys.path.insert(0, os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
from falign import long_notes
import emit
ROOT = os.path.dirname(os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__)))))
P = os.path.join(ROOT, 'data', 'guanyin', 'manifest.json'); P2 = os.path.join(ROOT, 'data', 'liuzi-changdiao', 'manifest.json')
m = json.load(open(P)); S = {s['id']: s for s in m['sections']}
wav = emit.load16k(os.path.join(ROOT, 'data', 'guanyin', 'audio.mp3'))
T0 = S['L6']['start']                       # the short 六字 ends here; unchanged
notes = [n for n in long_notes(wav, T0, m['dur']) if n[1] - n[0] > 5]
plan = [('L6', 6, 3), ('OAH', 3, 3), ('AAA', 3, 2)]
assert len(notes) == sum(a * b for _, a, b in plan), (len(notes), notes)
LEAD = 1.0                                  # a cycle is cut this long before its first note, inside the breath
k = 0; start = T0
for sid, per, rounds in plan:
    s = S[sid]; s['start'] = round(start, 2); s['cuts'] = []; s['timing'] = []
    for r in range(rounds):
        ns = notes[k:k + per]; k += per
        s['cuts'].append(s['start'] if r == 0 else round(ns[0][0] - LEAD, 2))
        s['timing'].append([n[0] for n in ns])
    start = notes[k][0] - LEAD if k < len(notes) else m['dur']
    s['end'] = round(start, 2)
    if 'loopStart' in s: s['loopStart'] = s['start']    # repeats wrap to the first cut
    print(sid, s['start'], s['end'], s['cuts'], s['timing'])
json.dump(m, open(P, 'w'), ensure_ascii=False)
m2 = json.load(open(P2)); a = m2['sections'][0]
for key in ('start', 'end', 'cuts', 'timing'): a[key] = S['L6'][key]
json.dump(m2, open(P2, 'w'), ensure_ascii=False, separators=(',', ':'))
