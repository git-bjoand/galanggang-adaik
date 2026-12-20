"""Preprocess character spritesheet, clean outdoor map moving elements, and generate animated pixel-art spritesheets."""

from __future__ import annotations

import math
import shutil
import sys
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parent.parent
OUT_ASSETS = ROOT / "public" / "assets"
OUT_ANIM = OUT_ASSETS / "anim"
OUT_OCCLUDERS = OUT_ASSETS / "occluders"
OUT_CHARACTERS = OUT_ASSETS / "characters"
OUT_DIALOG = OUT_ASSETS / "dialog"
OUT_SILAT = OUT_ASSETS / "silat"
OUT_ASSETS.mkdir(parents=True, exist_ok=True)
OUT_ANIM.mkdir(parents=True, exist_ok=True)
OUT_OCCLUDERS.mkdir(parents=True, exist_ok=True)
OUT_CHARACTERS.mkdir(parents=True, exist_ok=True)
OUT_DIALOG.mkdir(parents=True, exist_ok=True)
OUT_SILAT.mkdir(parents=True, exist_ok=True)


def detect_bands(mask: np.ndarray, min_gap: int = 5, min_span: int = 20) -> list[tuple[int, int]]:
    idx = np.where(mask)[0]
    if len(idx) == 0:
        return []
    splits = np.where(np.diff(idx) > min_gap)[0] + 1
    groups = np.split(idx, splits)
    return [(int(g[0]), int(g[-1])) for g in groups if (g[-1] - g[0] + 1) >= min_span]


def build_character_sheet(
    src_path: Path,
    out_path: Path,
    expected_rows: int = 5,
    expected_cols: int = 6,
) -> None:
    src = Image.open(src_path).convert("RGBA")
    arr = np.array(src)
    alpha = arr[:, :, 3] > 10

    row_bands = detect_bands(alpha.any(axis=1))
    col_bands = detect_bands(alpha.any(axis=0))
    if len(row_bands) != expected_rows or len(col_bands) != expected_cols:
        raise RuntimeError(
            f"{src_path}: expected {expected_rows}x{expected_cols} sprite bands, "
            f"got {len(row_bands)}x{len(col_bands)}"
        )

    cell_w, cell_h = 32, 48
    max_w, max_h = 30, 44
    sheet = Image.new("RGBA", (cell_w * expected_cols, cell_h * expected_rows), (0, 0, 0, 0))

    for r, (y0, y1) in enumerate(row_bands):
        for c, (x0, x1) in enumerate(col_bands):
            patch = arr[y0 : y1 + 1, x0 : x1 + 1]
            pa = patch[:, :, 3] > 10
            py = np.where(pa.any(axis=1))[0]
            px = np.where(pa.any(axis=0))[0]
            if len(py) == 0 or len(px) == 0:
                continue
            cropped = Image.fromarray(
                patch[py[0] : py[-1] + 1, px[0] : px[-1] + 1], mode="RGBA"
            )
            cw, ch = cropped.size
            scale = min(max_w / cw, max_h / ch)
            nw = max(1, int(round(cw * scale)))
            nh = max(1, int(round(ch * scale)))

            resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
            r_arr = np.array(resized)
            mask = r_arr[:, :, 3] >= 110
            r_arr[:, :, 3] = np.where(mask, 255, 0)
            clean = Image.fromarray(r_arr, mode="RGBA")

            dest_x = c * cell_w + (cell_w - nw) // 2
            dest_y = r * cell_h + (cell_h - 1 - nh)
            sheet.paste(clean, (dest_x, dest_y), clean)

    out_path.parent.mkdir(parents=True, exist_ok=True)
    sheet.save(out_path)
    print(f"Saved {out_path} ({sheet.size})")


def prepare_all_character_sheets() -> None:
    char_root = ROOT / "assets" / "character"
    sources = sorted(char_root.glob("*/ingame/*.png"))
    if not sources:
        raise RuntimeError(f"No character ingame sheets found under {char_root}")

    for src_path in sources:
        char_id = src_path.parent.parent.name
        out_path = OUT_CHARACTERS / f"{char_id}-sheet.png"
        build_character_sheet(src_path, out_path, expected_rows=5, expected_cols=6)
        if char_id == "rizal":
            legacy_out = OUT_ASSETS / "rizal-sheet.png"
            shutil.copy2(out_path, legacy_out)
            print(f"Synced legacy {legacy_out}")


def prepare_dialog_portraits(max_height: int = 640) -> None:
    char_root = ROOT / "assets" / "character"
    sources = sorted(char_root.glob("*/dialog/*.png"))
    if not sources:
        raise RuntimeError(f"No character dialog portraits found under {char_root}")

    count = 0
    for src_path in sources:
        char_id = src_path.parent.parent.name
        out_dir = OUT_DIALOG / char_id
        out_dir.mkdir(parents=True, exist_ok=True)
        out_path = out_dir / src_path.name

        im = Image.open(src_path).convert("RGBA")
        if im.height > max_height:
            new_w = max(1, int(round(im.width * (max_height / im.height))))
            im = im.resize((new_w, max_height), Image.Resampling.LANCZOS)
        im.save(out_path)
        count += 1

    print(f"Saved {count} dialog portraits under {OUT_DIALOG}")


