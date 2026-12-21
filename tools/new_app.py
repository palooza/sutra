#!/usr/bin/env python3
"""Make a new app from this one's shared code (engine.txt), or bring an app's shared code up to date.

    python3 tools/new_app.py ../my-app --id myapp --name 我的持誦 [--tagline …] [--icon picture.png]
    python3 tools/new_app.py ../my-app --update

A new app starts with one short sample practice, plain icons and no recordings; 藏曆, 共修 and 雲端同步 are off.
--update replaces only the shared files, rebuilds the generated ones and gives the app a new version number.
Needs Pillow (icons), and opencc-python-reimplemented for the 简 map (without it the map is not rebuilt; see the message).
"""
import argparse, datetime, json, pathlib, re, shutil, subprocess, sys
import appconfig

ROOT = pathlib.Path(__file__).resolve().parent.parent
SAMPLE = {'id': 'sample', 'title': '四弘誓願', 'subtitle': '範例', 'kind': 'text', 'sections': [
    {'id': 's1', 'kind': 'prayer', 'label': '四弘誓願', 'text': '眾生無邊誓願度，煩惱無盡誓願斷，\n法門無量誓願學，佛道無上誓願成。', 'count': 1}]}


def engine_files():
    for line in (ROOT / 'engine.txt').read_text(encoding='utf-8').splitlines():
        if not line or line.startswith('#'): continue
        found = [p for p in ROOT.glob(line) if p.is_file()]
        if not found: sys.exit(f'engine.txt: nothing matches {line}')
        yield from found


def version(root):
    f = root / 'version.js'
    return re.search(r"APP_VERSION = '([^']+)'", f.read_text(encoding='utf-8'))[1] if f.exists() else ''


def write(p, text):
    p.parent.mkdir(parents=True, exist_ok=True); p.write_text(text, encoding='utf-8')


def copy_engine(dest):
    for p in engine_files():
        q = dest / p.relative_to(ROOT); q.parent.mkdir(parents=True, exist_ok=True); shutil.copy2(p, q)


def set_version(dest):
    today, old = datetime.date.today().strftime('%Y.%m.%d'), version(dest)
    n = int(old.rsplit('.', 1)[1]) + 1 if old.startswith(today + '.') else 1
    text = (ROOT / 'version.js').read_text(encoding='utf-8')
    write(dest / 'version.js', re.sub(r"APP_VERSION = '[^']+'", f"APP_VERSION = '{today}.{n}'", text))


def rebuild(dest):
    run = lambda *a: subprocess.run([sys.executable, *a], cwd=dest, check=True)
    run('tools/build_app.py')
    run('tools/build_assets.py')
    try: import opencc
    except ImportError: print('note: 简 map not rebuilt. Run: pip install opencc-python-reimplemented && python3 tools/build_t2s.py')
    else: run('tools/build_t2s.py')


def icons(dest, src, col):
    from PIL import Image, ImageDraw
    (dest / 'icons').mkdir(exist_ok=True)
    if src:
        im = Image.open(src).convert('RGBA'); s = min(im.size); x, y = (im.width - s) // 2, (im.height - s) // 2
        im = im.crop((x, y, x + s, y + s)).resize((1024, 1024), Image.LANCZOS)
    else:  # a plain ring until the app has its own icon
        im = Image.new('RGBA', (1024, 1024), col['bg'])
        ImageDraw.Draw(im).ellipse((252, 252, 772, 772), outline=col['gold'], width=56)
    base = Image.new('RGBA', im.size, col['bg']); base.alpha_composite(im)
    safe = Image.new('RGBA', im.size, col['bg'])  # maskable: Android crops the edges, so the picture is smaller
    safe.alpha_composite(im.resize((820, 820), Image.LANCZOS), (102, 102))
    for f, size, pic in (('icon-192', 192, base), ('icon-512', 512, base), ('apple-touch-icon', 180, base), ('maskable-512', 512, safe)):
        pic.convert('RGB').resize((size, size), Image.LANCZOS).save(dest / 'icons' / f'{f}.png', optimize=True)


