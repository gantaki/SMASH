#!/usr/bin/env python3
"""Align a set of four views to its front (one ground line, one height) and make its overview
(docs/MODELS.md §1).

usage: views_align.py <in_dir with front/left/back/right.png> <out_dir>"""
import os, sys
import numpy as np
from PIL import Image
src, dst = sys.argv[1:]
os.makedirs(dst, exist_ok=True)
ORDER = ["front", "left", "back", "right"]
def load(n): return Image.open(f"{src}/{n}.png").convert("RGB")
def bbox(im):
    a = np.asarray(im).astype(int)
    bg = np.median(np.concatenate([a[:8].reshape(-1, 3), a[-8:].reshape(-1, 3), a[:, :8].reshape(-1, 3), a[:, -8:].reshape(-1, 3)]), 0)
    m = np.abs(a - bg).sum(2) > 40
    rows = np.where(m.sum(1) > 2)[0]; cols = np.where(m.sum(0) > 2)[0]
    return rows.min(), rows.max(), cols.min(), cols.max(), tuple(int(v) for v in bg)
front = load("front")
ft, fb, fl, fr, bgc = bbox(front)
H = fb - ft
out = {"front": front}
for n in ORDER[1:]:
    im = load(n)
    t, b, l, r, _ = bbox(im)
    s = H / (b - t)
    crop = im.crop((l, t, r + 1, b + 1))
    crop = crop.resize((max(1, round(crop.width * s)), H + 1), Image.LANCZOS)
    # Recolour the crop's own background to the front's, then paste centred on the front's ground line.
    a = np.asarray(crop).astype(int); _, _, _, _, own = bbox(im)
    mask = np.abs(a - np.array(own)).sum(2) <= 18
    a[mask] = bgc
    crop = Image.fromarray(a.astype(np.uint8))
    canvas = Image.new("RGB", front.size, bgc)
    cx = front.width // 2
    canvas.paste(crop, (cx - crop.width // 2, ft))
    out[n] = canvas
    print(n, "scale %.3f" % s)
for n, im in out.items(): im.save(f"{dst}/{n}.png", optimize=True)
w, h = front.width // 2, front.height // 2
ov = Image.new("RGB", (w * 4, h), bgc)
for i, n in enumerate(ORDER): ov.paste(out[n].resize((w, h), Image.LANCZOS), (w * i, 0))
ov.save(f"{dst}/overview.png", optimize=True)
