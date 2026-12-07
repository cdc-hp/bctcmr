"""Đọc file Excel mẫu để sinh trường dữ liệu, tạo file mẫu, và xuất báo cáo tổng hợp."""

import io
from datetime import datetime
from pathlib import Path
from typing import Any, Optional

from openpyxl import Workbook, load_workbook
from openpyxl.styles import Alignment, Border, Font, PatternFill, Side
from openpyxl.utils import get_column_letter
from openpyxl.worksheet.datavalidation import DataValidation

from .common import formula_names, make_code, normalize, period_label

HEADER_KEYS = {
    "code": ["ma truong", "ma chi tieu", "ma"],
    "label": ["ten chi tieu", "chi tieu", "ten truong", "noi dung", "ten"],
    "group": ["nhom", "nhom chi tieu"],
    "unit_label": ["don vi tinh", "dvt", "don vi"],
    "data_type": ["kieu du lieu", "kieu"],
    "aggregate": ["tong hop", "cach tong hop", "phep tong hop"],
    "required": ["bat buoc"],
    "formula": ["cong thuc"],
}

TYPE_MAP = {
    "so nguyen": "int", "int": "int", "integer": "int",
    "so": "number", "so thuc": "number", "so thap phan": "number", "number": "number",
    "van ban": "text", "chu": "text", "text": "text", "ghi chu": "text",
    "cong thuc": "formula", "formula": "formula", "ty le": "formula",
}
AGG_MAP = {
    "tong": "sum", "cong": "sum", "cong don": "sum", "sum": "sum",
    "trung binh": "avg", "avg": "avg", "tb": "avg",
    "lon nhat": "max", "max": "max", "nho nhat": "min", "min": "min",
    "khong": "none", "khong tong hop": "none", "none": "none", "": "none",
}
FREQ_MAP = {"thang": "month", "quy": "quarter", "nam": "year", "month": "month", "quarter": "quarter", "year": "year"}

TYPE_LABEL = {"int": "Số nguyên", "number": "Số thập phân", "text": "Văn bản", "formula": "Công thức"}
AGG_LABEL = {"sum": "Tổng", "avg": "Trung bình", "max": "Lớn nhất", "min": "Nhỏ nhất", "none": "Không tổng hợp"}
FREQ_LABEL = {"month": "Tháng", "quarter": "Quý", "year": "Năm"}


def _match_header(cell: Any) -> Optional[str]:
    text = normalize(cell)
    if not text:
        return None
    for key, names in HEADER_KEYS.items():
        if text in names:
            return key
    for key, names in HEADER_KEYS.items():
        if any(text.startswith(n) for n in names if len(n) > 3):
            return key
    return None


def _find_field_table(ws):
    for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 30)):
        mapping = {}
        for cell in row:
            key = _match_header(cell.value)
            if key and key not in mapping:
                mapping[key] = cell.column - 1
        if "label" in mapping and len(mapping) >= 2:
            return row[0].row, mapping
    return None, None


def _read_info(wb) -> dict[str, str]:
    info: dict[str, str] = {}
    for ws in wb.worksheets:
        for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 20), max_col=2, values_only=True):
            if len(row) < 2 or row[0] is None or row[1] is None:
                continue
            key = normalize(row[0])
            if key in ("ma mau", "ma bao cao"):
                info["code"] = str(row[1]).strip()
            elif key in ("ten mau", "ten bao cao"):
                info["name"] = str(row[1]).strip()
            elif key in ("ky bao cao", "tan suat"):
                info["frequency"] = FREQ_MAP.get(normalize(row[1]), "month")
            elif key == "mo ta":
                info["description"] = str(row[1]).strip()
    return info


