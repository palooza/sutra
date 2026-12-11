#!/usr/bin/env python3
"""Usage: python3 fetch_thangka.py [dest]
Download thangka sources listed in tools/thangka_sources.json into a scratch folder (default /tmp/thangka_src)."""
import json, os, sys, time, urllib.parse, urllib.request
dest = sys.argv[1] if len(sys.argv) > 1 else os.path.expanduser('~/mantra_paw/thangka_src')
src = json.load(open(os.path.join(os.path.dirname(__file__), 'thangka_sources.json')))
os.makedirs(dest, exist_ok=True)
UA = {'User-Agent': 'sutra-pwa-image-fetch/1.0 (https://github.com/palooza/sutra)'}
for key, s in src.items():
    out = f'{dest}/{key}.jpg'
    if os.path.exists(out): continue
    if 'npm' in s:
        n = s['npm']; url = f'https://iiifod.npm.gov.tw/iiif/2/{n[:3]}%2F{n}/full/1280,/0/default.jpg'
    else:
        url = 'https://commons.wikimedia.org/wiki/Special:FilePath/' + urllib.parse.quote(s['commons']) + '?width=1280'
    for wait in (0, 30, 90):
        time.sleep(wait)
        try:
            data = urllib.request.urlopen(urllib.request.Request(url, headers=UA), timeout=90).read()
            open(out, 'wb').write(data); print('ok', key, len(data)); break
        except Exception as e:
            if getattr(e, 'code', 0) == 429 and wait < 90: print('  限流，稍等再試…', key); continue
            print('FAIL', key, e, '\n   請手動存檔為', out, '\n  ', s['url']); break
    time.sleep(5)
