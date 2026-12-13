"""Build reading (text-only) practices from texts/rituals/*.txt.
Usage: python3 tools/build_reading.py <texts dir>   (writes data/<id>/manifest.json and updates practices.json)"""
import json, os, re, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/mantra_paw/texts')
ITEMS = [('longwang-shizi', 'rituals/longwang-shizi-ruliu.txt', '龍王食子甘露乳流', '閱讀・持咒計數'),
         ('longwang-tancheng', 'rituals/longwang-tancheng.txt', '龍王壇城儀軌', '閱讀・持咒計數')]
IMG = {'longwang-shizi': 'longwang', 'longwang-tancheng': 'longwang'}
def parse(path):
    secs, cur = [], None
    for line in open(path, encoding='utf-8'):
        line = line.rstrip('\n')
        m = re.match(r'#\s*(prayer|chant|note|title|source|used-in|include)\s*:?\s*(.*)$', line)
        if m:
            k, label = m.group(1), m.group(2).strip()
            if k in ('prayer', 'chant', 'note'):
                n = 1
                mm = re.search(r'\s*[×x]\s*(\d+)\s*$', label)
                if mm: n = int(mm.group(1)); label = label[:mm.start()].strip()
                elif k == 'chant': n = 3  # Hoshun: a mantra with no explicit × N is recited 3 times
                cur = {'kind': k, 'label': label or ('提示' if k == 'note' else ''), 'text': '', 'count': n}
                secs.append(cur)
            else: cur = None
            continue
        if cur is not None and line.strip():
            cur['text'] += (('\n' if cur['text'] else '') + line.strip())
    secs = [s for s in secs if 'ref.txt' not in s['text']]  # pointers to side files are not for readers
    for i, s in enumerate(secs): s['id'] = f's{i + 1}'
    # a note right after a chant that says "N遍以上" etc. stays a note; empty labels for notes become 提示
    return [s for s in secs if s['text']]
if __name__ == '__main__':
    plist = json.load(open(os.path.join(root, 'practices.json'), encoding='utf-8'))
    for pid, rel, title, sub in ITEMS:
        secs = parse(os.path.join(src, rel))
        os.makedirs(os.path.join(root, 'data', pid), exist_ok=True)
        json.dump({'id': pid, 'title': title, 'subtitle': sub, 'kind': 'text', 'sections': secs},
                  open(os.path.join(root, 'data', pid, 'manifest.json'), 'w', encoding='utf-8'), ensure_ascii=False, indent=0)
        entry = {'id': pid, 'title': title, 'subtitle': sub, 'kind': 'text', 'files': ['manifest.json'], 'img': IMG[pid]}
        at = next((i for i, p in enumerate(plist) if p['id'] == pid), None)
        if at is None: plist.append(entry)
        else: plist[at] = {**plist[at], **entry}  # keep its place and other fields (tab, cat)
        print(pid, len(secs), 'sections')
    open(os.path.join(root, 'practices.json'), 'w', encoding='utf-8').write('[\n' + ',\n'.join('  ' + json.dumps(p, ensure_ascii=False) for p in plist) + '\n]\n')