def parse_template(content: bytes, filename: str) -> dict[str, Any]:
    try:
        wb = load_workbook(io.BytesIO(content), data_only=True)
    except Exception as exc:  # noqa: BLE001
        raise ValueError("Không đọc được file Excel. Hãy dùng định dạng .xlsx") from exc

    warnings: list[str] = []
    info = _read_info(wb)
    fields: list[dict[str, Any]] = []
    used: set[str] = set()

    sheet, header_row, mapping = None, None, None
    for ws in wb.worksheets:
        header_row, mapping = _find_field_table(ws)
        if mapping:
            sheet = ws
            break

    if sheet is not None:
        current_group = None
        for row in sheet.iter_rows(min_row=header_row + 1, values_only=True):
            def get(key):
                idx = mapping.get(key)
                return row[idx] if idx is not None and idx < len(row) else None

            label = get("label")
            if label is None or str(label).strip() == "":
                continue
            label = str(label).strip()
            code_raw = get("code")
            # Dòng chỉ có tên mà không có mã/kiểu -> coi là tiêu đề nhóm
            if "code" in mapping and (code_raw is None or str(code_raw).strip() == "") and get("data_type") is None:
                current_group = label
                continue
            code = str(code_raw).strip().upper().replace(" ", "_") if code_raw else make_code(label, used)
            if code in used and code_raw:
                warnings.append(f"Mã trường '{code}' bị trùng, đã đổi tên tự động")
                code = make_code(code, used)
            used.add(code)
            data_type = TYPE_MAP.get(normalize(get("data_type")), "int")
            formula = str(get("formula")).strip() if get("formula") else None
            if formula:
                data_type = "formula"
                formula = formula.lstrip("=").replace("{", "").replace("}", "")
            aggregate = AGG_MAP.get(normalize(get("aggregate")), None)
            if aggregate is None:
                aggregate = "none" if data_type in ("text", "formula") else "sum"
            if data_type in ("text", "formula"):
                aggregate = "none"
            required = normalize(get("required")) in ("co", "x", "1", "yes", "true", "bat buoc")
            fields.append({
                "code": code, "label": label,
                "group": (str(get("group")).strip() if get("group") else current_group),
                "unit_label": str(get("unit_label")).strip() if get("unit_label") else None,
                "data_type": data_type, "aggregate": aggregate, "required": required, "formula": formula,
            })
    else:
        # Không có bảng định nghĩa: lấy dòng tiêu đề đầu tiên của sheet đầu làm danh sách trường
        ws = wb.worksheets[0]
        for row in ws.iter_rows(min_row=1, max_row=min(ws.max_row, 30), values_only=True):
            labels = [str(v).strip() for v in row if isinstance(v, str) and v.strip()]
            if len(labels) >= 2:
                for label in labels:
                    if normalize(label) in ("stt", "ten don vi", "don vi", "tram y te", "ghi chu"):
                        continue
                    fields.append({"code": make_code(label, used), "label": label, "group": None, "unit_label": None,
                                   "data_type": "int", "aggregate": "sum", "required": False, "formula": None})
                break
        warnings.append("Không thấy bảng định nghĩa trường (cột 'Tên chỉ tiêu'). Đã lấy dòng tiêu đề đầu tiên làm "
                        "danh sách trường, mặc định kiểu số nguyên và tổng hợp bằng phép cộng. Hãy kiểm tra lại.")

    if not fields:
        raise ValueError("Không tìm thấy trường dữ liệu nào trong file")

    codes = {f["code"] for f in fields}
    for f in fields:
        if f["formula"]:
            try:
                missing = formula_names(f["formula"]) - codes
            except (ValueError, SyntaxError):
                warnings.append(f"Công thức của '{f['label']}' không hợp lệ: {f['formula']}")
                continue
            if missing:
                warnings.append(f"Công thức của '{f['label']}' dùng mã chưa có: {', '.join(sorted(missing))}")

    stem = Path(filename).stem
    return {
        "code": info.get("code") or make_code(stem, set())[:32],
        "name": info.get("name") or stem.replace("_", " "),
        "description": info.get("description"),
        "frequency": info.get("frequency", "month"),
        "source_filename": filename,
        "fields": fields,
        "warnings": warnings,
    }


# ---------- File mẫu ----------

