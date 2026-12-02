"""
Draws the ready background pictures creators can pick in the Design tab
(#3): public/backgrounds/<id>.webp, 2000 x 1250, and a small copy for the
picker in public/backgrounds/small/<id>.webp.

Every picture is drawn here from shapes and noise, so they are our own and
need no licence. The drawing is seeded, so running this again gives the same
pictures. src/lib/background-pictures.ts lists them; a new picture needs an
entry there, and a changed one a new id, because browsers keep the old file.

Run it with Python 3, Pillow and NumPy:

    python3 scripts/backgrounds.py
"""

from pathlib import Path

import numpy as np
from PIL import Image, ImageFilter

W, H = 2000, 1250
SMALL = (320, 200)
OUT = Path(__file__).resolve().parent.parent / "public" / "backgrounds"


def rgb(hex_colour):
    hex_colour = hex_colour.lstrip("#")
    return np.array([int(hex_colour[i : i + 2], 16) for i in (0, 2, 4)], float)


def canvas(colour):
    return np.ones((H, W, 3)) * rgb(colour)


def grid():
    y, x = np.mgrid[0:H, 0:W]
    return x.astype(float), y.astype(float)


def blob(img, cx, cy, rx, ry, colour, strength=1.0):
    """A soft round patch of colour, strongest at its middle."""
    x, y = grid()
    d = ((x - cx * W) / (rx * W)) ** 2 + ((y - cy * H) / (ry * H)) ** 2
    a = (np.exp(-d * 1.6) * strength)[..., None]
    return img * (1 - a) + rgb(colour) * a


def vertical(top, bottom):
    t = np.linspace(0, 1, H)[:, None, None]
    return np.broadcast_to(rgb(top) * (1 - t) + rgb(bottom) * t, (H, W, 3)).copy()


def grain(img, rng, amount=3.0):
    """Faint noise, so the soft parts don't show bands."""
    return img + rng.normal(0, amount, img.shape[:2])[..., None]


def blurred(img, radius):
    pic = Image.fromarray(np.clip(img, 0, 255).astype(np.uint8))
    return np.asarray(pic.filter(ImageFilter.GaussianBlur(radius)), float)


def blobs(base, spots, rng, blur=60):
    img = canvas(base)
    for spot in spots:
        img = blob(img, *spot)
    return grain(blurred(img, blur), rng)


def dusk(rng):
    return blobs(
        "#f6c9a8",
        [
            (0.15, 0.2, 0.45, 0.5, "#f08a5d"),
            (0.75, 0.15, 0.4, 0.45, "#e86a92"),
            (0.55, 0.85, 0.5, 0.45, "#8f5fb8"),
            (0.95, 0.7, 0.3, 0.4, "#f4b860", 0.8),
        ],
        rng,
    )


def sea_glass(rng):
    return blobs(
        "#cfe9e4",
        [
            (0.2, 0.75, 0.45, 0.5, "#7cc6c0"),
            (0.8, 0.25, 0.45, 0.5, "#8fb8e8"),
            (0.55, 0.5, 0.3, 0.3, "#e6f4ea", 0.9),
            (0.05, 0.1, 0.3, 0.35, "#5fa8a0", 0.7),
        ],
        rng,
    )


def peach(rng):
    return blobs(
        "#fbefe6",
        [
            (0.25, 0.3, 0.4, 0.45, "#f8c8b4", 0.9),
            (0.8, 0.7, 0.45, 0.5, "#f5b5c6", 0.85),
            (0.6, 0.1, 0.3, 0.3, "#fde3b8", 0.8),
        ],
        rng,
    )


def lilac(rng):
    return blobs(
        "#ebe4f6",
        [
            (0.3, 0.6, 0.45, 0.5, "#c3b1e8"),
            (0.85, 0.3, 0.4, 0.45, "#a9c4f0", 0.85),
            (0.1, 0.1, 0.25, 0.3, "#f2cde6", 0.8),
        ],
        rng,
    )


def meadow(rng):
    return blobs(
        "#eef3d8",
        [
            (0.2, 0.8, 0.5, 0.45, "#a9d18e"),
            (0.75, 0.2, 0.45, 0.45, "#f3dc8a", 0.9),
            (0.9, 0.9, 0.3, 0.3, "#7fbf9a", 0.8),
        ],
        rng,
    )


