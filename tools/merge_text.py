"""Fill in the parts of a recorded practice that have no audio, from its full ritual text.
Usage: python3 tools/merge_text.py <practice id> <ritual .txt>
Every block of the .txt whose label matches a recorded section (same label, ignoring "× N") keeps the
recording; every other block is inserted at its place as a text-only section (no "file"). The player
pauses at each run of text-only sections and opens it in the reader. Safe to re-run."""
import json, os, re, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(root, 'tools'))
pid, txt = sys.argv[1], sys.argv[2]
from build_reading import parse
blocks = parse(txt)
path = os.path.join(root, 'data', pid, 'manifest.json')
m = json.load(open(path, encoding='utf-8'))
norm = lambda s: re.sub(r'\s*[×x]\s*\d+\s*$', '', s).strip()
rec = [s for s in m['sections'] if s.get('file')]
byl = {norm(s['label']): s for s in rec}
out, used, n = [], set(), 0
for b in blocks:
    a = byl.get(norm(b['label'])) if b['kind'] != 'note' else None
    if a and a['id'] not in used: out.append(a); used.add(a['id']); continue
    n += 1; out.append({'id': f't{n}', 'kind': b['kind'], 'label': b['label'], 'text': b['text'], 'count': b['count']})
missing = [s['label'] for s in rec if s['id'] not in used]
if missing: sys.exit(f'recorded sections not found in the text: {missing}')
m['sections'] = out
json.dump(m, open(path, 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
print(pid, len(rec), 'recorded +', n, 'text-only sections')
