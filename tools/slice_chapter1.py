"""
Slices intro.png, 002.png, and 003.png into RTL-ordered web-optimized WebP panels.
"""

from pathlib import Path
from PIL import Image, ImageDraw


def save_crop(src_img: Image.Image, box: tuple[int, int, int, int], out_path: Path, max_width: int = 1600, poly=None):
    out_path.parent.mkdir(parents=True, exist_ok=True)
    x0, y0, x1, y1 = box
    crop = src_img.crop((x0, y0, x1, y1)).convert("RGBA")
    if poly is not None:
        local_poly = [(px - x0, py - y0) for px, py in poly]
        mask = Image.new("L", crop.size, 0)
        ImageDraw.Draw(mask).polygon(local_poly, fill=255)
        crop.putalpha(mask)
    cw, ch = crop.size
    if cw > max_width:
        scale = max_width / cw
        crop = crop.resize((max_width, int(round(ch * scale))), Image.Resampling.LANCZOS)
    crop.save(out_path, "WEBP", quality=90, method=5)
    print(f"Saved {out_path} ({crop.size[0]}x{crop.size[1]})")


def main():
    # 1. intro.png (4093x5787)
    intro = Image.open("intro.png")
    save_crop(intro, (423, 455, 3656, 5307), Path("assets/pages/intro/splash.webp"), max_width=1400)

    # 2. 002.png (7016x9921) - RTL order
    p2 = Image.open("002.png")
    save_crop(p2, (3687, 1414, 6015, 5956), Path("assets/pages/002/p01.webp"), max_width=1200)
    save_crop(p2, (1002, 1147, 3667, 3687), Path("assets/pages/002/p02.webp"), max_width=1400)
    save_crop(p2, (1002, 3731, 3667, 5956), Path("assets/pages/002/p03.webp"), max_width=1400)
    save_crop(p2, (1002, 6001, 6015, 8507), Path("assets/pages/002/p04.webp"), max_width=1800)

    # 3. 003.png (7016x9921) - RTL order
    p3 = Image.open("003.png")
    # Top-right ("HEY" waving)
    save_crop(
        p3, (3485, 1414, 6015, 3824), Path("assets/pages/003/p01.webp"), max_width=1400,
        poly=[(3824, 1414), (6015, 1414), (6015, 3824), (3485, 3824)]
    )
    # Top-left ("HEY... HEYY...")
    save_crop(
        p3, (1002, 1414, 3794, 3824), Path("assets/pages/003/p02.webp"), max_width=1400,
        poly=[(1002, 1414), (3794, 1414), (3485, 3824), (1002, 3824)]
    )
    # Middle panoramic 3-panel strip
    save_crop(p3, (1002, 3858, 6015, 6158), Path("assets/pages/003/p03.webp"), max_width=2000)
    # Bottom wide panel
    save_crop(p3, (1002, 6160, 6015, 8507), Path("assets/pages/003/p04.webp"), max_width=1800)


if __name__ == "__main__":
    main()