SAMPLE_FIELDS = [
    # code, label, group, unit, type, aggregate, required, formula
    ("DT_DUOI1", "Số trẻ dưới 1 tuổi (đối tượng)", "Trẻ dưới 1 tuổi", "trẻ", "int", "sum", True, None),
    ("TRE_DE", "Số trẻ đẻ ra sống", "Trẻ dưới 1 tuổi", "trẻ", "int", "sum", True, None),
    ("VGB_24H", "Tiêm VGB sơ sinh trong 24 giờ", "Trẻ dưới 1 tuổi", "trẻ", "int", "sum", True, None),
    ("BCG", "Tiêm BCG", "Trẻ dưới 1 tuổi", "trẻ", "int", "sum", True, None),
    ("DPT_VGB_HIB1", "DPT-VGB-Hib mũi 1", "Trẻ dưới 1 tuổi", "trẻ", "int", "sum", True, None),
    ("DPT_VGB_HIB2", "DPT-VGB-Hib mũi 2", "Trẻ dưới 1 tuổi", "trẻ", "int", "sum", True, None),
    ("DPT_VGB_HIB3", "DPT-VGB-Hib mũi 3", "Trẻ dưới 1 tuổi", "trẻ", "int", "sum", True, None),
    ("OPV3", "Uống bại liệt OPV lần 3", "Trẻ dưới 1 tuổi", "trẻ", "int", "sum", True, None),
    ("IPV1", "Tiêm bại liệt IPV mũi 1", "Trẻ dưới 1 tuổi", "trẻ", "int", "sum", True, None),
    ("SOI1", "Tiêm Sởi mũi 1", "Trẻ dưới 1 tuổi", "trẻ", "int", "sum", True, None),
    ("TCDD", "Tiêm chủng đầy đủ", "Trẻ dưới 1 tuổi", "trẻ", "int", "sum", True, None),
    ("TL_TCDD", "Tỷ lệ tiêm chủng đầy đủ", "Trẻ dưới 1 tuổi", "%", "formula", "none", False, "TCDD / DT_DUOI1 * 100"),
    ("DT_18T", "Số trẻ 18 tháng (đối tượng)", "Trẻ 18 tháng", "trẻ", "int", "sum", True, None),
    ("SOI_RUBELLA", "Tiêm Sởi-Rubella", "Trẻ 18 tháng", "trẻ", "int", "sum", True, None),
    ("DPT4", "Tiêm DPT mũi 4", "Trẻ 18 tháng", "trẻ", "int", "sum", True, None),
    ("TL_SR", "Tỷ lệ tiêm Sởi-Rubella", "Trẻ 18 tháng", "%", "formula", "none", False, "SOI_RUBELLA / DT_18T * 100"),
    ("PNCT", "Số phụ nữ có thai", "Phụ nữ có thai", "người", "int", "sum", True, None),
    ("UV2", "Tiêm uốn ván 2+", "Phụ nữ có thai", "người", "int", "sum", True, None),
    ("PU_THUONG", "Phản ứng thông thường sau tiêm", "An toàn tiêm chủng", "ca", "int", "sum", False, None),
    ("TB_NANG", "Tai biến nặng sau tiêm", "An toàn tiêm chủng", "ca", "int", "sum", False, None),
    ("BUOI_TIEM", "Số buổi tiêm chủng trong tháng", "Tổ chức tiêm chủng", "buổi", "int", "sum", False, None),
    ("NHIET_DO_TU", "Nhiệt độ tủ bảo quản trung bình", "Tổ chức tiêm chủng", "°C", "number", "avg", False, None),
    ("GHI_CHU", "Ghi chú", "Khác", None, "text", "none", False, None),
]

HEAD_FILL = PatternFill("solid", fgColor="0F766E")
SUB_FILL = PatternFill("solid", fgColor="CCFBF1")
THIN = Side(style="thin", color="CBD5E1")
BORDER = Border(left=THIN, right=THIN, top=THIN, bottom=THIN)


