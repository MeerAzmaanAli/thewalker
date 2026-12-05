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
from PIL import Image


PATTERN = re.compile(r"^(\d+)_(p\d+)_([A-Za-z0-9_-]+)\.webp$", re.IGNORECASE)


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
                im = Image.fromarray(arr)

            out_path = page_dir / f"{panel}_{entity}.webp"
            im.save(out_path, "WEBP", quality=quality, method=5)
            print(f"Saved {out_path} ({tw}x{th}, {out_path.stat().st_size} bytes)")


if __name__ == "__main__":
    process_page_cutouts(Path("assets/pages/001"))