def prepare_silat_sheets() -> None:
    silat_root = ROOT / "assets" / "silat"
    specs = [
        (silat_root / "rizalSilat.png", OUT_SILAT / "rizal-silat-sheet.png"),
        (silat_root / "makSatiSilat.png", OUT_SILAT / "mak-sati-silat-sheet.png"),
    ]
    cell_w, cell_h = 96, 112
    max_w, max_h = 90, 104

    loaded: list[tuple[Path, np.ndarray, list[tuple[int, int]]]] = []
    global_max_h = 1
    global_max_w = 1
    for src_path, out_path in specs:
        arr = np.array(Image.open(src_path).convert("RGBA"))
        alpha = arr[:, :, 3] > 10
        row_bands = detect_bands(alpha.any(axis=1))
        col_bands = detect_bands(alpha.any(axis=0))
        if len(row_bands) != 1 or len(col_bands) != 6:
            raise RuntimeError(
                f"{src_path}: expected 1x6 silat poses, got {len(row_bands)}x{len(col_bands)}"
            )
        y0, y1 = row_bands[0]
        global_max_h = max(global_max_h, y1 - y0 + 1)
        for x0, x1 in col_bands:
            global_max_w = max(global_max_w, x1 - x0 + 1)
        loaded.append((out_path, arr, col_bands))

    uniform_scale = min(max_w / global_max_w, max_h / global_max_h)

    for out_path, arr, col_bands in loaded:
        sheet = Image.new("RGBA", (cell_w * 6, cell_h), (0, 0, 0, 0))
        for c, (x0, x1) in enumerate(col_bands):
            patch = arr[:, x0 : x1 + 1]
            pa = patch[:, :, 3] > 10
            py = np.where(pa.any(axis=1))[0]
            px = np.where(pa.any(axis=0))[0]
            if len(py) == 0 or len(px) == 0:
                continue
            cropped = Image.fromarray(
                patch[py[0] : py[-1] + 1, px[0] : px[-1] + 1], mode="RGBA"
            )
            cw, ch = cropped.size
            nw = max(1, int(round(cw * uniform_scale)))
            nh = max(1, int(round(ch * uniform_scale)))
            resized = cropped.resize((nw, nh), Image.Resampling.LANCZOS)
            r_arr = np.array(resized)
            r_arr[:, :, 3] = np.where(r_arr[:, :, 3] >= 110, 255, 0)
            clean = Image.fromarray(r_arr, mode="RGBA")
            dest_x = c * cell_w + (cell_w - nw) // 2
            dest_y = cell_h - 2 - nh
            sheet.paste(clean, (dest_x, dest_y), clean)

        out_path.parent.mkdir(parents=True, exist_ok=True)
        sheet.save(out_path)
        print(f"Saved {out_path} ({sheet.size})")


def prepare_character_sheet() -> None:
    prepare_all_character_sheets()
    prepare_dialog_portraits()
    prepare_silat_sheets()


def dilate_mask(mask: np.ndarray, radius: int = 1) -> np.ndarray:
    h, w = mask.shape
    out = mask.copy()
    for dy in range(-radius, radius + 1):
        for dx in range(-radius, radius + 1):
            if dx == 0 and dy == 0:
                continue
            y0 = max(0, dy)
            y1 = min(h, h + dy)
            x0 = max(0, dx)
            x1 = min(w, w + dx)
            out[y0:y1, x0:x1] |= mask[y0 - dy : y1 - dy, x0 - dx : x1 - dx]
    return out


def remove_flag_indo_cloth(arr: np.ndarray) -> None:
    """Cleanly texture-clone dirt & grass behind Merah Putih cloth while preserving shaft (x<=672)."""
    orig = arr.copy()
    # Flag cloth spans x: 673..712, y: 362..410.
    # Clean horizontal dirt-to-grass bands exist at x: 644..665 (left) and x: 713..729 (right).
    left_strip = orig[362:411, 646:664]   # width 18
    right_strip = orig[362:411, 713:729]  # width 16
    combined = np.concatenate([left_strip, right_strip, left_strip[:, ::-1]], axis=1)
    for y in range(362, 411):
        row_idx = y - 362
        for x in range(673, 713):
            arr[y, x] = combined[row_idx, (x - 673) % combined.shape[1]]
    # Also clean any red/white cloth bleed pixel on the immediate right border of the pole shaft (x=672)
    for y in range(362, 402):
        r, g, b = int(orig[y, 672, 0]), int(orig[y, 672, 1]), int(orig[y, 672, 2])
        if (r > 150 and r - g > 40) or (r > 185 and g > 180 and b > 175):
            arr[y, 672] = orig[415, 672]


def is_marawa_pixel(rgb: np.ndarray) -> np.ndarray:
    """Detect yellow/red/black/dark-outline Marawa cloth pixels (distinct from green grass/bamboo)."""
    r = rgb[:, :, 0].astype(np.int32)
    g = rgb[:, :, 1].astype(np.int32)
    b = rgb[:, :, 2].astype(np.int32)
    is_red = (r > 95) & (r - g > 25)
    is_yellow = (r > 165) & (g > 110) & (b < 115) & (r - b > 75) & (r >= g)
    is_dark = (r < 75) & (g < 68) & (b < 65) & ((g - r) < 12)
    is_brown_edge = (r > 65) & (r < 145) & (r > g + 8) & (b < 85)
    return is_red | is_yellow | is_dark | is_brown_edge