def ember(rng):
    img = blobs(
        "#1c1a1f",
        [
            (0.85, 0.1, 0.45, 0.5, "#c2531f", 0.85),
            (0.1, 0.95, 0.4, 0.4, "#5a2a4a", 0.7),
        ],
        rng,
        blur=80,
    )
    return img


def night(rng):
    img = vertical("#0b1030", "#1d1846")
    img = blob(img, 0.5, -0.1, 0.7, 0.5, "#3a3f8f", 0.7)
    img = blob(img, 0.9, 1.0, 0.4, 0.4, "#4a2a6a", 0.5)
    img = blurred(img, 30)
    # Stars, a few brighter than the rest.
    stars = np.zeros((H, W))
    count = 900
    xs = rng.integers(0, W, count)
    ys = rng.integers(0, H, count)
    bright = rng.random(count) ** 3 * 255
    stars[ys, xs] = bright
    glow = np.asarray(
        Image.fromarray(stars.astype(np.uint8)).filter(ImageFilter.GaussianBlur(1.2)),
        float,
    )
    img = img + (stars * 0.7 + glow * 1.6)[..., None]
    return grain(img, rng, 2.0)


def dunes(rng):
    img = vertical("#f7ead7", "#efd2b0")
    x = np.arange(W) / W
    layers = [
        (0.45, 0.06, 1.3, 0.4, "#ecc79c"),
        (0.6, 0.05, 1.7, 1.9, "#e2b07f"),
        (0.75, 0.045, 2.2, 3.1, "#d3956a"),
        (0.88, 0.04, 2.6, 0.7, "#bd7a55"),
    ]
    y = np.arange(H)[:, None] / H
    for level, height, waves, phase, colour in layers:
        edge = level + height * np.sin(2 * np.pi * waves * x + phase)
        edge = edge + 0.015 * np.sin(2 * np.pi * waves * 3.1 * x + phase * 2)
        inside = (y >= edge[None, :]).astype(float)
        soft = np.asarray(
            Image.fromarray((inside * 255).astype(np.uint8)).filter(
                ImageFilter.GaussianBlur(3)
            ),
            float,
        )[..., None] / 255
        shade = 1 - 0.12 * np.clip((y - edge[None, :]) * 6, 0, 1)[..., None]
        img = img * (1 - soft) + rgb(colour) * shade * soft
    return grain(img, rng, 2.5)


def paper(rng):
    img = canvas("#f4efe6")
    cloud = rng.normal(0, 1, (H // 25 + 1, W // 25 + 1))
    cloud = np.asarray(
        Image.fromarray(((cloud + 3) * 40).clip(0, 255).astype(np.uint8))
        .resize((W, H), Image.BICUBIC)
        .filter(ImageFilter.GaussianBlur(20)),
        float,
    )
    img = img + ((cloud - cloud.mean()) * 0.12)[..., None]
    fibres = rng.normal(0, 1, (H, W))
    fibres = np.asarray(
        Image.fromarray(((fibres + 3) * 40).clip(0, 255).astype(np.uint8)).filter(
            ImageFilter.BoxBlur(1)
        ),
        float,
    )
    return img + ((fibres - fibres.mean()) * 0.06)[..., None]


PICTURES = {
    "dusk": dusk,
    "sea-glass": sea_glass,
    "peach": peach,
    "lilac": lilac,
    "meadow": meadow,
    "dunes": dunes,
    "paper": paper,
    "ember": ember,
    "night": night,
}


def main():
    (OUT / "small").mkdir(parents=True, exist_ok=True)
    for i, (name, draw) in enumerate(PICTURES.items()):
        rng = np.random.default_rng(1000 + i)
        pic = Image.fromarray(np.clip(draw(rng), 0, 255).astype(np.uint8))
        pic.save(OUT / f"{name}.webp", "WEBP", quality=80, method=6)
        pic.resize(SMALL, Image.LANCZOS).save(
            OUT / "small" / f"{name}.webp", "WEBP", quality=78, method=6
        )
        size = (OUT / f"{name}.webp").stat().st_size
        print(f"{name}: {size // 1024} KB")


if __name__ == "__main__":
    main()
