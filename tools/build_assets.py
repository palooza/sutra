#!/usr/bin/env python3
"""Write assets.json: a content hash for every large static file (audio, images, diagrams, sounds, icons).

The service worker keeps these files in a 'media' cache that survives app updates and downloads a file
again only when its hash here changes. Run after adding or changing any of them:

    python3 tools/build_assets.py

CI (.github/workflows/assets.yml) fails when assets.json is out of date.
"""
import hashlib, json, pathlib, sys

ROOT = pathlib.Path(__file__).resolve().parent.parent
GLOBS = ['data/*/*.mp3', 'img/thangka/*.jpg', 'img/syl/*.png', 'img/viz/*.jpg', 'sounds/*.mp3', 'icons/*.png']


def build():
    out = {}
    for g in GLOBS:
        for p in ROOT.glob(g):
            out[p.relative_to(ROOT).as_posix()] = hashlib.sha256(p.read_bytes()).hexdigest()[:12]
    return dict(sorted(out.items()))


if __name__ == '__main__':
    text = json.dumps(build(), indent=0, ensure_ascii=False) + '\n'
    f = ROOT / 'assets.json'
    if '--check' in sys.argv:
        if not f.exists() or f.read_text() != text:
            sys.exit('assets.json is out of date: run python3 tools/build_assets.py')
    else:
        f.write_text(text)
