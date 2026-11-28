# Utilisation : python tools/make_icons.py  (nécessite Pillow : pip install pillow)
# Dessine les icônes de l'application (PWA) : diagonale bleu / blanc / rouge,
# rond jaune avec « PB ».
import os
from PIL import Image, ImageDraw, ImageFont

OUT = os.path.join(os.path.dirname(__file__), '..', 'public', 'icons')
os.makedirs(OUT, exist_ok=True)
FONT = r'C:\Windows\Fonts\seguibl.ttf'  # Segoe UI Black


def icon(size, maskable):
    big = size * 4  # on dessine en grand puis on réduit (bords lisses)
    s = big / 512
    img = Image.new('RGB', (big, big), '#2a4fa8')
    d = ImageDraw.Draw(img)
    d.polygon([(big, 0), (big, big), (0, big)], fill='#d23a3a')
    d.line([(big + 10, -10), (-10, big + 10)], fill='#f2f2f2', width=int(46 * s))
    k = 0.72 if maskable else 0.92
    cx, cy = big / 2, big / 2

    def p(x, y):
        return (cx + x * s * k, cy + y * s * k)

    r = 175 * s * k
    c = p(0, 0)
    d.ellipse([c[0] - r, c[1] - r, c[0] + r, c[1] + r], fill='#ffe066', outline='#1a1214', width=int(18 * s * k))
    font = ImageFont.truetype(FONT, int(190 * s * k))
    tx, ty = p(0, -2)
    d.text((tx, ty), 'PB', font=font, fill='#d23a3a', anchor='mm', stroke_width=int(12 * s * k), stroke_fill='#1a1214')
    return img.resize((size, size), Image.LANCZOS)


icon(192, False).save(os.path.join(OUT, 'icon-192.png'), optimize=True)
icon(512, False).save(os.path.join(OUT, 'icon-512.png'), optimize=True)
icon(512, True).save(os.path.join(OUT, 'icon-maskable-512.png'), optimize=True)
icon(180, False).save(os.path.join(OUT, 'apple-touch-icon.png'), optimize=True)
icon(48, False).save(os.path.join(OUT, 'favicon-48.png'), optimize=True)
print('ok', sorted(os.listdir(OUT)))
