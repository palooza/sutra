#!/usr/bin/env python3
"""Draw the visualization diagrams shown inside practice texts (img/viz/*.svg).

A text line written {fig:<name>} shows img/viz/<name>.svg. Seed syllables are the source's own glyphs
(img/syl/*.png), embedded and tinted. Run after changing this file or a glyph:

    python3 tools/build_viz.py
"""
import base64, io, math, pathlib
from PIL import Image

ROOT = pathlib.Path(__file__).resolve().parent.parent
OUT = ROOT / 'img' / 'viz'
INK, DIM, GOLD, GOLD2 = '#f3eee2', '#8d93b3', '#e7a92f', '#f6cf6b'
WHITE, RED, BLUE = '#ffffff', '#f05a4b', '#62a0ff'
_glyphs = {}


def glyph(name, color):
    """data: URI of a glyph tinted in color, and its aspect ratio (w / h)"""
    key = (name, color)
    if key not in _glyphs:
        a = Image.open(ROOT / 'img' / 'syl' / f'{name}.png').getchannel('A')
        rgb = tuple(int(color[i:i + 2], 16) for i in (1, 3, 5))
        im = Image.new('RGBA', a.size, rgb + (0,)); im.putalpha(a)
        buf = io.BytesIO(); im.save(buf, 'PNG')
        _glyphs[key] = ('data:image/png;base64,' + base64.b64encode(buf.getvalue()).decode(), a.width / a.height)
    return _glyphs[key]


def gid(name, color):
    return f'g-{name}-{color[1:]}'


def syl(name, color, cx, cy, box):
    """a glyph fitted in a box x box square centred on (cx, cy)"""
    _, ar = glyph(name, color)
    w, h = (box, box / ar) if ar > 1 else (box * ar, box)
    return f'<use href="#{gid(name, color)}" x="{cx - w / 2:.1f}" y="{cy - h / 2:.1f}" width="{w:.1f}" height="{h:.1f}"/>'


def lotus(cx, base, w):
    """front view of an open lotus, w wide, sitting on y = base"""
    s, out = w / 2, []
    # (angle from upright in degrees, length, width) for each petal, back to front
    for deg, ln, wd in [(-68, 0.95, 0.26), (68, 0.95, 0.26), (-36, 0.9, 0.3), (36, 0.9, 0.3), (0, 0.86, 0.32)]:
        a = math.radians(deg)
        bx, by = cx + s * 0.18 * math.sin(a), base
        tx, ty = bx + s * ln * math.sin(a), by - s * ln * math.cos(a)
        mx, my = (bx + tx) / 2, (by + ty) / 2
        nx, ny = math.cos(a) * s * wd, math.sin(a) * s * wd
        out.append(f'<path d="M{bx:.1f},{by:.1f} Q{mx - nx * 1.2:.1f},{my - ny * 1.2:.1f} {tx:.1f},{ty:.1f} '
                   f'Q{mx + nx * 1.2:.1f},{my + ny * 1.2:.1f} {bx:.1f},{by:.1f} Z" '
                   f'fill="#3b3a4a" stroke="{GOLD}" stroke-width="1.6" stroke-linejoin="round"/>')
    out.append(f'<path d="M{cx - s * 0.75:.1f},{base + 1:.1f} Q{cx:.1f},{base + s * 0.22:.1f} {cx + s * 0.75:.1f},{base + 1:.1f}" '
               f'fill="none" stroke="{GOLD}" stroke-width="1.6" stroke-linecap="round"/>')
    return ''.join(out)


def moon(cx, cy, w):
    """a moon disc lying flat, w wide"""
    return f'<ellipse cx="{cx}" cy="{cy}" rx="{w / 2:.1f}" ry="{w * 0.16:.1f}" fill="#5d6283" stroke="{INK}" stroke-width="1.6"/>'


def arrow(x1, y1, x2, y2):
    a = math.atan2(y2 - y1, x2 - x1)
    p1 = (x2 - 7 * math.cos(a + 0.45), y2 - 7 * math.sin(a + 0.45))
    p2 = (x2 - 7 * math.cos(a - 0.45), y2 - 7 * math.sin(a - 0.45))
    return (f'<path d="M{x1},{y1} L{x2},{y2} M{p1[0]:.1f},{p1[1]:.1f} L{x2},{y2} L{p2[0]:.1f},{p2[1]:.1f}" '
            f'fill="none" stroke="{DIM}" stroke-width="1.5" stroke-linecap="round" stroke-linejoin="round"/>')


