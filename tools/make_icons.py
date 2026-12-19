"""Génère l'icône de Mes Trains (train vu de côté, blanc sur bleu PayPal) en SVG et en PNG.

Usage : py tools/make_icons.py            -> écrit web/icons/icon.svg et icon-{32,180,192,512,1024}.png
        py tools/make_icons.py apercu.png -> écrit seulement une planche d'aperçu (nouveau / ancien bleu)
Nécessite Pillow (pip install pillow). Le dessin est défini une seule fois, dans un carré de 1024.
"""
import math
import os
import sys

from PIL import Image, ImageDraw

BLUE = '#002991'   # bleu du logo PayPal actuel (relevé sur paypal.com, déc. 2026)
WHITE = '#ffffff'
S = 1024

# Formes, dans l'ordre de dessin : (type, couleur, données)
BODY = 'M 250 400 L 640 400 C 760 400 850 470 905 590 Q 915 640 865 640 L 250 640 Q 220 640 220 610 L 220 430 Q 220 400 250 400 Z'
WINDSHIELD = 'M 650 440 L 700 440 C 760 442 805 470 832 510 L 650 510 Q 640 510 640 500 L 640 450 Q 640 440 650 440 Z'
SHAPES = [
    # traits de vitesse
    ('rect', WHITE, (110, 448, 190, 470, 11)),
    ('rect', WHITE, (70, 518, 190, 540, 11)),
    ('rect', WHITE, (120, 588, 190, 610, 11)),
    # pantographe
    ('line', WHITE, ((480, 380), (448, 322), (505, 282), 22)),
    ('line', WHITE, ((425, 282), (575, 282), 22)),
    ('rect', WHITE, (430, 372, 530, 408, 10)),
    # caisse
    ('path', WHITE, BODY),
    # fenêtres, pare-brise, bande (découpes)
    ('rect', BLUE, (272, 440, 362, 505, 14)),
    ('rect', BLUE, (392, 440, 482, 505, 14)),
    ('rect', BLUE, (512, 440, 602, 505, 14)),
    ('path', BLUE, WINDSHIELD),
    ('rect', BLUE, (220, 558, 960, 576, 0)),
    # roues et rail
    ('circle', WHITE, (320, 672, 34)),
    ('circle', WHITE, (405, 672, 34)),
    ('circle', WHITE, (690, 672, 34)),
    ('circle', WHITE, (775, 672, 34)),
    ('rect', WHITE, (140, 722, 930, 744, 11)),
]


def path_points(d, steps=40):
    """Convertit un chemin SVG simple (M, L, C, Q, Z en absolu) en liste de points."""
    t = d.split()
    pts, i, cur = [], 0, (0.0, 0.0)
    while i < len(t):
        cmd = t[i]
        i += 1
        if cmd in 'ML':
            cur = (float(t[i]), float(t[i + 1]))
            pts.append(cur)
            i += 2
        elif cmd == 'C':
            p1, p2, p3 = [(float(t[i + k]), float(t[i + k + 1])) for k in (0, 2, 4)]
            for s in range(1, steps + 1):
                u = s / steps
                pts.append(tuple((1 - u) ** 3 * cur[j] + 3 * (1 - u) ** 2 * u * p1[j] + 3 * (1 - u) * u ** 2 * p2[j] + u ** 3 * p3[j] for j in (0, 1)))
            cur = p3
            i += 6
        elif cmd == 'Q':
            p1, p2 = [(float(t[i + k]), float(t[i + k + 1])) for k in (0, 2)]
            for s in range(1, steps + 1):
                u = s / steps
                pts.append(tuple((1 - u) ** 2 * cur[j] + 2 * (1 - u) * u * p1[j] + u ** 2 * p2[j] for j in (0, 1)))
            cur = p2
            i += 4
        elif cmd == 'Z':
            pass
    return pts


def render(size, blue=BLUE, rounded=False):
    k = 4  # sur-échantillonnage pour des bords lisses
    big = size * k
    f = big / S
    img = Image.new('RGBA', (big, big), blue)
    dr = ImageDraw.Draw(img)
    for kind, color, data in SHAPES:
        color = blue if color == BLUE else color
        if kind == 'rect':
            x0, y0, x1, y1, r = data
            dr.rounded_rectangle([x0 * f, y0 * f, x1 * f, y1 * f], radius=r * f, fill=color)
        elif kind == 'circle':
            cx, cy, r = data
            dr.ellipse([(cx - r) * f, (cy - r) * f, (cx + r) * f, (cy + r) * f], fill=color)
        elif kind == 'path':
            dr.polygon([(x * f, y * f) for x, y in path_points(data)], fill=color)
        elif kind == 'line':
            *pts, w = data
            pts = [(x * f, y * f) for x, y in pts]
            dr.line(pts, fill=color, width=round(w * f), joint='curve')
            for x, y in (pts[0], pts[-1]):  # bouts arrondis
                dr.ellipse([x - w * f / 2, y - w * f / 2, x + w * f / 2, y + w * f / 2], fill=color)
    img = img.resize((size, size), Image.LANCZOS)
    if rounded:  # aperçu façon écran d'accueil iPhone
        mask = Image.new('L', (size * k, size * k), 0)
        ImageDraw.Draw(mask).rounded_rectangle([0, 0, size * k - 1, size * k - 1], radius=size * k * 0.225, fill=255)
        img.putalpha(mask.resize((size, size), Image.LANCZOS))
    return img


def svg():
    out = [f'<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 {S} {S}">', f'<rect width="{S}" height="{S}" fill="{BLUE}"/>']
    for kind, color, data in SHAPES:
        if kind == 'rect':
            x0, y0, x1, y1, r = data
            out.append(f'<rect x="{x0}" y="{y0}" width="{x1 - x0}" height="{y1 - y0}" rx="{r}" fill="{color}"/>')
        elif kind == 'circle':
            out.append(f'<circle cx="{data[0]}" cy="{data[1]}" r="{data[2]}" fill="{color}"/>')
        elif kind == 'path':
            out.append(f'<path d="{data}" fill="{color}"/>')
        elif kind == 'line':
            *pts, w = data
            out.append(f'<polyline points="{" ".join(f"{x},{y}" for x, y in pts)}" fill="none" stroke="{color}" stroke-width="{w}" stroke-linecap="round" stroke-linejoin="round"/>')
    out.append('</svg>')
    return '\n'.join(out) + '\n'


if __name__ == '__main__':
    here = os.path.dirname(os.path.abspath(__file__))
    if len(sys.argv) > 1:
        # Planche d'aperçu : nouveau bleu / ancien bleu, taille écran d'accueil et petite taille
        sheet = Image.new('RGBA', (760, 420), '#f2f4f7')
        for col, (blue, x) in enumerate(((BLUE, 40), ('#003087', 400))):
            sheet.alpha_composite(render(300, blue, rounded=True), (x, 30))
            sheet.alpha_composite(render(60, blue, rounded=True), (x + 120, 345))
        sheet.convert('RGB').save(sys.argv[1])
        print('aperçu :', sys.argv[1])
    else:
        icons = os.path.join(here, '..', 'web', 'icons')
        with open(os.path.join(icons, 'icon.svg'), 'w', encoding='utf-8', newline='\n') as fh:
            fh.write(svg())
        for n in (32, 180, 192, 512, 1024):
            render(n).convert('RGB').save(os.path.join(icons, f'icon-{n}.png'), optimize=True)
        print('icônes écrites dans', os.path.normpath(icons))
