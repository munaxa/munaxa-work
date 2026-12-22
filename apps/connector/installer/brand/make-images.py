"""Makes the installer's pictures in the Munaxa Work look (maroon, white logo).

Run from the repository root: python3 apps/connector/installer/brand/make-images.py
Needs Pillow. Uses the Work app's own logo and Inter font; writes BMP files next to this script.
"""
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

HERE = Path(__file__).resolve().parent
ROOT = HERE.parents[3]
BRAND = ROOT / "apps/mobile/assets/brand"
FONT = ROOT / "apps/mobile/assets/fonts/inter_variable.ttf"

TOP, MID, BOTTOM = (0x51, 0x15, 0x31), (0x37, 0x0B, 0x1F), (0x2B, 0x08, 0x18)
ROSE = (0xF0, 0xD6, 0xDE)


def gradient(w, h):
    img = Image.new("RGB", (w, h))
    px = img.load()
    for y in range(h):
        t = y / max(1, h - 1)
        a, b, u = (TOP, MID, t / 0.42) if t < 0.42 else (MID, BOTTOM, (t - 0.42) / 0.58)
        c = tuple(round(a[i] + (b[i] - a[i]) * u) for i in range(3))
        for x in range(w):
            px[x, y] = c
    return img


def white(path, width):
    im = Image.open(path).convert("RGBA")
    return im.resize((width, round(im.height * width / im.width)), Image.LANCZOS)


def side(w, h):
    """The tall picture on the first and last screens."""
    s = w / 202
    img = gradient(w, h).convert("RGBA")
    # A large faint Munaxa M at the foot, like the Work app's time card.
    mark = white(BRAND / "munaxa_symbol_white.png", round(w * 1.25))
    alpha = mark.getchannel("A").point(lambda v: v * 0.07)
    mark.putalpha(alpha)
    img.alpha_composite(mark, (round(w * 0.05), h - round(mark.height * 0.92)))
    word = white(BRAND / "munaxa_work_wordmark_white.png", round(w * 0.66))
    img.alpha_composite(word, ((w - word.width) // 2, round(48 * s)))
    d = ImageDraw.Draw(img)
    font = ImageFont.truetype(str(FONT), round(14 * s))
    font.set_variation_by_name("SemiBold")
    text = "Attendance Connector"
    tw = d.textlength(text, font=font)
    y = round(48 * s) + word.height + round(18 * s)
    d.text(((w - tw) / 2, y), text, font=font, fill=ROSE)
    d.line([(w / 2 - 14 * s, y + 30 * s), (w / 2 + 14 * s, y + 30 * s)], fill=ROSE, width=max(1, round(2 * s)))
    return img.convert("RGB")


def small(n):
    """The square in the top corner of the middle screens (sits on the maroon band)."""
    img = Image.new("RGBA", (n, n), MID + (255,))
    mark = white(BRAND / "munaxa_symbol_white.png", round(n * 0.78))
    img.alpha_composite(mark, ((n - mark.width) // 2, (n - mark.height) // 2))
    return img.convert("RGB")


def icon():
    sizes = [16, 24, 32, 48, 64, 128, 256]
    big = Image.new("RGBA", (256, 256), (0, 0, 0, 0))
    d = ImageDraw.Draw(big)
    d.rounded_rectangle([0, 0, 255, 255], radius=56, fill=(0x6E, 0x1E, 0x43, 255))
    mark = white(BRAND / "munaxa_symbol_white.png", 196)
    big.alpha_composite(mark, ((256 - mark.width) // 2, (256 - mark.height) // 2))
    big.save(HERE / "munaxa-connector.ico", sizes=[(s, s) for s in sizes])


if __name__ == "__main__":
    for scale in (100, 125, 150, 175, 200, 250):
        w, h = round(202 * scale / 100), round(386 * scale / 100)
        side(w, h).save(HERE / f"wizard-{scale}.bmp")
        n = round(58 * scale / 100)
        small(n).save(HERE / f"wizard-small-{scale}.bmp")
    icon()
