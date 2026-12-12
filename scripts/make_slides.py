"""Builds docs/slides.pptx (then: soffice --headless --convert-to pdf). Gold on black."""
from pptx import Presentation
from pptx.util import Inches, Pt
from pptx.dml.color import RGBColor
from pptx.enum.shapes import MSO_SHAPE
from pptx.enum.text import PP_ALIGN

GOLD = RGBColor(0xD4, 0xA5, 0x37); BLACK = RGBColor(0x0B, 0x0B, 0x0C); PANEL = RGBColor(0x1A, 0x1A, 0x1D)
WHITE = RGBColor(0xF2, 0xEE, 0xE4); MUTED = RGBColor(0xA8, 0xA2, 0x96); RED = RGBColor(0xE0, 0x6C, 0x5A); GREEN = RGBColor(0x6F, 0xC2, 0x8B)
FONT = "Inter"

prs = Presentation(); prs.slide_width = Inches(13.333); prs.slide_height = Inches(7.5)
BLANK = prs.slide_layouts[6]

def bg(s):
    f = s.background.fill; f.solid(); f.fore_color.rgb = BLACK

def text(s, x, y, w, h, t, size=20, color=WHITE, bold=False, align=PP_ALIGN.LEFT):
    tb = s.shapes.add_textbox(Inches(x), Inches(y), Inches(w), Inches(h)); tf = tb.text_frame; tf.word_wrap = True
    lines = t if isinstance(t, list) else [t]
    for i, ln in enumerate(lines):
        p = tf.paragraphs[0] if i == 0 else tf.add_paragraph()
        p.alignment = align
        r = p.add_run(); r.text = ln; r.font.size = Pt(size); r.font.color.rgb = color; r.font.bold = bold; r.font.name = FONT
        p.space_after = Pt(size * 0.45)
    return tb

def box(s, x, y, w, h, fill=PANEL, line=None):
    b = s.shapes.add_shape(MSO_SHAPE.ROUNDED_RECTANGLE, Inches(x), Inches(y), Inches(w), Inches(h))
    b.fill.solid(); b.fill.fore_color.rgb = fill
    if line: b.line.color.rgb = line; b.line.width = Pt(1.5)
    else: b.line.fill.background()
    b.adjustments[0] = 0.08
    return b

def card(s, x, y, w, h, title, body, tsize=20, bsize=15, line=None):
    box(s, x, y, w, h, line=line)
    text(s, x + 0.25, y + 0.2, w - 0.5, 0.6, title, tsize, GOLD, True)
    text(s, x + 0.25, y + 0.85, w - 0.5, h - 1, body, bsize, WHITE)

def slide(title, kicker=None):
    s = prs.slides.add_slide(BLANK); bg(s)
    if kicker: text(s, 0.7, 0.45, 12, 0.4, kicker.upper(), 13, GOLD, True)
    text(s, 0.7, 0.8, 12, 1, title, 30, WHITE, True)
    return s

def footer(s, t):
    text(s, 0.7, 6.85, 12, 0.4, t, 11, MUTED)

# 1 title
s = prs.slides.add_slide(BLANK); bg(s)
text(s, 0.9, 1.7, 11, 0.5, "AGENT STACK 48  ·  HUMAN+TECH WEEK TRACK", 14, GOLD, True)
text(s, 0.9, 2.3, 11.5, 1.3, "Mai Shago", 72, WHITE, True)
text(s, 0.9, 3.6, 11, 1.2, "The AI shopkeeper that reprices your store.\nYou approve every change.", 28, WHITE)
text(s, 0.9, 5.4, 11, 0.5, "Runs free on Gemini  ·  MCP  ·  for Nigerian provision stores", 16, MUTED)

# 2 problem
s = slide("Costs move every few weeks. Shop prices don't keep up.", "The problem")
card(s, 0.7, 2.1, 3.9, 3.0, "12.8 million", ["micro businesses in wholesale and retail trade, a third of Nigeria's 38.4M micro firms. Provision stores are one part; there is no official count of them alone."], 34)
card(s, 4.75, 2.1, 3.9, 3.0, "19.13%", ["food inflation, year on year, October 2026. Wholesale costs move all the time."], 34)
card(s, 8.8, 2.1, 3.9, 3.0, "1 WhatsApp", ["message or photo is how the new price list arrives. Then it's a notebook and memory."], 34)
text(s, 0.7, 5.4, 12, 1, "Result: items sell below cost without anyone noticing, cash gets stuck in slow stock, and the owner loses an evening every time a list arrives.", 18, WHITE)
footer(s, "Sources: NBS / SMEDAN MSME survey, 2021 report (38.4M micro enterprises, 33.3% in wholesale/retail trade); NBS CPI October 2026.")

# 3 solution
s = slide("Forward the list. Check the suggestions. Approve.", "The solution")
steps = [("1  Forward", "Send the supplier's list: pasted text, a WhatsApp screenshot or a photo of paper. English, Pidgin or Hausa."),
         ("2  Mai Shago prices it", "The AI reads each line and matches products. Code works out unit cost from the pack and a price at your target margin."),
         ("3  You decide", "See each new price, its margin and weekly profit change. Edit it, approve it or keep the old one.")]
