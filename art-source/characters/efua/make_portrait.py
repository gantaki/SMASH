"""Efua's placeholder portrait and select tile, cut from the chosen concept (concepts/round2/concept_b.png).

No portrait was drawn for her yet (the image tool's quota ran out): the full-body concept is keyed off its flat
grey-blue background and cropped. Run from the repository root:

    python art-source/characters/efua/make_portrait.py

Writes assets/art/portraits/efua.webp (1024x1536, transparent) and assets/art/tiles/efua.webp (512x512, opaque);
then `pnpm portraits:small efua` makes the small copy.
"""
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw, ImageFilter
from scipy import ndimage

ROOT = Path(__file__).resolve().parents[3]
SRC = ROOT / "art-source/characters/efua/concepts/round2/concept_b.png"
BACKGROUND = np.array([205, 208, 216], dtype=np.float32)  # the concept's flat #CDD0D8
TILE_BACKGROUND = (11, 47, 51)  # dark teal #0b2f33, her row of docs/ART_STYLE.md
TILE_SHAPE = (6, 30, 33)

# Colour distance to the background: below NEAR it is background, above FAR it is the figure, between a soft edge.
NEAR, FAR = 16.0, 34.0
# A background-coloured patch smaller than this is a highlight inside the figure (a cowrie, an eye), not a gap.
MIN_GAP = 120


def cutout(image: Image.Image) -> Image.Image:
    rgb = np.asarray(image.convert("RGB"), dtype=np.float32)
    distance = np.linalg.norm(rgb - BACKGROUND, axis=2)
    labels, count = ndimage.label(distance < FAR)
    sizes = ndimage.sum(np.ones_like(labels), labels, index=np.arange(1, count + 1))
    gap = np.isin(labels, np.flatnonzero(sizes >= MIN_GAP) + 1)
    alpha = np.clip((distance - NEAR) / (FAR - NEAR), 0.0, 1.0)
    alpha = np.where(gap, alpha, 1.0)
    out = np.dstack([rgb, alpha * 255.0]).astype(np.uint8)
    return Image.fromarray(out, "RGBA")


def portrait(cut: Image.Image) -> Image.Image:
    # Both hands inside, cropped by the bottom edge only (below the masks on her belt), a margin above the stakes.
    left, right, top = 86, 746, -34
    width = right - left
    height = width * 3 // 2
    canvas = Image.new("RGBA", (width, height), (0, 0, 0, 0))
    canvas.paste(cut.crop((left, max(top, 0), right, top + height)), (0, max(-top, 0)))
    return canvas.resize((1024, 1536), Image.LANCZOS)


def tile(cut: Image.Image) -> Image.Image:
    # Head and shoulders; the ring of stakes is cropped by the edges, as a tile's headgear may be.
    box = (255, 80, 575, 400)
    size = 512
    back = Image.new("RGB", (size, size), TILE_BACKGROUND)
    ImageDraw.Draw(back).polygon([(60, size), (200, 40), (470, 110), (size, size)], fill=TILE_SHAPE)
    head = cut.crop(box).resize((size, size), Image.LANCZOS)
    back.paste(head, (0, 0), head)
    return back


def main() -> None:
    cut = cutout(Image.open(SRC))
    # One pixel off the edge takes the grey fringe the key leaves round the ink line.
    alpha = cut.getchannel("A").filter(ImageFilter.MinFilter(3))
    cut.putalpha(alpha)
    portrait(cut).save(ROOT / "assets/art/portraits/efua.webp", quality=90, method=6)
    tile(cut).save(ROOT / "assets/art/tiles/efua.webp", quality=90, method=6)


if __name__ == "__main__":
    main()