def remove_marawa_cloths(arr: np.ndarray) -> None:
    """Remove left & right Marawa cloth pixels cleanly by cloning adjacent bamboo & grass textures."""
    orig = arr.copy()
    # Clean grass donor patches near Gapura (strictly inside pure grass, away from pillar borders!)
    grass_l = orig[512:548, 814:822]
    grass_r = orig[512:548, 923:932]

    # --- Left Marawa: x 784..813, y 480..558 ---
    lx0, ly0, lx1, ly1 = 784, 480, 813, 558
    sub_l = orig[ly0:ly1, lx0:lx1]
    mask_l = is_marawa_pixel(sub_l)
    mask_l = dilate_mask(mask_l, 2)
    # Keep wooden pole stub & fence below intact (x >= 807, y >= 550) and fence posts (y >= 556)
    mask_l[550 - ly0 :, 807 - lx0 :] = False
    mask_l[556 - ly0 :, :] = False
    for ry in range(ly1 - ly0):
        y = ly0 + ry
        for rx in range(lx1 - lx0):
            if not mask_l[ry, rx]:
                continue
            x = lx0 + rx
            if x <= 797:
                arr[y, x] = orig[y, x - 14]
            else:
                arr[y, x] = grass_l[ry % grass_l.shape[0], rx % grass_l.shape[1]]

    # --- Right Marawa: x 933..963, y 480..558 ---
    # Behind the Right Marawa (x: 935..959, y: 480..556) is pure grass; x >= 960 is bamboo tip.
    rx0, ry0, rx1, ry1 = 933, 480, 963, 558
    sub_r = orig[ry0:ry1, rx0:rx1]
    mask_r = is_marawa_pixel(sub_r)
    mask_r = dilate_mask(mask_r, 2)
    # Also ensure full interior swath x: 937..956, y: 480..556 is clean grass (zero residual edge lines)
    mask_r[0 : 556 - ry0, 937 - rx0 : 956 - rx0] = True
    # Keep wooden pole stub & fence intact (x <= 939, y >= 550) and fence below (y >= 556)
    mask_r[550 - ry0 :, : 940 - rx0] = False
    mask_r[556 - ry0 :, :] = False
    for ry in range(ry1 - ry0):
        y = ry0 + ry
        for rx in range(rx1 - rx0):
            if not mask_r[ry, rx]:
                continue
            x = rx0 + rx
            if x >= 959:
                arr[y, x] = orig[y, min(1023, x + 10)]
            else:
                arr[y, x] = grass_r[ry % grass_r.shape[0], rx % grass_r.shape[1]]


def remove_waterwheel(arr: np.ndarray) -> None:
    """Cleanly remove static waterwheel (cx=121, cy=599, r=38) and restore grass, earthen bank & pure river behind it."""
    orig = arr.copy()
    # Donor patches sampled from clean adjacent pixels (avoiding old splash foam at x=163..173!)
    grass_patch = orig[536:555, 86:146]   # clean bright grass north of wheel
    bank_patch = orig[594:610, 174:206]   # clean earthen river bank east of wheel
    water_patch = orig[611:632, 176:212]  # pure clean blue river water (no old foam)

    cx, cy = 121.0, 599.0
    for y in range(556, 636):
        for x in range(79, 174):
            dx = x - cx
            dy = y - cy
            in_wheel = (dx * dx + dy * dy) <= (40.5 * 40.5)
            in_lower_splash = y >= 605 and (78 <= x <= 173) and (y <= 632)
            if not (in_wheel or in_lower_splash):
                continue

            t = max(0.0, min(1.0, (x - 79) / 30.0))
            grass_end = int(round(572 + t * 22))
            bank_end = int(round(585 + t * 25))

            if y < grass_end:
                arr[y, x] = grass_patch[(y - 556) % grass_patch.shape[0], (x - 79) % grass_patch.shape[1]]
            elif y < bank_end:
                by = int((y - grass_end) * bank_patch.shape[0] / max(1, bank_end - grass_end))
                by = min(bank_patch.shape[0] - 1, by)
                arr[y, x] = bank_patch[by, (x - 79) % bank_patch.shape[1]]
            else:
                wy = min(water_patch.shape[0] - 1, max(0, y - 610))
                arr[y, x] = water_patch[wy, (x - 79) % water_patch.shape[1]]


def prepare_outdoor_map() -> Image.Image:
    src = Image.open(ROOT / "main-map-galanggang.jpeg").convert("RGB")
    resized = src.resize((1024, 1024), Image.Resampling.LANCZOS)
    arr = np.array(resized)

    remove_flag_indo_cloth(arr)
    remove_marawa_cloths(arr)
    remove_waterwheel(arr)

    cleaned = Image.fromarray(arr, mode="RGB")
    out_path = OUT_ASSETS / "outdoor-map.jpg"
    cleaned.save(out_path, quality=93, optimize=True)
    print(f"Saved cleaned {out_path} ({cleaned.size})")
    return cleaned


def add_pixel_outline(img: Image.Image, outline_rgba: tuple[int, int, int, int]) -> Image.Image:
    """Add crisp 1px pixel-art dark outline around opaque pixels."""
    arr = np.array(img)
    alpha = arr[:, :, 3] > 0
    h, w = alpha.shape
    border = np.zeros_like(alpha)
    for dy, dx in [(-1, 0), (1, 0), (0, -1), (0, 1)]:
        y0 = max(0, dy)
        y1 = min(h, h + dy)
        x0 = max(0, dx)
        x1 = min(w, w + dx)
        border[y0:y1, x0:x1] |= alpha[y0 - dy : y1 - dy, x0 - dx : x1 - dx]
    outline_mask = border & (~alpha)
    out = arr.copy()
    out[outline_mask] = outline_rgba
    return Image.fromarray(out, mode="RGBA")