for i, (t, b) in enumerate(steps):
    card(s, 0.7 + i * 4.15, 2.1, 3.9, 3.2, t, [b], 22, 16)
text(s, 0.7, 5.6, 12, 1, "Every day: count at closing, get tomorrow\u2019s order on WhatsApp, and a morning brief. Also “I get ₦150k, wetin I go buy?” restock plans and the cheapest supplier.", 17, MUTED)

# 3b daily routine: close shop -> order -> morning brief
s = slide("Two minutes at closing. Tomorrow's order, written.", "Every day")
card(s, 0.7, 2.0, 3.9, 3.3, "1  Count at closing", ["Tap Close shop and count what's left of the 12 fastest sellers. Each box starts at what a usual day leaves, so most need one tap or none."], 22, 16)
card(s, 4.75, 2.0, 3.9, 3.3, "2  Sales, counted", ["Shelf by the books minus the count = what sold. Code records it at today's price and fixes the stock. No typing every sale."], 22, 16)
card(s, 8.8, 2.0, 3.9, 3.3, "3  WhatsApp order", ["Restock alerts become tomorrow's order, grouped by the cheapest supplier. One tap opens WhatsApp with the order written."], 22, 16)
text(s, 0.7, 5.6, 12, 1, "Next morning the app opens on a brief: yesterday's sales and profit, last night's count, the order to send. Restock alerts compare this week's pace with the 3 weeks before and allow for the supplier's lead time, so Milo and Malt get flagged in the December rush days before a fixed reorder level would.", 16, MUTED)

# 4 architecture
s = slide("The model reads. Code counts. The owner decides.", "How it works")
def node(x, y, w, h, t, sub="", line=GOLD):
    box(s, x, y, w, h, line=line)
    text(s, x + 0.15, y + 0.12, w - 0.3, 0.5, t, 16, GOLD, True, PP_ALIGN.CENTER)
    if sub: text(s, x + 0.15, y + 0.55, w - 0.3, h - 0.6, sub, 12, WHITE, False, PP_ALIGN.CENTER)
node(0.7, 2.0, 3.2, 1.2, "Owner's phone", "chat · photo · approve")
node(9.4, 2.0, 3.2, 1.2, "Other AI agents", "Claude Desktop, Claude Code via MCP")
node(0.7, 3.7, 3.2, 1.4, "Approval endpoint", "the ONLY way a price changes; owner's button", RED)
node(4.4, 2.0, 4.5, 1.4, "Agent: Gemini free tier", "or Claude by setting · tool use · vision · Pidgin & Hausa")
node(4.4, 3.8, 4.5, 1.2, "14 shared tools", "same set in the app and over MCP")
node(4.4, 5.35, 4.5, 1.2, "Pricing & planning code", "unit cost · margin · ₦ rounding · restock alerts")
node(9.4, 3.8, 3.2, 2.75, "SQLite", "products · sales · restocks · supplier quotes · proposals · audit log")
for (x1, y1, x2, y2) in [(3.9, 2.6, 4.4, 2.6), (8.9, 2.6, 9.4, 2.6), (6.65, 3.4, 6.65, 3.8), (6.65, 5.0, 6.65, 5.35), (8.9, 4.4, 9.4, 4.4), (8.9, 5.95, 9.4, 5.95), (2.3, 3.2, 2.3, 3.7)]:
    c = s.shapes.add_connector(1, Inches(x1), Inches(y1), Inches(x2), Inches(y2)); c.line.color.rgb = MUTED; c.line.width = Pt(1.5)
footer(s, "TypeScript · Express · better-sqlite3 · Gemini API · Anthropic SDK · MCP SDK. Offline rules-only mode when no API key is set.")

# 5 human in control
s = slide("The human stays in charge, by design.", "Human + AI trust")
card(s, 0.7, 2.0, 5.9, 2.0, "No approve tool exists", ["The agent and MCP clients can only propose. A test fails the build if a price-changing tool is ever added."], 20, 15)
card(s, 6.75, 2.0, 5.9, 2.0, "A price checker the AI can't skip", ["Plain code holds a missing zero, a carton read as one unit, one item at two prices or orders hidden in the list. Held 465 of 477 planted mistakes, 0 of 159 honest prices."], 20, 15)
card(s, 0.7, 4.25, 5.9, 2.0, "Every number comes from code", ["The model never does the maths in its head. Margins, rounding and restock plans are deterministic and testable."], 20, 15)
card(s, 6.75, 4.25, 5.9, 2.0, "A log nobody can quietly edit", ["Every sale, price list and decision, with who did it. Each record is chained to the one before it by a SHA-256 hash, so an edit is caught."], 20, 15)

