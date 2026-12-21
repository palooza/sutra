#!/usr/bin/env python3
"""Write everything that repeats app.config.js: the marked parts of index.html, manifest.webmanifest, home.html and privacy.html.

    python3 tools/build_app.py           after changing app.config.js or tools/templates/
    python3 tools/build_app.py --check   fails when a file is out of date (used by CI)

index.html stays the file to edit; only the parts between <!--app:x--> and <!--/app:x--> are replaced.
home.html and privacy.html are written whole from tools/templates/.
"""
import json, pathlib, re, sys
import appconfig

ROOT = pathlib.Path(__file__).resolve().parent.parent
TABS = ['fav', 'all', 'seq', 'cal', 'cnt']


esc = lambda s: s.replace('&', '&amp;').replace('<', '&lt;').replace('>', '&gt;').replace('"', '&quot;')


def check(c):
    errs = [f'missing "{k}"' for k in ('id', 'store', 'cache', 'name', 'tagline', 'description', 'about', 'contact', 'colors', 'tabs', 'syncServer', 'cloud', 'cats', 'editorGroups', 'sitImages') if k not in c]
    if not errs:
        if not c['store']: errs.append('"store" is empty')
        if 'all' not in c['tabs'] or set(c['tabs']) - set(TABS): errs.append(f'"tabs" must include "all" and only use {TABS}')
        if c['cloud'] and not c['syncServer']: errs.append('"cloud" needs a "syncServer"')
        for k, v in c['colors'].items():
            if not re.fullmatch(r'#[0-9a-fA-F]{6}', v): errs.append(f'colour {k}: {v}')
        for k in ('bg', 'glow', 'line', 'gold', 'gold2'):
            if k not in c['colors']: errs.append(f'missing colour "{k}"')
        art = json.loads((ROOT / 'img/thangka.json').read_text(encoding='utf-8'))
        errs += [f'sitImages: no image "{k}"' for k in c['sitImages'] if k not in art]
    if errs: sys.exit('app.config.js: ' + '; '.join(errs))


def fill(t, c):
    """{{a.b}} -> escaped value; {{#a}}…{{/a}} kept when a is set, {{^a}}…{{/a}} when it is not."""
    def get(path):
        v = c
        for p in path.split('.'): v = v.get(p, '') if isinstance(v, dict) else ''
        return v
    sec = re.compile(r'\{\{([#^])([\w.]+)\}\}(.*?)\{\{/\2\}\}', re.S)
    while sec.search(t): t = sec.sub(lambda m: m[3] if bool(get(m[2])) == (m[1] == '#') else '', t)
    return re.sub(r'\{\{([\w.]+)\}\}', lambda m: esc(str(get(m[1]))), t)


HEAD = '''
{{#googleVerification}}<meta name="google-site-verification" content="{{googleVerification}}" />
{{/googleVerification}}<meta name="viewport" content="width=device-width,initial-scale=1,viewport-fit=cover">
<title>{{name}}</title>
<meta name="theme-color" content="{{colors.bg}}">
<meta name="apple-mobile-web-app-capable" content="yes">
<meta name="apple-mobile-web-app-status-bar-style" content="black-translucent">
<meta name="apple-mobile-web-app-title" content="{{name}}">
<link rel="manifest" href="manifest.webmanifest">
<link rel="apple-touch-icon" href="icons/apple-touch-icon.png">
<link rel="icon" href="icons/icon-192.png">
'''


def outputs(c):
    page = (ROOT / 'index.html').read_text(encoding='utf-8')
    parts = {'head': fill(HEAD, c), **{k: esc(c[k]) for k in ('name', 'tagline', 'about')}}
    for k, v in parts.items():
        page, n = re.subn(rf'(<!--app:{k}-->).*?(<!--/app:{k}-->)', lambda m: m[1] + v + m[2], page, flags=re.S)
        if n != 1: sys.exit(f'index.html: expected one <!--app:{k}--> part, found {n}')
    col = c['colors']
    page, n = re.subn(r'(:root\{[^}]*?)--bg:#\w+', lambda m: f"{m[1]}--bg:{col['bg']}", page, count=1)
    for k in ('gold', 'gold2', 'line', 'glow'): page, n = re.subn(rf'--{k}:#\w+', f'--{k}:{col[k]}', page, count=1)
    icon = lambda f, s, **x: {'src': f'icons/{f}', 'sizes': f'{s}x{s}', 'type': 'image/png', **x}
    web = {'name': c['name'], 'short_name': c.get('shortName') or c['name'], 'description': c['description'], 'lang': 'zh-Hant', 'start_url': './', 'scope': './',
           'display': 'standalone', 'background_color': col['bg'], 'theme_color': col['bg'],
           'icons': [icon('icon-192.png', 192), icon('icon-512.png', 512), icon('maskable-512.png', 512, purpose='maskable')]}
    tpl = lambda f: fill((ROOT / 'tools/templates' / f).read_text(encoding='utf-8'), c)
    return {'index.html': page, 'manifest.webmanifest': re.sub(r'\{\s+("src".*?)\s+\}', lambda m: '{' + re.sub(r'\s*\n\s*', ' ', m[1]) + '}', json.dumps(web, ensure_ascii=False, indent=2), flags=re.S) + '\n',
            'home.html': tpl('home.html'), 'privacy.html': tpl('privacy.html')}


if __name__ == '__main__':
    cfg = appconfig.load(ROOT); check(cfg)
    stale = []
    for f, text in outputs(cfg).items():
        p = ROOT / f
        if p.exists() and p.read_text(encoding='utf-8') == text: continue
        stale.append(f)
        if '--check' not in sys.argv: p.write_text(text, encoding='utf-8')
    if stale and '--check' in sys.argv: sys.exit(f"out of date: {', '.join(stale)}. Run python3 tools/build_app.py")
    print('wrote ' + ', '.join(stale) if stale else 'up to date')
