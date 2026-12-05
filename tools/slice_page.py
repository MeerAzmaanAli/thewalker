"""
Generalized Manga Page Slicer for The Walkers Pipeline.

Extracts individual panels (rectangular or polygon/diagonal-masked) from a
high-res Clip Studio Paint page export into web-optimized WebP images, and
outputs panel metadata (dimensions, aspect ratio) for chapter JSON authoring.
"""

from __future__ import annotations

import json
from pathlib import Path
from PIL import Image, ImageDraw


# Panel definitions for 001.png (7016x9921) in Right-to-Left (RTL) manga order
# Polygons are in page pixel coordinates: [(x, y), ...]
PAGE_001_PANELS = [
    {
        "id": "p01",
        "name": "Rooftop Pursuit",
        "polygon": [(1002, 1415), (6015, 1415), (6015, 3133), (1002, 3133)],
    },
    {
        "id": "p02",
        "name": "Alleyway Breath (Row 2 Right)",
        # Band 1 right side: diagonal left edge from (3719,3178) to (2694,5465)
        "polygon": [(3719, 3178), (6015, 3178), (6015, 5465), (2694, 5465)],
    },
    {
        "id": "p03",
        "name": "Trapped & Whistling (Row 2 Left)",
        # Band 1: y=3178..5465, x=1002..6015. Diagonal right edge from (3650,3178) to (2540,5465)
        "polygon": [(1002, 3178), (3652, 3178), (2542, 5465), (1002, 5465)],
    },
    {
        "id": "p04",
        "name": "Found Ya (Row 3 Right)",
        "polygon": [(4014, 5510), (6015, 5510), (6015, 8507), (4014, 8507)],
    },
    {
        "id": "p05",
        "name": "The Masked Stalker (Row 3 Left)",
        "polygon": [(1002, 5510), (3997, 5510), (3997, 8507), (1002, 8507)],
    },
]


def slice_page(
    source_path: Path,
    out_dir: Path,
    panels: list[dict],
    max_width: int = 1800,
    quality: int = 90,
) -> list[dict]:
    out_dir.mkdir(parents=True, exist_ok=True)
    src = Image.open(source_path).convert("RGBA")
    manifest = []

    for spec in panels:
        poly = spec["polygon"]
        xs = [p[0] for p in poly]
        ys = [p[1] for p in poly]
        x0, y0, x1, y1 = min(xs), min(ys), max(xs), max(ys)

        crop = src.crop((x0, y0, x1, y1))

        # Apply polygon alpha mask so diagonal panels have clean transparent gutters
        local_poly = [(px - x0, py - y0) for px, py in poly]
        mask = Image.new("L", crop.size, 0)
        ImageDraw.Draw(mask).polygon(local_poly, fill=255)
        crop.putalpha(mask)

        # Resize for web performance while keeping sharp screentones
        cw, ch = crop.size
        if cw > max_width:
            scale = max_width / cw
            crop = crop.resize((max_width, int(round(ch * scale))), Image.Resampling.LANCZOS)

        out_file = out_dir / f"{spec['id']}.webp"
        crop.save(out_file, "WEBP", quality=quality, method=6)

        manifest.append({
            "id": spec["id"],
            "name": spec["name"],
            "file": str(out_file).replace("\\", "/"),
            "width": crop.size[0],
            "height": crop.size[1],
            "aspect": round(crop.size[0] / crop.size[1], 4),
        })
        print(f"Saved {out_file} ({crop.size[0]}x{crop.size[1]})")

    manifest_path = out_dir / "manifest.json"
    manifest_path.write_text(json.dumps(manifest, indent=2), encoding="utf-8")
    return manifest


if __name__ == "__main__":
    slice_page(Path("001.png"), Path("assets/pages/001"), PAGE_001_PANELS)