# 6 accuracy
s = slide("Measured, not guessed.", "Evaluation")
card(s, 0.7, 2.0, 3.6, 3.2, "14 test price lists", ["Emoji WhatsApp messages, “18.4k” prices, per-piece prices, tables, Pidgin, Hausa, “was/now” lines, look-alike brands, items not stocked, a screenshot and a handwritten list."], 20, 14)
card(s, 4.45, 2.0, 2.65, 3.2, "39/39", ["typed lines read right by Gemini on the live demo, 0 wrong product matches"], 34, 14)
card(s, 7.2, 2.0, 2.65, 3.2, "16/16", ["lines read right from a WhatsApp screenshot and a photo of paper. Rules alone read 0."], 34, 14)
card(s, 9.95, 2.0, 2.65, 3.2, "97%", ["of 477 planted price mistakes held by the checker, with 0 of 159 honest prices held"], 34, 14, line=GOLD)
text(s, 0.7, 5.45, 12, 1, "A line counts as right only when it matches the right product and the unit cost is within 1.5%, or an unknown item is left unmatched. Run them yourself: npm run eval and npm run eval:checker.", 16, MUTED)

# 7 market & money
s = slide("A big market and a simple way to pay.", "Business value")
card(s, 0.7, 2.0, 3.9, 3.6, "Who pays", ["Shop owners: free for up to 20 products, then a small monthly fee.", "Wholesalers: send one list to hundreds of shops, see what they order."], 20, 15)
card(s, 4.75, 2.0, 3.9, 3.6, "Proposed pricing", ["Shop plan: ₦3,000 a month, about the profit on 2½ cartons of Indomie.", "Wholesaler plan: per shop reached."], 20, 15)
card(s, 8.8, 2.0, 3.9, 3.6, "Why it spreads", ["Works on any phone browser, no install.", "Starts from what owners already get: the supplier's WhatsApp.", "Each wholesaler brings their shops."], 20, 15)
text(s, 0.7, 5.75, 12, 0.8, "Start in Bauchi and Jos: 500 paying shops in year 1 is about ₦18 million. 10,000 shops across the north is about ₦360 million a year.", 16, WHITE)
footer(s, "Price and take-up are assumptions to test with shop owners, not yet validated.")

# 8 competition
s = slide("What shops use today, and what's missing.", "Competition")
rows = [("", "Reads supplier lists", "Margin maths", "Approval + log", "Pidgin / Hausa"),
        ("Notebook + memory", "No", "By hand", "No log", "Yes"),
        ("Bumpa (records, online store)", "Not its focus", "Sales records", "Not its focus", "Not checked"),
        ("Moniebook, Omata, Timart (records, WhatsApp AI)", "Not checked", "Sales records", "Not checked", "Not checked"),
        ("Omnibiz (ordering app)", "Own catalogue", "Not its focus", "Not its focus", "Not checked"),
        ("General AI chatbots", "Yes", "Model guesses", "No", "Partly"),
        ("Mai Shago", "Yes, text and photos", "Code, checked", "Enforced, tamper-proof", "Yes")]
tbl = s.shapes.add_table(len(rows), 5, Inches(0.7), Inches(2.0), Inches(11.9), Inches(4.0)).table
for r, row in enumerate(rows):
    for c, v in enumerate(row):
        cell = tbl.cell(r, c); cell.text = v
        cell.fill.solid(); cell.fill.fore_color.rgb = PANEL if r % 2 else RGBColor(0x22, 0x22, 0x26)
        if r == len(rows) - 1: cell.fill.fore_color.rgb = RGBColor(0x2B, 0x24, 0x12)
        p = cell.text_frame.paragraphs[0]
        for run in p.runs:
            run.font.size = Pt(15); run.font.name = FONT
            run.font.color.rgb = GOLD if (r == 0 or r == len(rows) - 1 or c == 0) else WHITE
            run.font.bold = r == 0 or c == 0
footer(s, "Rivals as described on their own sites and a 2026 Nigerian app review. 'Not checked' means we couldn't confirm it.")

# 9 roadmap
s = slide("What's next.", "Roadmap")
items = [("WhatsApp channel", "Brief and orders sent as WhatsApp messages (needs Meta business verification)."),
         ("Voice notes", "Ask in Hausa or Pidgin by voice."),
         ("Market price feed", "Shops in one market share supplier prices, with consent."),
         ("Sales sync", "Point-of-sale and offline-first phone app."),
         ("Credit book", "Track what regular customers owe.")]
for i, (t, b) in enumerate(items):
    y = 2.0 + i * 0.95
    text(s, 0.7, y, 3.8, 0.6, t, 20, GOLD, True)
    text(s, 4.6, y + 0.03, 8, 0.8, b, 17, WHITE)

# 10 close
s = prs.slides.add_slide(BLANK); bg(s)
text(s, 0.9, 2.2, 11.5, 1.2, "Mai Shago", 60, WHITE, True)
text(s, 0.9, 3.4, 11, 1, "The agent does the reading and the maths. The shop owner makes the call.", 24, GOLD)
text(s, 0.9, 4.8, 11, 1.2, ["Live demo: mai-shago.vercel.app", "Code: github.com/Sireadell/mai-shago"], 18, MUTED)

prs.save("docs/slides.pptx"); print("saved")
