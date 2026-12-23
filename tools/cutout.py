#!/usr/bin/env python3
"""Cut a character still out of its flat backdrop: flood-fill from the edges through pixels near the corner colour,
so dark armour inside the figure is never keyed. Soft 1px edge, trimmed to the figure.
usage: cutout.py in.png out.png"""
import sys
from collections import deque
from PIL import Image, ImageFilter

src, out = sys.argv[1], sys.argv[2]
im = Image.open(src).convert("RGBA")
scale = 1
if im.width > 1400:                                # work at a phone-useful size
    scale = 1400 / im.width
    im = im.resize((1400, round(im.height * scale)), Image.LANCZOS)
w, h = im.size
px = im.load()
bg = px[1, 1][:3]
TOL = 5 * 5 * 3                                   # the backdrop is one flat colour: key only that
def near(p): return sum((p[i] - bg[i]) ** 2 for i in range(3)) <= TOL
seen = bytearray(w * h)
q = deque()
for x in range(w):
    q.append((x, 0)); q.append((x, h - 1))
for y in range(h):
    q.append((0, y)); q.append((w - 1, y))
while q:
    x, y = q.popleft()
    i = y * w + x
    if seen[i] or not near(px[x, y]): continue
    seen[i] = 1
    if x > 0: q.append((x - 1, y))
    if x < w - 1: q.append((x + 1, y))
    if y > 0: q.append((x, y - 1))
    if y < h - 1: q.append((x, y + 1))
mask = Image.frombytes("L", (w, h), bytes(0 if s else 255 for s in seen))
mask = mask.filter(ImageFilter.MinFilter(3)).filter(ImageFilter.GaussianBlur(0.8))
im.putalpha(mask)
box = mask.point(lambda v: 255 if v > 8 else 0).getbbox()
if box:
    pad = 12
    im = im.crop((max(box[0] - pad, 0), max(box[1] - pad, 0), min(box[2] + pad, w), min(box[3] + pad, h)))
im.save(out, optimize=True)
print(out, im.size)
