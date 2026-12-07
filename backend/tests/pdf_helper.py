import io

from reportlab.lib.pagesizes import A4
from reportlab.pdfbase import pdfmetrics
from reportlab.pdfbase.ttfonts import TTFont
from reportlab.platypus import Paragraph, SimpleDocTemplate, Table
from reportlab.lib.styles import getSampleStyleSheet

pdfmetrics.registerFont(TTFont("DejaVu", "/usr/share/fonts/truetype/dejavu/DejaVuSans.ttf"))


def make_pdf(title: str, rows: list[tuple[str, str]], as_table: bool = True) -> bytes:
    buf = io.BytesIO()
    doc = SimpleDocTemplate(buf, pagesize=A4)
    style = getSampleStyleSheet()["Normal"]
    style.fontName = "DejaVu"
    story = [Paragraph(title, style)]
    if as_table:
        t = Table([["STT", "Chỉ tiêu", "Số lượng"]] + [[str(i), a, b] for i, (a, b) in enumerate(rows, 1)])
        t.setStyle([("FONTNAME", (0, 0), (-1, -1), "DejaVu"), ("GRID", (0, 0), (-1, -1), 0.5, "#888888")])
        story.append(t)
    else:
        for i, (a, b) in enumerate(rows, 1):
            story.append(Paragraph(f"{i}. {a}: {b}", style))
    doc.build(story)
    return buf.getvalue()
