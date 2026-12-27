"""Makes the cloud puff pictures in src/render/clouds/.

Each puff is a small 3D cloud, lit from six directions one at a time. The game mixes the six
pictures by where the sun is, so a flat card looks like a solid, shaded piece of cloud.

  puffs-a.webp: light from the right, the top and the front in red, green and blue, plus see-through
  puffs-b.webp: light from the left, below and behind in red, green and blue

Run: python tools/puffs.py out-folder   (needs numpy, scipy and pillow)
"""
import sys
from concurrent.futures import ProcessPoolExecutor
from pathlib import Path

import numpy as np
from PIL import Image
from scipy.ndimage import distance_transform_edt, gaussian_filter, zoom

N, D, COLS, ROWS = 256, 160, 4, 2  # picture size, depth, and puffs across and down


def cells(rng, shape, spacing):
    """1 at scattered points, falling to 0 half way between them: round lumps like a cauliflower."""
    grid = np.ones(shape, bool)
    count = int(np.prod(shape) / spacing**3)
    grid[tuple(rng.integers(0, s, count) for s in shape)] = False
    return np.clip(1 - distance_transform_edt(grid) / spacing, 0, 1)


def soft(rng, shape, size):
    small = rng.standard_normal([max(2, int(np.ceil(s / size)) + 3) for s in shape])
    big = zoom(small, [(s + 2) / c for s, c in zip(shape, small.shape)], order=3)
    big = big[: shape[0], : shape[1], : shape[2]]
    return big / (np.abs(big).max() + 1e-6)


def puff(seed):
    rng = np.random.default_rng(seed + 40)
    shape = (D, N, N)  # z towards the viewer, y down, x right
    z, y, x = np.meshgrid(*(np.linspace(-1, 1, s) for s in shape), indexing="ij")
    wob = [soft(rng, shape, 90) * 0.24 for _ in range(3)]
    r = np.sqrt(((x + wob[0]) / rng.uniform(0.86, 0.98)) ** 2 + ((y + wob[1]) / rng.uniform(0.74, 0.92)) ** 2 + ((z + wob[2]) / 0.92) ** 2)
    lumps = 0.56 * cells(rng, shape, 62) + 0.29 * cells(rng, shape, 27) + 0.15 * cells(rng, shape, 12)
    field = (0.93 - r) * 1.5 + (lumps - 0.52) * 1.45
    edge = np.clip((1.0 - np.maximum(np.abs(x), np.maximum(np.abs(y), np.abs(z)))) / 0.08, 0, 1)
    dens = np.clip(field * 3.2, 0, 1) ** 1.3 * edge
    dens = gaussian_filter(dens, 0.7)

    sigma = 10.5  # how quickly light fades inside, per radius
    dz, dy, dx = 2 / D, 2 / N, 2 / N

    def light(axis, flip, step):
        d = np.flip(dens, axis) if flip else dens
        depth = np.cumsum(d, axis) * step * sigma
        if flip:
            depth = np.flip(depth, axis)
        # Light that bounces around inside reaches deeper than light that goes straight.
        return 0.5 * np.exp(-depth) + 0.32 * np.exp(-depth * 0.34) + 0.18 * np.exp(-depth * 0.1)

    seen = np.exp(-(np.flip(np.cumsum(np.flip(dens, 0), 0), 0) - dens) * dz * sigma)
    piece = seen * (1 - np.exp(-dens * dz * sigma))
    alpha = piece.sum(0)
    views = dict(right=(2, True, dx), left=(2, False, dx), top=(1, False, dy), bottom=(1, True, dy), front=(0, True, dz), back=(0, False, dz))
    out = {k: (piece * light(*v)).sum(0) / np.maximum(alpha, 1e-4) for k, v in views.items()}
    for k, v in out.items():  # no dark rims where the card turns see-through
        w = gaussian_filter(np.where(alpha > 0.03, 1.0, 0.0), 7)
        fill = gaussian_filter(np.where(alpha > 0.03, v, 0.0), 7) / np.maximum(w, 1e-4)
        out[k] = np.where(alpha > 0.03, v, np.where(w > 1e-3, fill, 0.6))
    return np.dstack([out["right"], out["top"], out["front"], alpha]), np.dstack([out["left"], out["bottom"], out["back"]])


if __name__ == "__main__":
    folder = Path(sys.argv[1])
    folder.mkdir(parents=True, exist_ok=True)
    with ProcessPoolExecutor(3) as pool:
        made = list(pool.map(puff, range(COLS * ROWS)))
    for name, i, bands in (("a", 0, 4), ("b", 1, 3)):
        sheet = np.zeros((ROWS * N, COLS * N, bands))
        for k, m in enumerate(made):
            row, col = divmod(k, COLS)
            sheet[row * N : (row + 1) * N, col * N : (col + 1) * N] = m[i]
        img = Image.fromarray((np.clip(sheet, 0, 1) * 255 + 0.5).astype("uint8"))
        img.save(folder / f"puffs-{name}.webp", quality=82, alpha_quality=88, method=6, exact=True)
        img.save(folder / f"puffs-{name}.png")
        print(name, (folder / f"puffs-{name}.webp").stat().st_size, "bytes")
