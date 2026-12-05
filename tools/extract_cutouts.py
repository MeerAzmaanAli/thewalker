"""
OpenCV-based 2.5D Manga Cutout & Background Inpainting Tool.

Extracts foreground character silhouettes/figures from flat manga panels
and reconstructs the occluded background using Telea inpainting so layers
can move independently in 2.5D parallax.
"""

from __future__ import annotations

from pathlib import Path
import cv2
import numpy as np
from PIL import Image


def extract_solid_figure(
    img_bgr: np.ndarray,
    roi: tuple[int, int, int, int],
    dark_thresh: int = 80,
    min_area: int = 3000,
) -> np.ndarray:
    """Extract a dark-inked foreground figure inside ROI using morphological opening + connected components."""
    x0, y0, x1, y1 = roi
    gray = cv2.cvtColor(img_bgr[y0:y1, x0:x1], cv2.COLOR_BGR2GRAY)
    dark = (gray < dark_thresh).astype(np.uint8) * 255

    # Break thin 1-3px railing/grid lines while keeping solid torso/limbs intact
    kernel_open = cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5))
    core = cv2.morphologyEx(dark, cv2.MORPH_OPEN, kernel_open)

    # Keep only large connected components (the character body)
    num, labels, stats, _ = cv2.connectedComponentsWithStats(core, connectivity=8)
    mask_roi = np.zeros_like(dark)
    for i in range(1, num):
        if stats[i, cv2.CC_STAT_AREA] >= min_area:
            mask_roi[labels == i] = 255

    # Recover fine edges (hair spikes, fingers, baton) connected to the core
    dilated_core = cv2.dilate(mask_roi, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
    refined = cv2.bitwise_and(dark, dilated_core)
    refined = cv2.GaussianBlur(refined, (3, 3), 0)

    full_mask = np.zeros(img_bgr.shape[:2], dtype=np.uint8)
    full_mask[y0:y1, x0:x1] = refined
    return full_mask


def extract_grabcut_figure(
    img_bgr: np.ndarray,
    roi: tuple[int, int, int, int],
    iters: int = 5,
) -> np.ndarray:
    """Extract a textured/screentoned character using OpenCV GrabCut."""
    x0, y0, x1, y1 = roi
    mask = np.zeros(img_bgr.shape[:2], dtype=np.uint8)
    bgd_model = np.zeros((1, 65), np.float64)
    fgd_model = np.zeros((1, 65), np.float64)
    rect = (x0, y0, x1 - x0, y1 - y0)
    cv2.grabCut(img_bgr, mask, rect, bgd_model, fgd_model, iters, cv2.GC_INIT_WITH_RECT)
    fg = np.where((mask == cv2.GC_FGD) | (mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    fg = cv2.GaussianBlur(fg, (3, 3), 0)
    return fg


def save_layer_pair(src_webp: Path, masks: list[tuple[str, np.ndarray]], out_dir: Path):
    bgr = cv2.imread(str(src_webp), cv2.IMREAD_COLOR)
    h, w = bgr.shape[:2]
    combined_mask = np.zeros((h, w), dtype=np.uint8)

    for suffix, mask in masks:
        combined_mask = cv2.bitwise_or(combined_mask, (mask > 40).astype(np.uint8) * 255)
        rgba = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGBA)
        rgba[:, :, 3] = mask
        out_path = out_dir / f"{src_webp.stem}_{suffix}.webp"
        Image.fromarray(rgba).save(out_path, "WEBP", quality=92)
        print(f"Saved cutout: {out_path}")

    # Reconstruct background behind cutouts using Telea inpainting
    inpaint_mask = cv2.dilate(combined_mask, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (9, 9)))
    bg_inpainted = cv2.inpaint(bgr, inpaint_mask, 7, cv2.INPAINT_TELEA)
    bg_rgba = cv2.cvtColor(bg_inpainted, cv2.COLOR_BGR2RGBA)
    out_bg = out_dir / f"{src_webp.stem}_bg.webp"
    Image.fromarray(bg_rgba).save(out_bg, "WEBP", quality=92)
    print(f"Saved inpainted bg: {out_bg}")


if __name__ == "__main__":
    out_dir = Path("assets/pages/001")

    # 1. Panel 1 (p01.webp): Stalker on left + Runner on right
    p01_bgr = cv2.imread(str(out_dir / "p01.webp"), cv2.IMREAD_COLOR)
    p01_stalker = extract_solid_figure(p01_bgr, (170, 115, 360, 525), dark_thresh=85, min_area=2000)
    p01_runner = extract_grabcut_figure(p01_bgr, (950, 10, 1700, 615), iters=5)
    save_layer_pair(out_dir / "p01.webp", [("stalker", p01_stalker), ("runner", p01_runner)], out_dir)

    # 2. Panel 5 (p05.webp, "FOUND YA"): Stalker in doorway on left
    p05_bgr = cv2.imread(str(out_dir / "p05.webp"), cv2.IMREAD_COLOR)
    p05_stalker = extract_solid_figure(p05_bgr, (180, 420, 640, 1700), dark_thresh=85, min_area=5000)
    save_layer_pair(out_dir / "p05.webp", [("stalker", p05_stalker)], out_dir)