def build_sample_template() -> bytes:
    wb = Workbook()
    info = wb.active
    info.title = "Thong tin"
    info["A1"] = "THÔNG TIN MẪU BÁO CÁO"
    info["A1"].font = Font(bold=True, size=14, color="0F766E")
    rows = [("Mã mẫu", "TCMR_THANG"), ("Tên mẫu", "Báo cáo tiêm chủng mở rộng hàng tháng"),
            ("Kỳ báo cáo", "Tháng"), ("Mô tả", "Mẫu minh hoạ. Sửa sheet 'Truong du lieu' rồi tải lên lại.")]
    for i, (k, v) in enumerate(rows, start=3):
        info.cell(i, 1, k).font = Font(bold=True)
        info.cell(i, 2, v)
    info.column_dimensions["A"].width = 18
    info.column_dimensions["B"].width = 60
    dv_freq = DataValidation(type="list", formula1='"Tháng,Quý,Năm"', allow_blank=False)
    info.add_data_validation(dv_freq)
    dv_freq.add("B5")

    ws = wb.create_sheet("Truong du lieu")
    headers = ["STT", "Mã trường", "Tên chỉ tiêu", "Nhóm", "Đơn vị tính", "Kiểu dữ liệu", "Tổng hợp", "Bắt buộc", "Công thức"]
    widths = [6, 18, 42, 22, 12, 16, 16, 10, 30]
    for c, (h, w) in enumerate(zip(headers, widths), start=1):
        cell = ws.cell(1, c, h)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = HEAD_FILL
        cell.alignment = Alignment(horizontal="center", vertical="center")
        cell.border = BORDER
        ws.column_dimensions[get_column_letter(c)].width = w
    ws.row_dimensions[1].height = 24
    for r, (code, label, group, unit, dtype, agg, req, formula) in enumerate(SAMPLE_FIELDS, start=2):
        vals = [r - 1, code, label, group, unit, TYPE_LABEL[dtype], AGG_LABEL[agg], "Có" if req else "", formula]
        for c, v in enumerate(vals, start=1):
            cell = ws.cell(r, c, v)
            cell.border = BORDER
    ws.freeze_panes = "A2"
    last = len(SAMPLE_FIELDS) + 200
    dv_type = DataValidation(type="list", formula1='"Số nguyên,Số thập phân,Văn bản,Công thức"', allow_blank=True)
    dv_agg = DataValidation(type="list", formula1='"Tổng,Trung bình,Lớn nhất,Nhỏ nhất,Không tổng hợp"', allow_blank=True)
    dv_req = DataValidation(type="list", formula1='"Có,Không"', allow_blank=True)
    for dv, col in ((dv_type, "F"), (dv_agg, "G"), (dv_req, "H")):
        ws.add_data_validation(dv)
        dv.add(f"{col}2:{col}{last}")

    guide = wb.create_sheet("Huong dan")
    lines = [
        "HƯỚNG DẪN TẠO MẪU BÁO CÁO",
        "",
        "1. Sheet 'Thong tin': mã mẫu (không dấu, không cách), tên mẫu, kỳ báo cáo (Tháng/Quý/Năm).",
        "2. Sheet 'Truong du lieu': mỗi dòng là một chỉ tiêu Trạm Y tế cần nhập.",
        "   - Mã trường: viết hoa, không dấu, dùng trong công thức. Bỏ trống thì hệ thống tự sinh.",
        "   - Kiểu dữ liệu: Số nguyên, Số thập phân, Văn bản, Công thức.",
        "   - Tổng hợp: cách CDC gộp số liệu các Trạm (Tổng, Trung bình, Lớn nhất, Nhỏ nhất, Không tổng hợp).",
        "   - Công thức: dùng mã trường và + - * /, ví dụ TCDD / DT_DUOI1 * 100. Được tính lại sau khi tổng hợp.",
        "   - Dòng chỉ có Tên chỉ tiêu (không mã, không kiểu) được coi là tiêu đề nhóm cho các dòng phía dưới.",
        "3. Tải file lên ở mục 'Mẫu báo cáo', kiểm tra bản xem trước rồi bấm Lưu.",
    ]
    for i, line in enumerate(lines, start=1):
        guide.cell(i, 1, line)
    guide["A1"].font = Font(bold=True, size=14, color="0F766E")
    guide.column_dimensions["A"].width = 110

    wb.active = 1
    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()


def _fmt(value: Any) -> Any:
    if isinstance(value, float) and value.is_integer():
        return int(value)
    return value


