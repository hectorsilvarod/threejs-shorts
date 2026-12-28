#!/usr/bin/env python3
"""Image processing and validation helper for export_cover.mjs."""
import io, json, os, sys, tempfile
import numpy as np
from PIL import Image, ImageCms, ImageDraw, ImageFont, ImageOps

W, H = 1080, 1920
MAX_BYTES = 8_000_000
DARK_MEDIAN = 65
ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))

def srgb_profile():
    return ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB")).tobytes()

def luminance(im):
    a = np.asarray(im.convert("RGB"), dtype=np.float32)
    return 0.2126 * a[..., 0] + 0.7152 * a[..., 1] + 0.0722 * a[..., 2]

def stats(im):
    small = im.convert("RGB").resize((270, 480), Image.Resampling.BILINEAR)
    y = luminance(small)
    crop = y[50:169, 10:260]
    gy, gx = np.gradient(crop)
    a = np.asarray(small, dtype=np.float32)
    sat = (a.max(axis=2) - a.min(axis=2)) / 255
    return {
        "mean": round(float(y.mean()), 2),
        "median": round(float(np.median(y)), 2),
        "std": round(float(y.std()), 2),
        "p95": round(float(np.percentile(y, 95)), 2),
        "sharpness": round(float(np.mean(np.abs(gx) + np.abs(gy))), 2),
        "saturation": round(float(sat.mean()), 3),
        "clipped": round(float(np.mean(y >= 250)), 4),
    }

def is_black(s):
    return (s["mean"] < 8 and s["p95"] < 25) or s["mean"] < 3 or s["std"] < 1.5

def to_rgb(im):
    icc = im.info.get("icc_profile")
    if icc:
        src = ImageCms.ImageCmsProfile(io.BytesIO(icc))
        dst = ImageCms.ImageCmsProfile(ImageCms.createProfile("sRGB"))
        base = im if im.mode in ("RGB", "CMYK", "L") else im.convert("RGB")
        return ImageCms.profileToProfile(base, src, dst, outputMode="RGB")
    if im.mode in ("RGBA", "LA") or "transparency" in im.info:
        rgba = im.convert("RGBA")
        bg = Image.new("RGBA", rgba.size, (0, 0, 0, 255))
        return Image.alpha_composite(bg, rgba).convert("RGB")
    return im.convert("RGB")

def lift(im, mode, before):
    dark = before["median"] < DARK_MEDIAN
    if mode == "off" or (mode == "auto" and not dark) or is_black(before):
        return im, False
    median = before["median"]
    # Lift shadows and midtones while preserving black and white endpoints.
    strength = min(1.0, max(0.0, (DARK_MEDIAN - median) / 45.0))
    gamma = 1.0 - (0.16 + 0.12 * strength)
    if mode == "force":
        gamma = min(gamma, 0.84) if median < 140 else min(gamma, 0.94)
    x = np.arange(256, dtype=np.float32) / 255.0
    y = np.power(x, gamma)
    # Mild contrast around the middle, fading to zero at the endpoints.
    y = y + 0.10 * (y - 0.5) * 4.0 * y * (1.0 - y) * 0.5
    lut = np.clip(np.rint(y * 255), 0, 255).astype(np.uint8).tolist()
    return im.point(lut * 3), True

def add_text(im, text):
    words = text.strip().split()
    if not 2 <= len(words) <= 3:
        raise ValueError("Cover text must contain 2 or 3 words.")
    text = " ".join(words).upper()
    draw = ImageDraw.Draw(im)
    font_path = os.path.join(ROOT, "assets", "fonts", "Montserrat-VariableFont_wght.ttf")
    for size in range(112, 51, -2):
        font = ImageFont.truetype(font_path, size)
        try:
            font.set_variation_by_axes([900])
        except Exception:
            pass
        box = draw.textbbox((0, 0), text, font=font, stroke_width=9)
        if box[2] - box[0] <= 880 and box[3] - box[1] <= 170:
            break
    else:
        raise ValueError("Cover text is too long to fit inside the safe area.")
    x = (W - (box[2] - box[0])) / 2 - box[0]
    y = 500 - (box[3] - box[1]) / 2 - box[1]
    draw.text((x, y), text, font=font, fill=(255, 255, 255), stroke_width=9, stroke_fill=(0, 0, 0))
    return im

