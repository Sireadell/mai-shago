"""Makes the demo/eval images: a WhatsApp-style screenshot and a photo-of-paper price list.
Run: python3 scripts/make_fixtures.py  (needs Pillow)."""
import random
from PIL import Image, ImageDraw, ImageFont, ImageFilter

OUT = "test/fixtures"  # also copied to public/samples for the in-app "try a photo" buttons
F = "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"
FB = "/usr/share/fonts/truetype/dejavu/DejaVuSans-Bold.ttf"

def font(path, size):
    try:
        return ImageFont.truetype(path, size)
    except OSError:
        return ImageFont.load_default()

def whatsapp():
    W, H = 720, 1280
    im = Image.new("RGB", (W, H), (11, 20, 26))
    d = ImageDraw.Draw(im)
    d.rectangle([0, 0, W, 110], fill=(31, 44, 52))
    d.ellipse([24, 30, 74, 80], fill=(120, 140, 150))
    d.text((92, 32), "Naheem Central", font=font(FB, 28), fill=(233, 237, 239))
    d.text((92, 70), "online", font=font(F, 20), fill=(134, 150, 160))
    lines = [
        "Salam oga. New price from today:",
        "",
        "Indomie 70g ctn x42 - 9,900",
        "Indomie super chicken 120g ctn - 15,400",
        "Peak tin ctn(24) - 17,500",
        "Sugar ctn x35 - 74,000",
        "Power oil 45ml ctn - 19,200",
        "IRS spaghetti ctn(20) - 13,100",
        "Milo sachet ctn - 36,750",
        "Maggi star ctn - 32,000",
        "Titus sardine ctn - 58,500",
        "",
        "Company increase price again 😩",
        "Send your order before Friday",
    ]
    f = font(F, 26)
    x0, y0, pad, lh = 30, 160, 22, 40
    bh = pad * 2 + lh * len(lines) + 30
    d.rounded_rectangle([x0, y0, W - 70, y0 + bh], radius=18, fill=(32, 44, 51))
    y = y0 + pad
    for ln in lines:
        d.text((x0 + pad, y), ln.replace("😩", ":("), font=f, fill=(233, 237, 239))
        y += lh
    d.text((W - 170, y0 + bh - 38), "9:41 AM", font=font(F, 18), fill=(134, 150, 160))
    d.rounded_rectangle([20, H - 90, W - 100, H - 30], radius=30, fill=(31, 44, 52))
    d.text((50, H - 75), "Message", font=font(F, 24), fill=(134, 150, 160))
    d.ellipse([W - 85, H - 92, W - 20, H - 27], fill=(0, 168, 132))
    im.save(f"{OUT}/whatsapp-price-list.png")

def paper():
    random.seed(7)
    W, H = 1000, 1300
    im = Image.new("RGB", (W, H), (236, 230, 214))
    d = ImageDraw.Draw(im)
    for y in range(140, H, 56):
        d.line([(40, y), (W - 40, y)], fill=(170, 190, 215), width=2)
    d.line([(110, 0), (110, H)], fill=(220, 120, 120), width=3)
    ink = (35, 45, 110)
    f = font("/usr/share/fonts/truetype/dejavu/DejaVuSerif.ttf", 34)
    rows = [
        "PRICE LIST  11/12",
        "Indomie super chicken  ctn  14,800",
        "Semo  bale  15,000",
        "Coke 50cl  pk 12  4,400",
        "Kremela  ctn 200  16,000",
        "Klin 80g  ctn 50  9,500",
        "IRS flour 50kg  49,900",
        "Mama gold 50kg  82,500",
    ]
    y = 92
    for r in rows:
        x = 130 + random.randint(-6, 6)
        d.text((x, y + random.randint(-4, 4)), r, font=f, fill=ink)
        y += 112
    im = im.rotate(-3.5, resample=Image.BICUBIC, expand=True, fillcolor=(90, 80, 70))
    im = im.filter(ImageFilter.GaussianBlur(1.1))
    # uneven light
    shade = Image.linear_gradient("L").resize(im.size).rotate(30)
    im = Image.composite(im, Image.new("RGB", im.size, (150, 140, 120)), shade.point(lambda v: 150 + v * 105 // 255))
    im.convert("RGB").save(f"{OUT}/paper-price-list.jpg", quality=80)

whatsapp(); paper(); print("ok")
