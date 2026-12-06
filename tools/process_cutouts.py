"""
Generalized Cutout Layer Processor for The Walkers Pipeline.

Reads files named `<pageNO>_<PanelNO>_<Entity>.webp` from
`assets/pages/<page>/proper_cutouts/`, auto-crops each panel to its BG
bounding box, resizes to web-optimized resolution, strips 4px panel border
lines from foreground stickers, fills opaque white strictly inside character
ink outlines, and generates `<panel>_<entity>_tight.webp` cropped 3px inward
from all 4 edges.
"""

from __future__ import annotations

import re
from collections import defaultdict
from pathlib import Path
import numpy as np
import cv2
from PIL import Image


PATTERN = re.compile(r"^(\d+)_(p\d+)_([A-Za-z0-9_-]+)\.webp$", re.IGNORECASE)


def fill_character_interior_white(im: Image.Image) -> Image.Image:
    """Fill opaque white strictly inside crisp black ink outlines (ignoring outer airbrush shadows)."""
    rgba = np.array(im.convert("RGBA"))
    h, w = rgba.shape[:2]
    gray = cv2.cvtColor(rgba[:, :, :3], cv2.COLOR_RGB2GRAY)
    ink = ((rgba[:, :, 3] > 100) & (gray < 85)).astype(np.uint8) * 255
    closed = cv2.morphologyEx(ink, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (25, 25)))

    padded = np.zeros((h + 4, w + 4), dtype=np.uint8)
    padded[2:h + 2, 2:w + 2] = closed
    ff_mask = np.zeros((h + 6, w + 6), dtype=np.uint8)
    cv2.floodFill(padded, ff_mask, (0, 0), 128)

    interior = padded[2:h + 2, 2:w + 2] != 128
    out = rgba.copy()
    out[~interior, 3] = 0

    base = np.zeros_like(out)
    base[interior] = [255, 255, 255, 255]
    return Image.alpha_composite(Image.fromarray(base), Image.fromarray(out))


def save_tight_crop(im: Image.Image, out_path: Path, inset_px: int = 3, quality: int = 92):
    """Tight-crop to non-transparent pixels and trim inset_px (3px) more from each edge."""
    arr = np.array(im.convert("RGBA"))
    ys, xs = np.where(arr[:, :, 3] > 25)
    if len(xs) == 0 or len(ys) == 0:
        return
    x0 = int(xs.min()) + inset_px
    y0 = int(ys.min()) + inset_px
    x1 = int(xs.max()) + 1 - inset_px
    y1 = int(ys.max()) + 1 - inset_px
    if x1 <= x0 or y1 <= y0:
        x0, y0, x1, y1 = int(xs.min()), int(ys.min()), int(xs.max()) + 1, int(ys.max()) + 1
    tight = im.crop((x0, y0, x1, y1))
    tight.save(out_path, "WEBP", quality=quality, method=5)
    print(f"Saved tight: {out_path} ({tight.size[0]}x{tight.size[1]})")


def process_page_cutouts(page_dir: Path, max_width: int = 1800, quality: int = 92):
    cutouts_dir = page_dir / "proper_cutouts"
    if not cutouts_dir.exists():
        print(f"No proper_cutouts folder in {page_dir}")
        return

    groups: dict[str, dict[str, Path]] = defaultdict(dict)
    for f in sorted(cutouts_dir.glob("*.webp")):
        m = PATTERN.match(f.name)
        if not m:
            continue
        _page, panel, entity = m.groups()
        groups[panel.lower()][entity.lower()] = f

    for panel, entities in sorted(groups.items()):
        bg_path = entities.get("bg")
        if not bg_path:
            print(f"Skipping {panel}: missing BG layer")
            continue

        bg_im = Image.open(bg_path).convert("RGBA")
        bbox = bg_im.getbbox()
        if not bbox:
            continue

        bw = bbox[2] - bbox[0]
        bh = bbox[3] - bbox[1]
        if bw > max_width:
            tw = max_width
            th = int(round(bh * (max_width / bw)))
        else:
            tw, th = bw, bh
        target_size = (tw, th)

        for entity, path in sorted(entities.items()):
            im = Image.open(path).convert("RGBA").crop(bbox).resize(target_size, Image.Resampling.LANCZOS)
            if entity != "bg":
                arr = np.array(im)
                arr[:10, :, 3] = 0
                arr[-10:, :, 3] = 0
                arr[:, :10, 3] = 0
                arr[:, -10:, 3] = 0
                im = Image.fromarray(arr)
                if entity != "fx":
                    im = fill_character_interior_white(im)
                save_tight_crop(im, page_dir / f"{panel}_{entity}_tight.webp", inset_px=3, quality=quality)

            out_path = page_dir / f"{panel}_{entity}.webp"
            im.save(out_path, "WEBP", quality=quality, method=5)
            print(f"Saved {out_path} ({tw}x{th}, {out_path.stat().st_size} bytes)")


if __name__ == "__main__":
    process_page_cutouts(Path("assets/pages/001"))
