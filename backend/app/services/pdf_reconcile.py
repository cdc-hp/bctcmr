"""Trích số liệu từ file PDF (dạng chữ) và đối soát với dữ liệu trên hệ thống."""

import io
import re
from difflib import SequenceMatcher
from typing import Any, Optional

import pdfplumber

from .common import normalize, to_number

NUM_RE = re.compile(r"(?<![\w])-?\d[\d.,]*%?(?![\w])")
STT_RE = re.compile(r"^\s*(\d{1,3}|[IVX]{1,4}|[a-z])[.)]\s+", re.I)


class ScannedPdfError(ValueError):
    pass


def _row_from_cells(cells: list[Any]) -> Optional[dict[str, Any]]:
    cells = [c for c in cells if c is not None and str(c).strip() != ""]
    labels, numbers = [], []
    for c in cells:
        text = str(c).replace("\n", " ").strip()
        n = to_number(text) if NUM_RE.fullmatch(text.replace(" ", "")) else None
        if n is None:
            if not numbers:
                labels.append(text)
        else:
            if labels:
                numbers.append(n)
    if not labels or not numbers:
        return None
    label = " ".join(labels)
    return {"variants": [(label, numbers)], "raw": " | ".join(str(c).replace("\n", " ") for c in cells),
            "source": "bảng"}


def _row_from_line(line: str) -> Optional[dict[str, Any]]:
    """Một dòng chữ có thể tách nhãn/số theo nhiều cách (vd. "DPT mũi 1  245"), giữ mọi cách tách."""
    line = STT_RE.sub("", line.strip())
    matches = list(NUM_RE.finditer(line))
    variants = []
    for k, m in enumerate(matches):
        label = line[:m.start()].strip(" :.-\t")
        if len(normalize(label)) < 2:
            continue
        numbers = [n for n in (to_number(x.group()) for x in matches[k:]) if n is not None]
        if numbers:
            variants.append((label, numbers))
    if not variants:
        return None
    return {"variants": variants, "raw": line, "source": "dòng chữ"}


def extract_rows(content: bytes) -> tuple[list[dict[str, Any]], int]:
    rows: list[dict[str, Any]] = []
    total_chars = 0
    try:
        pdf = pdfplumber.open(io.BytesIO(content))
    except Exception as exc:  # noqa: BLE001
        raise ValueError("Không đọc được file PDF") from exc
    with pdf:
        pages = len(pdf.pages)
        for page_no, page in enumerate(pdf.pages, start=1):
            text = page.extract_text() or ""
            total_chars += len(text.strip())
            for table in page.extract_tables():
                for cells in table:
                    row = _row_from_cells(cells)
                    if row:
                        row["page"] = page_no
                        rows.append(row)
            for line in text.splitlines():
                row = _row_from_line(line)
                if row:
                    row["page"] = page_no
                    rows.append(row)
    if total_chars < 20:
        raise ScannedPdfError("File PDF không có lớp chữ (có thể là bản scan). Bản này chưa hỗ trợ OCR.")
    return rows, pages


def _digits(text: str) -> set[str]:
    return set(re.findall(r"\d+", text))


def _score(field, row_label_norm: str, row_raw: str) -> float:
    if field.code and re.search(rf"(?<![A-Z0-9_]){re.escape(field.code)}(?![A-Z0-9_])", row_raw):
        return 1.0
    label = normalize(field.label)
    if not label or not row_label_norm:
        return 0.0
    if _digits(label) != _digits(row_label_norm):
        return 0.0
    if label == row_label_norm:
        return 0.99
    if re.search(rf"(^| ){re.escape(label)}( |$)", row_label_norm):
        return 0.95
    a, b = set(label.split()), set(row_label_norm.split())
    f1 = 2 * len(a & b) / (len(a) + len(b))
    return 0.5 * SequenceMatcher(None, label, row_label_norm).ratio() + 0.5 * f1


def reconcile(fields, expected: dict[str, Any], rows: list[dict[str, Any]], tolerance: float = 0.0,
              threshold: float = 0.75) -> tuple[list[dict[str, Any]], dict[str, Any]]:
    numeric_fields = [f for f in fields if f.data_type != "text"]
    candidates = []
    for f in numeric_fields:
        for i, row in enumerate(rows):
            best, best_v = 0.0, 0
            for v, (label, _) in enumerate(row["variants"]):
                sc = _score(f, normalize(label), row["raw"])
                if sc > best:
                    best, best_v = sc, v
            if best >= threshold:
                candidates.append((best, f.code, i, best_v))
    candidates.sort(key=lambda x: -x[0])
    chosen: dict[str, tuple[float, int, int]] = {}
    used_rows: set[int] = set()
    for s, code, i, v in candidates:
        if code in chosen or i in used_rows:
            continue
        chosen[code] = (s, i, v)
        used_rows.add(i)

    results = []
    counts = {"khop": 0, "lech": 0, "khong_tim_thay": 0, "khong_co_du_lieu": 0}
    for f in numeric_fields:
        exp = to_number(expected.get(f.code))
        item: dict[str, Any] = {"code": f.code, "label": f.label, "group": f.group, "unit_label": f.unit_label,
                                "expected": exp, "found": None, "diff": None, "status": None,
                                "pdf_label": None, "pdf_raw": None, "page": None, "confidence": None}
        if f.code in chosen:
            s, i, v = chosen[f.code]
            row = rows[i]
            label, numbers = row["variants"][v]
            found = numbers[0]
            item.update(found=found, pdf_label=label, pdf_raw=row["raw"], page=row["page"],
                        confidence=round(s, 2))
            if exp is None:
                item["status"] = "khong_co_du_lieu"
            else:
                diff = round(found - exp, 4)
                tol = max(tolerance, 0.1 if f.data_type == "formula" else 0)
                item["diff"] = diff
                item["status"] = "khop" if abs(diff) <= tol + 1e-9 else "lech"
        else:
            item["status"] = "khong_tim_thay"
        counts[item["status"]] += 1
        results.append(item)
    checked = counts["khop"] + counts["lech"]
    summary = {**counts, "total": len(results), "match_rate": round(counts["khop"] / checked * 100, 1) if checked else 0,
               "rows_extracted": len(rows)}
    return results, summary
