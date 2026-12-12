#!/usr/bin/env python3
"""Build img/thangka/<key>.jpg (full, trimmed, long side <= 1100 px) and <key>-h.jpg (160 px round-icon head crop)
from source scans fetched by tools/fetch_thangka.py, and write img/thangka.json (titles and credits).
tools/thangka_heads.json per image: full = trim box [x0,y0,x1,y1] as fractions of the source;
head = [cx, cy, side] with side as a fraction of the source width; tone = optional
{auto: autocontrast cutoff %, bright, contrast, sat} for faded or dark scans.
Usage: python3 tools/build_thangka.py <src_dir> [key ...]"""
import json, os, sys
from PIL import Image, ImageEnhance, ImageOps
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
src_dir, only = sys.argv[1], set(sys.argv[2:])
S = json.load(open(f'{root}/tools/thangka_sources.json'))
H = json.load(open(f'{root}/tools/thangka_heads.json'))
out = f'{root}/img/thangka'; os.makedirs(out, exist_ok=True)
def tone(im, t):
    if 'auto' in t: im = ImageOps.autocontrast(im, cutoff=t['auto'], preserve_tone=True)
    if 'bright' in t: im = ImageEnhance.Brightness(im).enhance(t['bright'])
    if 'contrast' in t: im = ImageEnhance.Contrast(im).enhance(t['contrast'])
    if 'sat' in t: im = ImageEnhance.Color(im).enhance(t['sat'])
    return im
old = json.load(open(f'{root}/img/thangka.json')) if os.path.exists(f'{root}/img/thangka.json') else {}
meta = {}
for k, s in S.items():
    meta[k] = {'name': s.get('name') or old.get(k, {}).get('name', ''), 'title': s['title'], 'credit': s['credit'], 'url': s['url']}
    if k not in H or (only and k not in only): continue
    h = H[k]; im = Image.open(f'{src_dir}/{k}.jpg').convert('RGB'); W, Hh = im.size
    x0, y0, x1, y1 = h['full']
    full = tone(im.crop((round(x0 * W), round(y0 * Hh), round(x1 * W), round(y1 * Hh))), h.get('tone', {}))
    full.thumbnail((1100, 1100), Image.LANCZOS)
    full.save(f'{out}/{k}.jpg', quality=80, optimize=True, progressive=True)
    cx, cy, sz = h['head']; side = sz * W
    head = im.crop((round(cx * W - side / 2), round(cy * Hh - side / 2), round(cx * W + side / 2), round(cy * Hh + side / 2)))
    tone(head, h.get('tone', {})).resize((160, 160), Image.LANCZOS).save(f'{out}/{k}-h.jpg', quality=82, optimize=True)
    print(k, im.size, '->', full.size, os.path.getsize(f'{out}/{k}.jpg') // 1024, 'KB')
json.dump(meta, open(f'{root}/img/thangka.json', 'w'), ensure_ascii=False, indent=1)