def export_aggregate(template, period: str, totals: dict[str, Any], unit_rows: list[tuple[Any, dict[str, Any], str]],
                     cdc_name: str, missing: list[str]) -> bytes:
    wb = Workbook()
    ws = wb.active
    ws.title = "Tong hop"
    n_units = len(unit_rows)
    last_col = 5 + n_units
    ws.merge_cells(start_row=1, start_column=1, end_row=1, end_column=max(last_col, 5))
    ws["A1"] = cdc_name.upper()
    ws["A1"].font = Font(bold=True, size=11, color="0F766E")
    ws.merge_cells(start_row=2, start_column=1, end_row=2, end_column=max(last_col, 5))
    ws["A2"] = template.name.upper()
    ws["A2"].font = Font(bold=True, size=15)
    ws["A2"].alignment = Alignment(horizontal="center")
    ws.merge_cells(start_row=3, start_column=1, end_row=3, end_column=max(last_col, 5))
    ws["A3"] = f"{period_label(period)}  ·  Tổng hợp từ {n_units} Trạm Y tế  ·  Xuất lúc {datetime.now():%H:%M %d/%m/%Y}"
    ws["A3"].alignment = Alignment(horizontal="center")
    ws["A3"].font = Font(italic=True, color="475569")

    headers = ["STT", "Chỉ tiêu", "Đơn vị tính", "Cách tổng hợp", "TỔNG HỢP CDC"] + [u.name for u, _, _ in unit_rows]
    hr = 5
    for c, h in enumerate(headers, start=1):
        cell = ws.cell(hr, c, h)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = HEAD_FILL
        cell.alignment = Alignment(horizontal="center", vertical="center", wrap_text=True)
        cell.border = BORDER
    ws.row_dimensions[hr].height = 42

    r = hr + 1
    stt = 0
    current_group = object()
    for f in template.fields:
        if f.group != current_group:
            current_group = f.group
            if f.group:
                ws.merge_cells(start_row=r, start_column=1, end_row=r, end_column=len(headers))
                cell = ws.cell(r, 1, f.group)
                cell.font = Font(bold=True, color="134E4A")
                cell.fill = SUB_FILL
                r += 1
        stt += 1
        agg = "Theo công thức" if f.data_type == "formula" else AGG_LABEL.get(f.aggregate, "")
        row = [stt, f.label, f.unit_label or "", agg, _fmt(totals.get(f.code))]
        row += [_fmt(vals.get(f.code)) for _, vals, _ in unit_rows]
        for c, v in enumerate(row, start=1):
            cell = ws.cell(r, c, v)
            cell.border = BORDER
            if c == 5:
                cell.font = Font(bold=True, color="0F766E")
            if c >= 5 and isinstance(v, (int, float)):
                cell.number_format = "#,##0.##" if isinstance(v, float) else "#,##0"
        r += 1

    ws.column_dimensions["A"].width = 6
    ws.column_dimensions["B"].width = 42
    ws.column_dimensions["C"].width = 11
    ws.column_dimensions["D"].width = 15
    ws.column_dimensions["E"].width = 16
    for i in range(n_units):
        ws.column_dimensions[get_column_letter(6 + i)].width = 14
    ws.freeze_panes = f"C{hr + 1}"

    if missing:
        r += 1
        ws.cell(r, 2, f"Chưa nộp báo cáo ({len(missing)}): " + ", ".join(missing)).font = Font(italic=True, color="B91C1C")

    st = wb.create_sheet("Trang thai")
    for c, h in enumerate(["Trạm Y tế", "Trạng thái"], start=1):
        cell = st.cell(1, c, h)
        cell.font = Font(bold=True, color="FFFFFF")
        cell.fill = HEAD_FILL
    for i, (u, _, status) in enumerate(unit_rows, start=2):
        st.cell(i, 1, u.name)
        st.cell(i, 2, status)
    for j, name in enumerate(missing, start=len(unit_rows) + 2):
        st.cell(j, 1, name)
        st.cell(j, 2, "Chưa nộp").font = Font(color="B91C1C")
    st.column_dimensions["A"].width = 40
    st.column_dimensions["B"].width = 16

    buf = io.BytesIO()
    wb.save(buf)
    return buf.getvalue()
