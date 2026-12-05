"""
Clean 2.5D Sticker & Background Plate Builder for Panel 1 (p01.webp, 1800x617).

1. Extracts Stalker sticker (solid silhouette + baton)
2. Extracts Runner sticker using polygon-seeded GrabCut (preserving head, limbs, shoes)
3. Reconstructs Background plate by cloning the repeating rooftop railing & floor
   pattern from the unobstructed middle region, avoiding blurry inpaint smears.
"""

from pathlib import Path
import cv2
import numpy as np
from PIL import Image


def build_p01_layers():
    out_dir = Path("assets/pages/001")
    bgr = cv2.imread(str(out_dir / "p01.webp"), cv2.IMREAD_COLOR)
    h, w = bgr.shape[:2]  # 617 x 1800

    # --- 1. STALKER STICKER (left: x 170..355, y 120..520) ---
    gray = cv2.cvtColor(bgr, cv2.COLOR_BGR2GRAY)
    s_roi = gray[120:520, 170:355]
    dark = (s_roi < 85).astype(np.uint8) * 255
    core = cv2.morphologyEx(dark, cv2.MORPH_OPEN, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (5, 5)))
    num, labels, stats, _ = cv2.connectedComponentsWithStats(core, connectivity=8)
    s_core = np.zeros_like(dark)
    for i in range(1, num):
        if stats[i, cv2.CC_STAT_AREA] >= 1800:
            s_core[labels == i] = 255
    dil = cv2.dilate(s_core, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (15, 15)))
    s_refined = cv2.bitwise_and(dark, dil)
    # Also keep the thin white-outlined baton extending left-down from hand
    stalker_mask = np.zeros((h, w), dtype=np.uint8)
    stalker_mask[120:520, 170:355] = cv2.GaussianBlur(s_refined, (3, 3), 0)

    stalker_rgba = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGBA)
    stalker_rgba[:, :, 3] = stalker_mask
    Image.fromarray(stalker_rgba).save(out_dir / "p01_stalker.webp", "WEBP", quality=92)

    # --- 2. RUNNER STICKER (right: polygon-seeded GrabCut) ---
    gc_mask = np.full((h, w), cv2.GC_BGD, dtype=np.uint8)
    # Broad probable-foreground polygon around the runner
    runner_outer = np.array([
        [1240, 2], [1560, 2], [1600, 140], [1695, 360], [1670, 440],
        [1520, 440], [1510, 616], [1340, 616], [1370, 430], [1160, 480],
        [1040, 580], [965, 550], [990, 440], [1130, 390], [1190, 280],
        [1250, 150]
    ], dtype=np.int32)
    cv2.fillPoly(gc_mask, [runner_outer], cv2.GC_PR_FGD)

    # Definite foreground seeds on head, torso, arms, legs
    fg_polys = [
        np.array([[1350, 18], [1485, 18], [1495, 125], [1345, 125]], dtype=np.int32),  # head
        np.array([[1285, 125], [1525, 125], [1455, 345], [1255, 315]], dtype=np.int32), # torso
        np.array([[1010, 470], [1280, 345], [1310, 405], [1055, 535]], dtype=np.int32), # back leg
        np.array([[1385, 340], [1490, 360], [1465, 610], [1375, 610]], dtype=np.int32), # front leg
        np.array([[1510, 175], [1655, 370], [1615, 405], [1485, 225]], dtype=np.int32), # right arm
    ]
    for p in fg_polys:
        cv2.fillPoly(gc_mask, [p], cv2.GC_FGD)

    # Definite background on speech bubble so it stays separate from runner
    cv2.circle(gc_mask, (1055, 180), 155, int(cv2.GC_BGD), -1)
    cv2.circle(gc_mask, (875, 455), 145, int(cv2.GC_BGD), -1)

    bgd_m = np.zeros((1, 65), np.float64)
    fgd_m = np.zeros((1, 65), np.float64)
    cv2.grabCut(bgr, gc_mask, None, bgd_m, fgd_m, 6, cv2.GC_INIT_WITH_MASK)
    r_bin = np.where((gc_mask == cv2.GC_FGD) | (gc_mask == cv2.GC_PR_FGD), 255, 0).astype(np.uint8)
    # Keep largest connected component(s) to remove stray noise
    num_r, lab_r, st_r, _ = cv2.connectedComponentsWithStats(r_bin, connectivity=8)
    r_clean = np.zeros_like(r_bin)
    for i in range(1, num_r):
        if st_r[i, cv2.CC_STAT_AREA] >= 1500:
            r_clean[lab_r == i] = 255
    r_clean = cv2.GaussianBlur(r_clean, (3, 3), 0)

    runner_rgba = cv2.cvtColor(bgr, cv2.COLOR_BGR2RGBA)
    runner_rgba[:, :, 3] = r_clean
    Image.fromarray(runner_rgba).save(out_dir / "p01_runner.webp", "WEBP", quality=92)

    # --- 3. CLEAN BACKGROUND PLATE (clone unobstructed middle strip over stalker & runner) ---
    bg = bgr.copy()
    # Unobstructed rooftop railing + floor strip is x = 390..700 (310px wide)
    patch = bgr[:, 390:700].copy()

    # Replace stalker region (x 170..360) with cloned patch + soft edge blend
    bg[:, 170:360] = patch[:, :190]
    # Replace runner region (x 1220..1720) with tiled patch (skipping speech bubbles x 720..1210)
    # Actually only replace pixels inside runner's dilated mask so speech bubbles & skyline stay intact!
    r_dil = cv2.dilate((r_clean > 30).astype(np.uint8) * 255, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (19, 19)))
    tiled = np.hstack([patch] * 6)[:, :w]
    alpha_r = (cv2.GaussianBlur(r_dil, (15, 15), 0) / 255.0)[:, :, None]
    bg = (tiled * alpha_r + bg * (1.0 - alpha_r)).astype(np.uint8)

    # Soft-blend stalker region too using dilated stalker mask
    s_dil = cv2.dilate((stalker_mask > 30).astype(np.uint8) * 255, cv2.getStructuringElement(cv2.MORPH_ELLIPSE, (17, 17)))
    alpha_s = (cv2.GaussianBlur(s_dil, (13, 13), 0) / 255.0)[:, :, None]
    bg_orig = bgr.copy()
    tiled_s = np.hstack([patch, patch, patch, patch, patch, patch])[:, :w]
    bg = (tiled_s * alpha_s + np.where(alpha_r > 0.01, bg, bg_orig) * (1.0 - alpha_s)).astype(np.uint8)

    bg_rgba = cv2.cvtColor(bg, cv2.COLOR_BGR2RGBA)
    Image.fromarray(bg_rgba).save(out_dir / "p01_bg.webp", "WEBP", quality=92)
    print("Built p01_stalker.webp, p01_runner.webp, p01_bg.webp")


if __name__ == "__main__":
    build_p01_layers()