def create(dest, a):
    if not re.fullmatch(r'[a-z][a-z0-9-]{1,30}', a.id): sys.exit('--id: lower-case letters, digits and -, starting with a letter')
    if a.id == appconfig.load(ROOT)['id']: sys.exit('--id is taken by this app')
    if dest.exists() and any(p.name != '.git' for p in dest.iterdir()): sys.exit(f'{dest} is not empty (use --update for an existing app)')
    dest.mkdir(parents=True, exist_ok=True)
    copy_engine(dest)
    cfg = {'id': a.id, 'store': a.id + ':', 'cache': a.id + ':', 'name': a.name, 'nameEn': a.name_en, 'tagline': a.tagline,
           'description': f'{a.name}：{a.tagline}', 'about': '聽錄音跟著念，字幕逐字上色；只有文字的內容可以引導閱讀並計數。',
           'home': '聽錄音跟著念，字幕逐字上色；只有文字的內容可以引導閱讀並計數。可以離線使用，並可加入手機主畫面。', 'homeEn': '',
           'contact': {'label': '', 'url': ''}, 'privacyUpdated': datetime.date.today().isoformat(), 'googleVerification': '',
           'colors': appconfig.load(ROOT)['colors'], 'tabs': ['fav', 'all', 'seq', 'cnt'], 'syncServer': '', 'cloud': False,
           'cats': [], 'editorGroups': [], 'sitImages': []}
    write(dest / 'app.config.js', appconfig.dump(cfg, (ROOT / 'app.config.js').read_text(encoding='utf-8')))
    entry = {k: SAMPLE[k] for k in ('id', 'title', 'subtitle', 'kind')}
    write(dest / 'practices.json', '[\n  ' + json.dumps({**entry, 'files': ['manifest.json']}, ensure_ascii=False) + '\n]\n')
    write(dest / 'data/sample/manifest.json', json.dumps(SAMPLE, ensure_ascii=False) + '\n')
    write(dest / 'rituals.json', '[]\n')
    write(dest / 'notes.json', '{"about": "", "practices": {}}\n')
    write(dest / 'img/thangka.json', '{}\n')
    write(dest / 'tools/readings.json', '[]\n')
    for f in ('thangka_sources', 'thangka_heads'): write(dest / f'tools/{f}.json', '{}\n')
    write(dest / 'README.md', f'# {a.name}\n\n{a.tagline}\n\n> Developers: see [TEMPLATE.md](TEMPLATE.md) and [DEVELOPER.md](DEVELOPER.md).\n')
    shutil.copy2(ROOT / 't2s.js', dest / 't2s.js')
    icons(dest, a.icon, cfg['colors'])
    set_version(dest); rebuild(dest)
    print(f'\n{a.name} is ready in {dest}. Try it:  cd {dest} && python3 -m http.server 8000')


def update(dest):
    if not (dest / 'app.config.js').exists(): sys.exit(f'{dest} is not an app (no app.config.js)')
    if dest == ROOT: sys.exit('this is the app the shared code comes from')
    if (dest / '.git').exists():
        if subprocess.run(['git', 'status', '--porcelain'], cwd=dest, capture_output=True, text=True, check=True).stdout.strip():
            sys.exit(f'{dest} has uncommitted changes: commit them first, so the update can be reviewed on its own')
    copy_engine(dest); set_version(dest); rebuild(dest)
    print(f'\nShared code updated from {version(ROOT)}. Look over the changes with git diff, test, then commit.')


if __name__ == '__main__':
    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    ap.add_argument('dest', type=lambda s: pathlib.Path(s).expanduser().resolve())
    ap.add_argument('--update', action='store_true')
    ap.add_argument('--id'); ap.add_argument('--name'); ap.add_argument('--name-en', default='')
    ap.add_argument('--tagline', default='持誦練習'); ap.add_argument('--icon', type=pathlib.Path)
    a = ap.parse_args()
    if a.update: update(a.dest)
    elif a.id and a.name: create(a.dest, a)
    else: ap.error('a new app needs --id and --name (or use --update)')