def generate_flag_indo_sheet() -> None:
    """8-frame 44x52 Merah Putih flag waving smoothly to the right of the flagpole."""
    fw, fh, frames = 44, 52, 8
    sheet = Image.new("RGBA", (fw * frames, fh), (0, 0, 0, 0))

    # Exact map-matched Merah Putih palette
    red_hi = (224, 48, 46, 255)
    red_mid = (198, 34, 34, 255)
    red_sh = (146, 24, 24, 255)
    wht_hi = (248, 248, 245, 255)
    wht_mid = (222, 224, 228, 255)
    wht_sh = (176, 180, 188, 255)
    outline = (62, 32, 24, 255)

    for f in range(frames):
        phase = (f / frames) * 2.0 * math.pi
        frame = Image.new("RGBA", (fw, fh), (0, 0, 0, 0))
        px = frame.load()

        cloth_len = 37
        cloth_h = 26
        for x in range(1, 1 + cloth_len):
            u = (x - 1) / (cloth_len - 1)  # 0 at pole -> 1 at fly tip
            # Gentle downward droop + travelling wind wave
            droop = 11.5 * (u ** 1.15)
            wave = math.sin(u * 4.4 - phase) * (1.2 + 3.0 * u)
            # Slope of wave determines fold shading
            slope = math.cos(u * 4.4 - phase) * (0.4 + 0.85 * u)

            top_y = int(round(6 + droop + wave))
            # Slightly narrower tail flare at tip
            h_here = int(round(cloth_h - 1.5 * u + math.sin(u * 3.0 - phase) * 0.8))
            mid_y = top_y + h_here // 2
            bot_y = top_y + h_here

            for y in range(max(1, top_y), min(fh - 1, bot_y)):
                is_red = y < mid_y
                # Diagonal fold highlight/shadow
                fold_val = slope + 0.15 * math.sin((y - top_y) * 0.25 - u * 3.0 + phase)
                if is_red:
                    col = red_hi if fold_val > 0.3 else (red_sh if fold_val < -0.35 else red_mid)
                else:
                    col = wht_hi if fold_val > 0.25 else (wht_sh if fold_val < -0.3 else wht_mid)
                px[x, y] = col

        frame = add_pixel_outline(frame, outline)
        sheet.paste(frame, (f * fw, 0))

    out_path = OUT_ANIM / "flag-indo.png"
    sheet.save(out_path)
    print(f"Saved {out_path} ({sheet.size})")


def generate_marawa_sheets() -> None:
    """8-frame 36x80 graceful tapered Minang Marawa pennants (Yellow-Red-Black) on slender poles."""
    fw, fh, frames = 36, 80, 8

    yel_hi = (246, 206, 86, 255)
    yel_mid = (224, 170, 46, 255)
    red_hi = (208, 46, 36, 255)
    red_mid = (164, 28, 24, 255)
    blk_hi = (68, 54, 48, 255)
    blk_mid = (38, 30, 27, 255)
    pole_col = (118, 82, 50, 255)
    pole_dark = (74, 48, 28, 255)
    outline = (43, 30, 22, 255)

    for side in ("left", "right"):
        sheet = Image.new("RGBA", (fw * frames, fh), (0, 0, 0, 0))
        phase_offset = 0.0 if side == "left" else math.pi * 0.65

        for f in range(frames):
            phase = (f / frames) * 2.0 * math.pi + phase_offset
            frame = Image.new("RGBA", (fw, fh), (0, 0, 0, 0))
            px = frame.load()

            y_bot = 74
            y_top = 6
            span = y_bot - y_top

            for y in range(y_top, y_bot + 1):
                v = (y_bot - y) / span  # 0 at bottom pole -> 1 at top tip
                # Graceful outward curve of bamboo Marawa pole
                curve_out = 12.0 * (v ** 1.7)
                # Flutter increases smoothly toward tip
                flutter = math.sin(v * 5.0 - phase) * (0.5 + 2.6 * (v ** 1.15))
                shade = math.cos(v * 5.0 - phase)

                # Taper smoothly to a sharp elegant pennant tip at top AND slight diagonal cut at bottom
                if v > 0.72:
                    t_tip = (v - 0.72) / 0.28
                    half_w = max(0.8, (1.0 - t_tip ** 1.25) * 6.8)
                elif v < 0.08:
                    half_w = 5.2 + (v / 0.08) * 1.6
                else:
                    half_w = 6.8 - 0.8 * v

                if side == "left":
                    pole_x = int(round(27.5 - curve_out + flutter * 0.45))
                    center_x = 24.0 - curve_out + flutter
                else:
                    pole_x = int(round(8.5 + curve_out - flutter * 0.45))
                    center_x = 12.0 + curve_out - flutter

                x0 = int(round(center_x - half_w))
                x1 = int(round(center_x + half_w))
                w_here = max(1, x1 - x0 + 1)

                # Diagonal bottom hem matching authentic Marawa cut
                for x in range(max(1, x0), min(fw - 1, x1 + 1)):
                    t = (x - x0) / w_here
                    band = t if side == "left" else (1.0 - t)
                    if y > 68 and (1.0 - band) * 5.5 < (y - 68):
                        continue
                    if band < 0.34:
                        col = yel_hi if shade > -0.05 else yel_mid
                    elif band < 0.68:
                        col = red_hi if shade > -0.05 else red_mid
                    else:
                        col = blk_hi if shade > 0.1 else blk_mid
                    px[x, y] = col

                # Slender curved bamboo pole hugging the inner edge
                if 2 <= pole_x < fw - 2 and y >= y_top + 2:
                    px[pole_x, y] = pole_col if (y % 4 != 0) else pole_dark

            # Short lower pole shaft entering fence
            base_px = 27 if side == "left" else 8
            for y in range(74, 79):
                px[base_px, y] = pole_col
                px[base_px + (1 if side == "left" else -1), y] = pole_dark

            frame = add_pixel_outline(frame, outline)
            sheet.paste(frame, (f * fw, 0))

        out_path = OUT_ANIM / f"marawa-{side}.png"
        sheet.save(out_path)
        print(f"Saved {out_path} ({sheet.size})")