def validate(path):
    errors = []
    result = {"ok": False, "path": os.path.abspath(path), "errors": errors}
    try:
        size = os.path.getsize(path)
        result["bytes"] = size
        if size >= MAX_BYTES:
            errors.append("Cover must be smaller than 8 MB.")
        with Image.open(path) as im:
            result.update(format=im.format, width=im.width, height=im.height, mode=im.mode)
            im.load()
            expected = "PNG" if os.path.splitext(path)[1].lower() == ".png" else "JPEG"
            if im.format != expected:
                errors.append("Cover must be a PNG." if expected == "PNG" else "Cover must be a JPEG.")
            if im.size != (W, H):
                errors.append("Cover must be 1080x1920.")
            if im.mode != "RGB":
                errors.append("Cover must use RGB color.")
            icc = im.info.get("icc_profile")
            desc = ""
            if icc:
                desc = ImageCms.getProfileDescription(ImageCms.ImageCmsProfile(io.BytesIO(icc))).strip()
            result["color_profile"] = desc or None
            if "srgb" not in desc.lower():
                errors.append("Cover must contain an embedded sRGB color profile.")
            s = stats(im)
            result["luminance"] = s
            if is_black(s):
                errors.append("Cover is black, blank, or nearly uniform.")
    except Exception as e:
        errors.append("Cannot read cover: " + str(e))
    result["ok"] = not errors
    return result

def analyze(paths):
    out = []
    for p in paths:
        with Image.open(p) as im:
            s = stats(im)
        s["path"] = p
        s["black"] = is_black(s)
        # Visual quality only; the engine adds face and shot information.
        brightness = min(s["median"] / 90.0, 1.0)
        score = (
            1.5 * brightness
            + min(s["std"] / 55.0, 1.2)
            + min(s["sharpness"] / 12.0, 1.2)
            + min(s["saturation"] * 2.0, 0.8)
            - 3.0 * s["clipped"]
        )
        s["score"] = round(-100 if s["black"] else score, 4)
        out.append(s)
    return out

def finish(req):
    out = os.path.abspath(req["out"])
    if os.path.splitext(out)[1].lower() not in (".jpg", ".jpeg", ".png"):
        raise ValueError("Cover output must end in .png, .jpg, or .jpeg.")
    with Image.open(req["input"]) as src:
        im = to_rgb(src)
    if im.size != (W, H):
        # Preserve aspect ratio; center-crop only if a source has a different ratio.
        im = ImageOps.fit(im, (W, H), method=Image.Resampling.LANCZOS)
    before = stats(im)
    if is_black(before):
        raise ValueError("Selected frame is black, blank, or nearly uniform.")
    im, brightened = lift(im, req.get("brighten", "auto"), before)
    if req.get("text"):
        im = add_text(im, req["text"])
    os.makedirs(os.path.dirname(out), exist_ok=True)
    fd, tmp = tempfile.mkstemp(prefix=".cover-", suffix=os.path.splitext(out)[1].lower(), dir=os.path.dirname(out))
    os.close(fd)
    try:
        quality = None
        if os.path.splitext(out)[1].lower() == ".png":
            im.save(tmp, "PNG", optimize=True, icc_profile=srgb_profile())
        else:
            for quality in (92, 88, 84, 80):
                im.save(tmp, "JPEG", quality=quality, subsampling=0, optimize=True, icc_profile=srgb_profile())
                if os.path.getsize(tmp) < MAX_BYTES:
                    break
        report = validate(tmp)
        if not report["ok"]:
            raise ValueError("; ".join(report["errors"]))
        os.chmod(tmp, 0o644)
        os.replace(tmp, out)
        report["path"] = out
        report.update(quality=quality, brightened=brightened, original_median=before["median"])
        return report
    finally:
        if os.path.exists(tmp):
            os.unlink(tmp)

def main():
    req = json.load(sys.stdin)
    action = req["action"]
    if action == "analyze":
        return analyze(req["paths"])
    if action == "finish":
        return finish(req)
    if action == "validate":
        return validate(req["path"])
    raise ValueError("Unknown action: " + str(action))

if __name__ == "__main__":
    try:
        print(json.dumps(main()))
    except Exception as exc:
        print(str(exc), file=sys.stderr)
        sys.exit(1)
