"""Draws images/icon.png: the Approval Tests logo's three bars, redrawn as shapes, with a white check.

Run with Python 3 and Pillow: python3 scripts/make-icon.py images/icon.png@256
"""
import sys
from PIL import Image, ImageDraw, ImageFilter

S = 1024  # drawing size; scaled down at the end
BARS = [  # (light end, dark end), from the bottom-left bar to the top-right one
    ((122, 190, 208), (40, 125, 150)),
    ((190, 210, 116), (128, 158, 40)),
    ((246, 190, 102), (206, 138, 22)),
]

def lerp(a, b, t):
    return tuple(round(x + (y - x) * t) for x, y in zip(a, b))

def bar(light, dark, length, width, radius):
    """A horizontal rounded bar, light on the left, darker to the right, lighter along the top."""
    w, h = int(length), int(width)
    grad = Image.new('RGBA', (w, h))
    px = grad.load()
    for x in range(w):
        base = lerp(light, dark, x / (w - 1))
        for y in range(h):
            top = max(0.0, 1 - y / (h * 0.45))  # highlight on the upper half
            c = lerp(base, (255, 255, 255), 0.22 * top)
            px[x, y] = c + (255,)
    mask = Image.new('L', (w, h), 0)
    ImageDraw.Draw(mask).rounded_rectangle((0, 0, w - 1, h - 1), radius=radius, fill=255)
    grad.putalpha(mask)
    return grad

def main(out_paths):
    canvas = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    length, width, radius, gap = S * 0.68, S * 0.19, S * 0.045, S * 0.035
    step = width + gap
    for i, (light, dark) in enumerate(BARS):
        b = bar(light, dark, length, width, radius).rotate(-45, resample=Image.BICUBIC, expand=True)
        # Centres move up and to the right along the (1, -1) diagonal.
        off = (i - 1) * step / 2 ** 0.5
        cx, cy = S / 2 + off, S / 2 - off
        canvas.alpha_composite(b, (int(cx - b.width / 2), int(cy - b.height / 2)))

    # White check across the middle, with a soft shadow so it reads on the light green.
    pts = [(S * 0.30, S * 0.52), (S * 0.44, S * 0.66), (S * 0.72, S * 0.36)]
    stroke = int(S * 0.085)
    shadow = Image.new('RGBA', (S, S), (0, 0, 0, 0))
    d = ImageDraw.Draw(shadow)
    sp = [(x + S * 0.008, y + S * 0.014) for x, y in pts]
    d.line(sp, fill=(0, 0, 0, 120), width=stroke + int(S * 0.02), joint='curve')
    for p in (sp[0], sp[-1]):
        r = (stroke + S * 0.02) / 2
        d.ellipse((p[0] - r, p[1] - r, p[0] + r, p[1] + r), fill=(0, 0, 0, 120))
    shadow = shadow.filter(ImageFilter.GaussianBlur(S * 0.012))
    canvas.alpha_composite(shadow)
    d = ImageDraw.Draw(canvas)
    d.line(pts, fill=(255, 255, 255, 255), width=stroke, joint='curve')
    for p in (pts[0], pts[-1]):
        r = stroke / 2
        d.ellipse((p[0] - r, p[1] - r, p[0] + r, p[1] + r), fill=(255, 255, 255, 255))

    for path in out_paths:
        size = int(path.rsplit('@', 1)[1].split('.')[0]) if '@' in path else 128
        canvas.resize((size, size), Image.LANCZOS).save(path.split('@')[0] if '@' in path else path, optimize=True)

if __name__ == '__main__':
    main(sys.argv[1:])