def generate_waterwheel_sheet() -> None:
    """8-frame 84x84 smoothly rotating wooden Kincir Air + animated bottom water splash + stationary front axle post."""
    fw, fh, frames = 84, 84, 8
    sheet = Image.new("RGBA", (fw * frames, fh), (0, 0, 0, 0))

    # Map-matched warm wooden wheel colors
    wood_hi = (176, 114, 62, 255)
    wood_mid = (142, 86, 44, 255)
    wood_dark = (96, 54, 26, 255)
    wood_deep = (68, 38, 22, 255)
    outline = (43, 30, 22, 255)
    foam_hi = (238, 248, 252, 255)
    foam_mid = (164, 214, 232, 255)
    foam_soft = (112, 178, 206, 205)

    cx, cy = 42.0, 42.0
    r_outer = 37.0
    r_inner = 29.0
    r_hub = 8.5

    for f in range(frames):
        # 8 spokes => 45 deg per spoke; step 5.625 deg per frame for seamless rotation
        base_angle = (f / frames) * (math.pi / 4.0)
        frame = Image.new("RGBA", (fw, fh), (0, 0, 0, 0))
        draw = ImageDraw.Draw(frame)

        # 1. Back shadow rim (gives 3/4 depth like the map artwork)
        for y in range(2, fh - 2):
            for x in range(2, fw - 2):
                dx = (x - (cx + 1.5))
                dy = (y - (cy - 1.5))
                dist = math.hypot(dx, dy)
                if r_inner - 1.0 <= dist <= r_outer + 0.6 and y <= 75:
                    frame.putpixel((x, y), wood_deep)

        # 2. Rotating wooden paddles / buckets recessed cleanly inside outer rim (16 slats)
        num_paddles = 16
        for i in range(num_paddles):
            ang = base_angle + i * (2.0 * math.pi / num_paddles)
            p0 = (cx + math.cos(ang) * (r_inner - 0.5), cy + math.sin(ang) * (r_inner - 0.5))
            p1 = (cx + math.cos(ang) * (r_outer - 1.5), cy + math.sin(ang) * (r_outer - 1.5))
            draw.line([p0, p1], fill=outline, width=3)
            draw.line([p0, p1], fill=wood_dark, width=1)

        # 3. 8 Rotating spokes
        num_spokes = 8
        for i in range(num_spokes):
            ang = base_angle + i * (2.0 * math.pi / num_spokes)
            x1 = cx + math.cos(ang) * (r_inner + 1.0)
            y1 = cy + math.sin(ang) * (r_inner + 1.0)
            draw.line([(cx, cy), (x1, y1)], fill=outline, width=6)
            draw.line([(cx, cy), (x1, y1)], fill=wood_mid, width=4)
            # Highlight edge on top/left side of spoke
            nx, ny = -math.sin(ang) * 0.9, math.cos(ang) * 0.9
            draw.line([(cx + nx, cy + ny), (x1 + nx, y1 + ny)], fill=wood_hi, width=1)

        # 4. Crisp pixel wooden outer & inner rings
        for y in range(2, fh - 2):
            for x in range(2, fw - 2):
                dx = x - cx
                dy = y - cy
                dist = math.hypot(dx, dy)
                # Clip bottom slightly at river waterline y=76
                if y > 76:
                    continue
                if r_inner <= dist <= r_outer:
                    if dist >= r_outer - 1.3 or dist <= r_inner + 1.2:
                        col = outline
                    elif dist >= r_outer - 3.6:
                        col = wood_hi if dy < 4 else wood_mid
                    elif dist <= r_inner + 3.2:
                        col = wood_dark
                    else:
                        col = wood_mid if (dx + dy) < 8 else wood_dark
                    frame.putpixel((x, y), col)
                elif dist <= r_hub:
                    col = outline if dist >= r_hub - 1.3 else (wood_hi if dy < 0 else wood_mid)
                    frame.putpixel((x, y), col)

        # 5. Stationary front wooden A-frame / vertical support post & square hub (matches original map!)
        # Post sits at x: 36..48, y: 40..77
        draw.rectangle([36, 40, 48, 77], fill=outline)
        draw.rectangle([38, 42, 46, 76], fill=wood_mid)
        draw.rectangle([38, 42, 40, 76], fill=wood_hi)
        draw.rectangle([44, 42, 46, 76], fill=wood_dark)
        # Square axle cap
        draw.rectangle([37, 37, 47, 47], fill=outline)
        draw.rectangle([39, 39, 45, 45], fill=wood_hi)
        draw.rectangle([40, 40, 44, 44], fill=wood_dark)

        # 6. Animated water foam & splashes at bottom & climbing paddles
        splash_phase = f / frames
        # Bottom waterline foam
        for sx in range(8, 76, 3):
            wave = int(round(math.sin(sx * 0.25 - splash_phase * 2 * math.pi) * 1.8))
            sy = 74 + wave
            if 0 <= sy < fh - 2:
                col = foam_hi if ((sx + f * 3) % 9 < 4) else foam_mid
                draw.rectangle([sx, sy, sx + 2, sy + 2], fill=col)

        # Rising/falling water droplets on left & right splash zones
        droplet_seeds = [
            (7, 56), (5, 62), (10, 68), (15, 72),
            (75, 58), (77, 65), (72, 70), (66, 73),
            (22, 75), (30, 76), (54, 76), (62, 74),
        ]
        for idx, (bx, by) in enumerate(droplet_seeds):
            shift = ((f + idx * 2) % frames) - 3
            dx = bx + (shift if bx > cx else -shift) // 2
            dy = by + ((f + idx) % 3) - 1
            if 1 <= dx < fw - 2 and 1 <= dy < fh - 2:
                c = foam_hi if (f + idx) % 2 == 0 else foam_soft
                draw.rectangle([dx, dy, dx + 2, dy + 1], fill=c)

        sheet.paste(frame, (f * fw, 0))

    out_path = OUT_ANIM / "waterwheel.png"
    sheet.save(out_path)
    print(f"Saved {out_path} ({sheet.size})")


