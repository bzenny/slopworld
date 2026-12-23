"""Builds promo images from the captured screenshots and the game's own sprites.
Run from the repo root after capturing media/shots/*.png:  python3 tools/promo.py
Writes media/cover-630x500.png (itch.io cover) and media/social-1280x640.png (GitHub social preview)."""
import json
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageEnhance

SPR = json.load(open('public/assets/sprites.json'))
BOLD = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono-Bold.ttf'
REG = '/usr/share/fonts/truetype/dejavu/DejaVuSansMono.ttf'
SLOP, GOLD, INK = (143, 220, 90), (255, 208, 96), (12, 14, 18)


def sprite(sid, scale):
    s = SPR['sprites'][sid]
    sheet = Image.open('public/' + SPR['sheets'][s['sheet']]).convert('RGBA')
    t = SPR.get('tileSize', 16)
    cell = sheet.crop((s['x'] * t, s['y'] * t, s['x'] * t + t, s['y'] * t + t))
    return cell.resize((t * scale, t * scale), Image.NEAREST)


def backdrop(shot, w, h, box):
    im = Image.open(f'media/shots/{shot}.png').convert('RGB').crop(box)
    k = max(w / im.width, h / im.height)   # cover the frame, then centre-crop
    im = im.resize((round(im.width * k), round(im.height * k)), Image.NEAREST)
    left, top = (im.width - w) // 2, (im.height - h) // 2
    im = im.crop((left, top, left + w, top + h))
    im = ImageEnhance.Brightness(im.filter(ImageFilter.GaussianBlur(1))).enhance(0.45)
    shade = Image.new('L', (w, h))
    ImageDraw.Draw(shade).rectangle((0, 0, w, h), fill=0)
    for y in range(h):  # darker toward the bottom for the sprite line-up
        ImageDraw.Draw(shade).line((0, y, w, y), fill=int(150 * max(0, (y - h * 0.45) / (h * 0.55))))
    return Image.composite(Image.new('RGB', (w, h), INK), im, shade).convert('RGBA')


def text(d, xy, s, size, fill, font=BOLD, anchor='mm', outline=4):
    f = ImageFont.truetype(font, size)
    d.text(xy, s, font=f, fill=fill, anchor=anchor, stroke_width=outline, stroke_fill=INK)


def lineup(im, ids, scale, y, gap):
    sp = [sprite(i, scale) for i in ids]
    total = sum(s.width for s in sp) + gap * (len(sp) - 1)
    x = (im.width - total) // 2
    for s in sp:
        shadow = Image.new('RGBA', s.size, (0, 0, 0, 0))
        shadow.paste((0, 0, 0, 150), mask=s.split()[3])
        im.alpha_composite(shadow, (x + scale, y + scale))
        im.alpha_composite(s, (x, y))
        x += s.width + gap


def build(w, h, out, title_size, tag_size, scale, wide):
    im = backdrop('02-wilds', w, h, (66, 0, 1004, 584))
    d = ImageDraw.Draw(im)
    ids = ['player', 'green_ooze', 'ghoul', 'wraith', 'axolotl_king'] if 'axolotl_king' in SPR['sprites'] else ['player', 'green_ooze', 'ghoul', 'wraith']
    text(d, (w // 2, int(h * 0.2)), 'SLOPWORLD', title_size, SLOP, outline=max(4, title_size // 14))
    text(d, (w // 2, int(h * 0.2) + title_size * 0.75), 'a procedural roguelike', tag_size, GOLD, outline=3)
    lineup(im, ids, scale, int(h * 0.42), scale * 4)
    lines = (['Sewers under cities. Tombs in the wilds. Caves in the mountains.', 'Mutate, bargain, dig up history. Play free in your browser.']
             if wide else ['Mutate. Bargain. Dig up history.', 'Free in your browser.'])
    for k, l in enumerate(lines):
        text(d, (w // 2, int(h * (0.84 if wide else 0.83)) + k * int(tag_size * 1.4)), l, int(tag_size * 0.8), (225, 225, 225), font=REG, outline=3)
    im.convert('RGB').save(out, optimize=True)
    print(out, im.size)


build(630, 500, 'media/cover-630x500.png', 70, 26, 5, False)
build(1280, 640, 'media/social-1280x640.png', 120, 36, 7, True)