def rays(cx, cy, r1, r2, n=12):
    out = []
    for i in range(n):
        a = 2 * math.pi * i / n
        out.append(f'M{cx + r1 * math.cos(a):.1f},{cy + r1 * math.sin(a):.1f} L{cx + r2 * math.cos(a):.1f},{cy + r2 * math.sin(a):.1f}')
    return f'<path d="{" ".join(out)}" stroke="{GOLD2}" stroke-width="1.4" stroke-linecap="round" opacity=".8"/>'


def svg(w, h, body, label):
    defs = ''.join(f'<symbol id="{gid(n, c)}" viewBox="0 0 {ar * 100:.1f} 100"><image href="{uri}" width="{ar * 100:.1f}" height="100"/></symbol>'
                   for (n, c), (uri, ar) in _glyphs.items() if gid(n, c) in body)
    return (f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {w} {h}" width="{w}" height="{h}" role="img" aria-label="{label}">'
            f'<defs>{defs}</defs>{body}</svg>\n')


def seat():
    """其中「榜」轉蓮花，「阿」轉月輪上，自心白色「舍」字放光"""
    b = []
    # 榜 → 蓮花
    b.append(syl('pam', INK, 50, 38, 40))
    b.append(arrow(50, 66, 50, 92))
    b.append(lotus(50, 150, 82))
    # 阿 → 月輪
    b.append(syl('a', INK, 145, 40, 40))
    b.append(arrow(145, 66, 145, 92))
    b.append(moon(145, 132, 76))
    # 蓮花上月輪，月輪上白色舍字放光
    b.append(arrow(196, 110, 226, 110))
    b.append(lotus(290, 172, 104))
    b.append(rays(290, 90, 32, 46))
    b.append(moon(290, 138, 92))
    b.append(syl('hrih', WHITE, 290, 94, 54))
    return svg(360, 186, ''.join(b), '榜轉蓮花，阿轉月輪，月輪上白色舍字放光')


def figure(cx):
    """outline of a seated figure; returns (svg, forehead, throat, heart) points"""
    hy, hr = 74, 26
    p = [f'<circle cx="{cx}" cy="{hy}" r="{hr}" fill="#ffffff08" stroke="{DIM}" stroke-width="1.6"/>',
         f'<path d="M{cx - 10},{hy + hr - 2} L{cx - 10},{hy + hr + 10} C{cx - 44},{hy + hr + 14} {cx - 52},{hy + hr + 30} {cx - 52},{hy + hr + 58} '
         f'L{cx - 46},{hy + hr + 116} C{cx - 84},{hy + hr + 122} {cx - 92},{hy + hr + 150} {cx - 60},{hy + hr + 156} L{cx + 60},{hy + hr + 156} '
         f'C{cx + 92},{hy + hr + 150} {cx + 84},{hy + hr + 122} {cx + 46},{hy + hr + 116} L{cx + 52},{hy + hr + 58} '
         f'C{cx + 52},{hy + hr + 30} {cx + 44},{hy + hr + 14} {cx + 10},{hy + hr + 10} L{cx + 10},{hy + hr - 2}" '
         f'fill="#ffffff08" stroke="{DIM}" stroke-width="1.6" stroke-linejoin="round"/>']
    return ''.join(p), (cx, hy - 10), (cx, hy + hr + 6), (cx, hy + hr + 52)


def ring(name, ring_color, cx, cy, r, n=8):
    """a seed syllable surrounded by small 舍 syllables"""
    out = [syl(name, INK, cx, cy, 32)]
    for i in range(n):
        a = -math.pi / 2 + 2 * math.pi * i / n
        out.append(syl('hrih', ring_color, cx + r * math.cos(a), cy + r * math.sin(a), 16))
    return ''.join(out)


def three():
    """額部「嗡」字，喉間「阿」字，心間「吽」字，周邊分別圍繞著白、紅、藍色「舍」字"""
    b = []
    f, fh, th, hr = figure(84)
    b.append(f)
    spots = [(fh, 'om', WHITE, 50), (th, 'a', RED, 152), (hr, 'hum', BLUE, 254)]
    for (x, y), name, col, ry in spots:
        b.append(f'<circle cx="{x}" cy="{y}" r="4.5" fill="{col}" stroke="#151a33" stroke-width="1"/>')
        b.append(f'<path d="M{x + 7},{y} C{x + 60},{y} {200},{ry} {222},{ry}" fill="none" stroke="{DIM}" stroke-width="1.2" stroke-dasharray="3 4"/>')
        b.append(ring(name, col, 282, ry, 38))
    return svg(340, 304, ''.join(b), '額部嗡字，喉間阿字，心間吽字，周邊分別圍繞白、紅、藍色舍字')


if __name__ == '__main__':
    OUT.mkdir(parents=True, exist_ok=True)
    for name, fn in [('longwang-seat', seat), ('longwang-three', three)]:
        (OUT / f'{name}.svg').write_text(fn(), encoding='utf-8')
        print(name)