def generate_waterfall_sheet() -> None:
    """4-frame 44x56 animated waterfall cascade + foam splash overlay for sawah inlet."""
    fw, fh, frames = 44, 56, 4
    sheet = Image.new("RGBA", (fw * frames, fh), (0, 0, 0, 0))

    foam_hi = (242, 250, 255, 235)
    foam_mid = (165, 224, 242, 210)
    cyan_streak = (118, 198, 226, 175)

    for f in range(frames):
        frame = Image.new("RGBA", (fw, fh), (0, 0, 0, 0))
        draw = ImageDraw.Draw(frame)
        scroll = f * 4

        # Diagonal-to-vertical cascade columns matching waterfall at (x: 20..64, y: 606..662)
        # Starts cleanly at the stone waterfall lip (local y=8 => world y=614) down to sawah splash (local y=46 => world y=652)
        for y in range(8, 45):
            t = (y - 8) / 36.0
            cx = 16.0 + t * 9.5
            for col_off in (-4, -1, 2, 5):
                sx = int(round(cx + col_off))
                pat = (y - scroll + col_off * 3) % 10
                if 0 <= sx < fw - 1:
                    if pat < 3:
                        draw.rectangle([sx, y, sx + 1, y], fill=foam_hi)
                    elif pat < 6:
                        draw.rectangle([sx, y, sx + 1, y], fill=foam_mid)
                    elif pat < 8:
                        draw.rectangle([sx, y, sx, y], fill=cyan_streak)

        # Bubbling splash pool at bottom (local y: 42..51 => world y: 648..657)
        for bx in range(15, 37, 3):
            bump = ((bx + f * 5) % 6) - 2
            by = 44 + (abs(bx - 26) // 4) + (1 if bump > 0 else 0)
            r = 2 if (bx + f) % 2 == 0 else 1
            col = foam_hi if (bx + f * 3) % 4 < 2 else foam_mid
            draw.rectangle([bx, by, bx + r, by + 1], fill=col)

        # Mist droplets popping upward near splash pool
        for i in range(4):
            mx = 17 + ((i * 6 + f * 3) % 18)
            my = 40 + ((f + i) % 3)
            draw.rectangle([mx, my, mx + 1, my + 1], fill=foam_hi)

        sheet.paste(frame, (f * fw, 0))

    out_path = OUT_ANIM / "waterfall.png"
    sheet.save(out_path)
    print(f"Saved {out_path} ({sheet.size})")


def flood_remove_background(
    rgb: np.ndarray,
    is_bg: np.ndarray,
    seeds: list[tuple[int, int]],
) -> np.ndarray:
    """Return boolean foreground mask after 4-connected flood-fill of `is_bg` pixels from `seeds`."""
    h, w = is_bg.shape
    removed = np.zeros((h, w), dtype=bool)
    stack: list[tuple[int, int]] = []
    for sx, sy in seeds:
        if 0 <= sx < w and 0 <= sy < h and is_bg[sy, sx] and not removed[sy, sx]:
            removed[sy, sx] = True
            stack.append((sx, sy))
    while stack:
        cx, cy = stack.pop()
        if cx > 0 and is_bg[cy, cx - 1] and not removed[cy, cx - 1]:
            removed[cy, cx - 1] = True
            stack.append((cx - 1, cy))
        if cx + 1 < w and is_bg[cy, cx + 1] and not removed[cy, cx + 1]:
            removed[cy, cx + 1] = True
            stack.append((cx + 1, cy))
        if cy > 0 and is_bg[cy - 1, cx] and not removed[cy - 1, cx]:
            removed[cy - 1, cx] = True
            stack.append((cx, cy - 1))
        if cy + 1 < h and is_bg[cy + 1, cx] and not removed[cy + 1, cx]:
            removed[cy + 1, cx] = True
            stack.append((cx, cy + 1))
    return ~removed


def border_seeds(w: int, h: int, include_bottom: bool = False) -> list[tuple[int, int]]:
    seeds: list[tuple[int, int]] = []
    for x in range(w):
        seeds.append((x, 0))
        if include_bottom:
            seeds.append((x, h - 1))
    for y in range(h):
        seeds.append((0, y))
        seeds.append((w - 1, y))
    return seeds


def is_ground_grass_or_dirt(rgb: np.ndarray) -> np.ndarray:
    """Classify grass, foliage, and sandy dirt path pixels (excluding dark outlines & red/silver/wood)."""
    r = rgb[:, :, 0].astype(np.int32)
    g = rgb[:, :, 1].astype(np.int32)
    b = rgb[:, :, 2].astype(np.int32)
    # Grass / bush / palm foliage (green dominant or bright yellow-green)
    is_green = (g >= r - 6) & (g >= b + 10) & (g > 55)
    # Sandy dirt path (warm bright ochre/tan: high r, mid-high g, low-mid b, not dark brown wood)
    is_dirt = (r >= 165) & (g >= 118) & (b <= 125) & (r - g >= 18) & (r - g <= 68) & (r - b >= 65)
    # Soft grass-dirt border blend (warm olive/khaki, brighter than dark pixel outlines)
    is_blend = (r >= 120) & (g >= 112) & (b <= 95) & (abs(r - g) <= 28) & ((r + g) >= 245)
    return is_green | is_dirt | is_blend


def save_rgba_occluder(name: str, rgb: np.ndarray, fg_mask: np.ndarray) -> None:
    h, w = fg_mask.shape
    rgba = np.zeros((h, w, 4), dtype=np.uint8)
    rgba[:, :, :3] = rgb
    rgba[:, :, 3] = np.where(fg_mask, 255, 0)
    out_path = OUT_OCCLUDERS / f"{name}.png"
    Image.fromarray(rgba, mode="RGBA").save(out_path)
    opaque_pct = 100.0 * float(fg_mask.sum()) / float(w * h)
    print(f"Saved {out_path} ({w}x{h}, opaque={opaque_pct:.1f}%)")


def keep_largest_component(mask: np.ndarray) -> np.ndarray:
    """Keep only the largest 8-connected foreground component to eliminate any stray floating specks."""
    h, w = mask.shape
    visited = np.zeros((h, w), dtype=bool)
    best_comp: list[tuple[int, int]] = []
    for y in range(h):
        for x in range(w):
            if not mask[y, x] or visited[y, x]:
                continue
            comp: list[tuple[int, int]] = []
            stack = [(x, y)]
            visited[y, x] = True
            while stack:
                cx, cy = stack.pop()
                comp.append((cx, cy))
                for dy in (-1, 0, 1):
                    for dx in (-1, 0, 1):
                        if dx == 0 and dy == 0:
                            continue
                        nx, ny = cx + dx, cy + dy
                        if 0 <= nx < w and 0 <= ny < h and mask[ny, nx] and not visited[ny, nx]:
                            visited[ny, nx] = True
                            stack.append((nx, ny))
            if len(comp) > len(best_comp):
                best_comp = comp
    out = np.zeros((h, w), dtype=bool)
    for cx, cy in best_comp:
        out[cy, cx] = True
    return out


def generate_occluders(cleaned_map: Image.Image) -> None:
    """Generate 7 crisp alpha-masked occluder PNGs from the cleaned 1024x1024 outdoor map."""
    arr = np.array(cleaned_map.convert("RGB"))

    def is_silver_trim(rgb_arr: np.ndarray) -> np.ndarray:
        r = rgb_arr[:, :, 0].astype(np.int32)
        g = rgb_arr[:, :, 1].astype(np.int32)
        b = rgb_arr[:, :, 2].astype(np.int32)
        return (r > 108) & (g > 108) & (b > 102) & (np.abs(r - g) < 16) & (np.abs(g - b) < 18)

    # 1. occluder-flagpole: x=662..678, y=353..465 (clean continuous 5px wood shaft + finial + stone pedestal, zero green fringe)
    x0, y0, x1, y1 = 662, 353, 678, 465
    rgb = arr[y0:y1, x0:x1]
    h, w, _ = rgb.shape
    r, g, b = rgb[:, :, 0].astype(np.int32), rgb[:, :, 1].astype(np.int32), rgb[:, :, 2].astype(np.int32)
    yy, xx = np.mgrid[0:h, 0:w]
    wy = y0 + yy
    is_greenish = (g >= r - 2) & (g > b + 6)
    fg = np.zeros((h, w), dtype=bool)
    # Top finial knob (wy 355..360, xx 6..11), clean solid wood shaft (wy 361..451, xx 7..10), stone pedestal (wy 452..464, xx 4..11)
    fg |= (wy >= 355) & (wy <= 360) & (xx >= 6) & (xx <= 11) & (~is_greenish)
    fg |= (wy >= 361) & (wy <= 451) & (xx >= 7) & (xx <= 10)
    fg |= (wy >= 452) & (xx >= 4) & (xx <= 11) & (~is_ground_grass_or_dirt(rgb))
    fg = keep_largest_component(fg)
    save_rgba_occluder("occluder-flagpole", rgb, fg)

    # 2. occluder-cart: x=355..428, y=408..466 (wooden cart + wheel + shafts, zero tan dirt fringe)
    x0, y0, x1, y1 = 355, 408, 428, 466
    rgb = arr[y0:y1, x0:x1]
    h, w, _ = rgb.shape
    r, g, b = rgb[:, :, 0].astype(np.int32), rgb[:, :, 1].astype(np.int32), rgb[:, :, 2].astype(np.int32)
    is_bush_dark = (g > r + 4) & (g > b + 4)
    is_tan_dirt = (r >= 132) & (g >= 102) & (b <= 108) & (r - g >= 14) & (r - g <= 52) & (g - b >= 20)
    bg = is_ground_grass_or_dirt(rgb) | is_bush_dark | is_tan_dirt
    fg = keep_largest_component(flood_remove_background(rgb, bg, border_seeds(w, h, include_bottom=True)))
    save_rgba_occluder("occluder-cart", rgb, fg)

    # 3. occluder-gapura: x=808..940, y=438..526 (curved roof + arch beam; clean tan fringes & preserve silver right trim)
    x0, y0, x1, y1 = 808, 438, 940, 526
    rgb = arr[y0:y1, x0:x1]
    h, w, _ = rgb.shape
    r, g, b = rgb[:, :, 0].astype(np.int32), rgb[:, :, 1].astype(np.int32), rgb[:, :, 2].astype(np.int32)
    is_tan_fringe = (r >= 142) & (g >= 106) & (b <= 112) & (r - g >= 14) & (r - g <= 50)
    bg = (is_ground_grass_or_dirt(rgb) | is_tan_fringe) & (~is_silver_trim(rgb))
    seeds = border_seeds(w, h, include_bottom=False)
    for sx in range(28, 102):
        seeds.append((sx, h - 1))
    for sx in list(range(0, 14)) + list(range(w - 14, w)):
        seeds.append((sx, h - 1))
    fg = keep_largest_component(flood_remove_background(rgb, bg, seeds))
    save_rgba_occluder("occluder-gapura", rgb, fg)

    # 4. occluder-rg-roof: x=362..650, y=34..164 (5-spire gonjong roof; grass & background trees transparent!)
    x0, y0, x1, y1 = 362, 34, 650, 164
    rgb = arr[y0:y1, x0:x1]
    h, w, _ = rgb.shape
    r, g, b = rgb[:, :, 0].astype(np.int32), rgb[:, :, 1].astype(np.int32), rgb[:, :, 2].astype(np.int32)
    yy, xx = np.mgrid[0:h, 0:w]
    upper_bg_trees = ((yy < 34) & (xx >= 88) & (xx <= 130)) | ((yy < 28) & (xx >= 244) & (xx <= 274))
    is_foliage = (g >= r - 2) & (g > b + 6)
    bg = (is_ground_grass_or_dirt(rgb) | is_foliage | upper_bg_trees) & (~is_silver_trim(rgb))
    fg = flood_remove_background(rgb, bg, border_seeds(w, h, include_bottom=False))
    fg[96:, :16] = False
    fg[115:, 276:] = False
    fg = keep_largest_component(fg)
    save_rgba_occluder("occluder-rg-roof", rgb, fg)

    # 5. occluder-surau-roof: x=86..254, y=48..166 (crescent finial + tiered thatch roof, no leaf corner or streaks)
    x0, y0, x1, y1 = 86, 48, 254, 166
    rgb = arr[y0:y1, x0:x1]
    h, w, _ = rgb.shape
    r, g, b = rgb[:, :, 0].astype(np.int32), rgb[:, :, 1].astype(np.int32), rgb[:, :, 2].astype(np.int32)
    in_envelope = np.zeros((h, w), dtype=bool)
    for ly in range(h):
        wy = y0 + ly
        if wy < 76:
            in_envelope[ly, (148 - x0) : (173 - x0)] = True
        elif wy < 118:
            t = (wy - 76) / 42.0
            lx0 = int(round(148 - 32 * t)) - x0
            lx1 = int(round(172 + 32 * t)) - x0
            in_envelope[ly, max(0, lx0) : min(w, lx1)] = True
        else:
            t = min(1.0, (wy - 118) / 34.0)
            lx0 = int(round(114 - 22 * t)) - x0
            lx1 = int(round(206 + 48 * t)) - x0
            in_envelope[ly, max(0, lx0) : min(w, lx1)] = True

    is_foliage = (g >= r - 2) & (g > b + 6)
    bg = (~in_envelope) | is_foliage
    # Keep bottom-right wooden shed eave completely solid (no white-streak holes)
    bg[92:, 134:] &= ~((r[92:, 134:] > 70) & (r[92:, 134:] > g[92:, 134:] + 8))
    fg = flood_remove_background(rgb, bg, border_seeds(w, h, include_bottom=False))
    fg[98:, :6] = False  # trim bottom-left palm leaf corner
    fg = keep_largest_component(fg)
    save_rgba_occluder("occluder-surau-roof", rgb, fg)

    # 6. occluder-rangkiang: x=920..1012, y=244..342 (steep curved gonjong granary roof, preserve bottom-right silver eave!)
    x0, y0, x1, y1 = 920, 244, 1012, 342
    rgb = arr[y0:y1, x0:x1]
    h, w, _ = rgb.shape
    r, g, b = rgb[:, :, 0].astype(np.int32), rgb[:, :, 1].astype(np.int32), rgb[:, :, 2].astype(np.int32)
    in_envelope = np.zeros((h, w), dtype=bool)
    for ly in range(h):
        wy = y0 + ly
        if wy < 258:
            in_envelope[ly, (956 - x0) : (973 - x0)] = True
        elif wy < 334:
            t = (wy - 258) / 76.0
            half = 8 + 41 * (t ** 1.12)
            lx0 = int(round(965 - half)) - x0
            lx1 = int(round(965 + half)) - x0
            in_envelope[ly, max(0, lx0) : min(w, lx1)] = True
        else:
            in_envelope[ly, (930 - x0) : (1000 - x0)] = True

    is_foliage = (g >= r - 2) & (g > b + 6)
    bg = ((~in_envelope) | is_ground_grass_or_dirt(rgb) | is_foliage) & (~is_silver_trim(rgb))
    fg = keep_largest_component(flood_remove_background(rgb, bg, border_seeds(w, h, include_bottom=False)))
    save_rgba_occluder("occluder-rangkiang", rgb, fg)

    # 7. occluder-lapau: x=734..896, y=636..706 (exact clean solid trapezoid corrugated tin roof, zero nibbles or fringe)
    x0, y0, x1, y1 = 734, 636, 896, 706
    rgb = arr[y0:y1, x0:x1]
    h, w, _ = rgb.shape
    fg = np.zeros((h, w), dtype=bool)
    for ly in range(h):
        wy = y0 + ly
        if wy >= 642:
            t = min(1.0, (wy - 642) / 63.0)
            lx0 = int(round(752 - 16 * t)) - x0
            lx1 = int(round(882 + 12 * t)) - x0
            fg[ly, max(0, lx0) : min(w, lx1)] = True
    save_rgba_occluder("occluder-lapau", rgb, fg)


if __name__ == "__main__":
    if "--silat-only" in sys.argv:
        prepare_silat_sheets()
    else:
        prepare_character_sheet()
        if "--characters-only" not in sys.argv:
            cleaned_map = prepare_outdoor_map()
            generate_flag_indo_sheet()
            generate_marawa_sheets()
            generate_waterwheel_sheet()
            generate_waterfall_sheet()
            generate_occluders(cleaned_map)
