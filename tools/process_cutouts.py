"""
Generalized Cutout Layer Processor for The Walkers Pipeline.

Reads files named `<pageNO>_<PanelNO>_<Entity>.webp` from
`assets/pages/<page>/proper_cutouts/`, auto-crops each panel to its BG
bounding box, resizes to web-optimized resolution, strips 4px panel border
lines from foreground character stickers, and outputs `<panel>_<entity>.webp`.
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
    """Fill opaque white strictly inside crisp ink outlines (ignoring soft outer airbrush shadows)."""
    rgba = np.array(im.convert("RGBA"))
    h, w = rgba.shape[:2]
    gray = cv2.cvtColor(rgba[:, :, :3], cv2.COLOR_RGB2GRAY)
    # Only treat crisp, dark ink lines as the character boundary (excludes soft grey drop-shadows)
    ink = ((rgba[:, :, 3] > 160) & (gray < 165)).astype(np.uint8) * 255
    closed = cv2.morphologyEx(ink, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (7, 7)))

    padded = np.zeros((h + 4, w + 4), dtype=np.uint8)
    padded[2:h + 2, 2:w + 2] = closed
    ff_mask = np.zeros((h + 6, w + 6), dtype=np.uint8)
    cv2.floodFill(padded, ff_mask, (0, 0), 128)

    interior = padded[2:h + 2, 2:w + 2] != 128
    # Shrink interior by 1px so white never peeks outside thin ink lines
    interior_eroded = cv2.erode(interior.astype(np.uint8) * 255, np.ones((3, 3), np.uint8), iterations=1) > 0
    base = np.zeros_like(rgba)
    base[interior_eroded] = [255, 255, 255, 255]
    return Image.alpha_composite(Image.fromarray(base), im.convert("RGBA"))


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
                arr[:4, :, 3] = 0
                arr[-4:, :, 3] = 0
                arr[:, :3, 3] = 0
                arr[:, -3:, 3] = 0
                im = fill_character_interior_white(Image.fromarray(arr))

            out_path = page_dir / f"{panel}_{entity}.webp"
            im.save(out_path, "WEBP", quality=quality, method=5)
            print(f"Saved {out_path} ({tw}x{th}, {out_path.stat().st_size} bytes)")


if __name__ == "__main__":
    process_page_cutouts(Path("assets/pages/001"))

