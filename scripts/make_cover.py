"""16:9 cover image for the submission: docs/cover.png"""
from PIL import Image, ImageDraw, ImageFont
W, H = 1920, 1080
GOLD, BLACK, WHITE, MUTED, PANEL = (212, 165, 55), (11, 11, 12), (242, 238, 228), (168, 162, 150), (26, 26, 29)
im = Image.new("RGB", (W, H), BLACK); d = ImageDraw.Draw(im)
f = lambda n, s: ImageFont.truetype(f"/usr/share/fonts/opentype/inter/Inter-{n}.otf", s)
d.text((120, 300), "AGENT STACK 48  ·  HUMAN+TECH WEEK", font=f("Bold", 34), fill=GOLD)
d.text((112, 360), "Mai Shago", font=f("Bold", 170), fill=WHITE)
d.text((120, 590), "The AI shopkeeper that reprices your store.", font=f("Regular", 52), fill=WHITE)
d.text((120, 660), "You approve every change.", font=f("Regular", 52), fill=GOLD)
d.text((120, 820), "Restock alerts  ·  MCP  ·  English, Pidgin, Hausa", font=f("Regular", 34), fill=MUTED)
# phone-style approval card
x, y = 1290, 230
d.rounded_rectangle([x, y, x + 500, y + 620], radius=40, fill=PANEL, outline=(60, 60, 66), width=3)
d.text((x + 40, y + 45), "Approve price?", font=f("Bold", 34), fill=GOLD)
d.text((x + 40, y + 110), "Indomie Super Chicken 120g", font=f("Bold", 32), fill=WHITE)
for i, (k, v) in enumerate([("Unit cost", "₦332 → ₦350"), ("Your price", "₦350"), ("New price", "₦370"), ("Margin", "5.4%"), ("Profit a week", "+₦840")]):
    yy = y + 180 + i * 62
    d.text((x + 40, yy), k, font=f("Regular", 28), fill=MUTED)
    d.text((x + 460, yy), v, font=f("SemiBold", 28), fill=WHITE, anchor="ra")
d.rounded_rectangle([x + 40, y + 520, x + 220, y + 585], radius=18, outline=(90, 90, 96), width=2)
d.text((x + 130, y + 552), "Keep", font=f("SemiBold", 28), fill=WHITE, anchor="mm")
d.rounded_rectangle([x + 240, y + 520, x + 460, y + 585], radius=18, fill=GOLD)
d.text((x + 350, y + 552), "Approve", font=f("Bold", 28), fill=BLACK, anchor="mm")
im.save("docs/cover.png"); print("ok")
