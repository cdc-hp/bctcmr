import ast
import re
import unicodedata
from typing import Any, Optional


def strip_accents(text: str) -> str:
    text = unicodedata.normalize("NFD", text)
    text = "".join(c for c in text if unicodedata.category(c) != "Mn")
    return text.replace("đ", "d").replace("Đ", "D")


def normalize(text: Any) -> str:
    """Chuẩn hoá để so khớp: bỏ dấu, chữ thường, gộp khoảng trắng, bỏ ký tự lạ."""
    if text is None:
        return ""
    text = strip_accents(str(text)).lower()
    text = re.sub(r"[^a-z0-9%]+", " ", text)
    return re.sub(r"\s+", " ", text).strip()


def make_code(label: str, used: set[str]) -> str:
    base = re.sub(r"[^A-Z0-9]+", "_", strip_accents(label).upper()).strip("_")[:40] or "TRUONG"
    if base[0].isdigit():
        base = "F_" + base
    code, i = base, 2
    while code in used:
        code = f"{base}_{i}"
        i += 1
    used.add(code)
    return code


def to_number(value: Any) -> Optional[float]:
    """Đọc số kiểu Việt Nam (1.234,5) lẫn kiểu quốc tế (1,234.5)."""
    if value is None or value == "":
        return None
    if isinstance(value, bool):
        return None
    if isinstance(value, (int, float)):
        return float(value)
    s = str(value).strip().replace(" ", "").replace("%", "")
    if not s:
        return None
    if "," in s and "." in s:
        if s.rfind(",") > s.rfind("."):
            s = s.replace(".", "").replace(",", ".")
        else:
            s = s.replace(",", "")
    elif "," in s:
        parts = s.split(",")
        s = s.replace(",", "") if all(len(p) == 3 for p in parts[1:]) else s.replace(",", ".")
    elif s.count(".") > 1 or (s.count(".") == 1 and len(s.split(".")[1]) == 3 and len(s.split(".")[0]) <= 3 and s.split(".")[0] not in ("0", "")):
        s = s.replace(".", "")
    try:
        return float(s)
    except ValueError:
        return None


_ALLOWED = (ast.Expression, ast.BinOp, ast.UnaryOp, ast.Add, ast.Sub, ast.Mult, ast.Div, ast.USub, ast.UAdd,
            ast.Constant, ast.Name, ast.Load)


def formula_names(expr: str) -> set[str]:
    tree = ast.parse(expr, mode="eval")
    for node in ast.walk(tree):
        if not isinstance(node, _ALLOWED):
            raise ValueError(f"Công thức không hợp lệ: {expr}")
    return {n.id for n in ast.walk(tree) if isinstance(n, ast.Name)}


def eval_formula(expr: str, values: dict[str, Any]) -> Optional[float]:
    """Tính công thức an toàn, chỉ cho phép + - * / và mã trường."""
    try:
        tree = ast.parse(expr, mode="eval")
    except SyntaxError:
        return None

    def ev(node):
        if not isinstance(node, _ALLOWED):
            raise ValueError
        if isinstance(node, ast.Expression):
            return ev(node.body)
        if isinstance(node, ast.Constant):
            if not isinstance(node.value, (int, float)):
                raise ValueError
            return float(node.value)
        if isinstance(node, ast.Name):
            v = to_number(values.get(node.id))
            if v is None:
                raise ValueError
            return v
        if isinstance(node, ast.UnaryOp):
            v = ev(node.operand)
            return -v if isinstance(node.op, ast.USub) else v
        left, right = ev(node.left), ev(node.right)
        if isinstance(node.op, ast.Add):
            return left + right
        if isinstance(node.op, ast.Sub):
            return left - right
        if isinstance(node.op, ast.Mult):
            return left * right
        if right == 0:
            raise ZeroDivisionError
        return left / right

    try:
        return round(ev(tree), 2)
    except (ValueError, ZeroDivisionError):
        return None


def apply_formulas(fields, values: dict[str, Any]) -> dict[str, Any]:
    out = dict(values)
    for f in fields:
        if f.data_type == "formula" and f.formula:
            out[f.code] = eval_formula(f.formula, out)
    return out


def period_label(period: str) -> str:
    if re.fullmatch(r"\d{4}-\d{2}", period):
        y, m = period.split("-")
        return f"Tháng {int(m)}/{y}"
    if re.fullmatch(r"\d{4}-Q[1-4]", period):
        y, q = period.split("-Q")
        return f"Quý {q}/{y}"
    return f"Năm {period}"


def valid_period(period: str, frequency: str) -> bool:
    pattern = {"month": r"\d{4}-(0[1-9]|1[0-2])", "quarter": r"\d{4}-Q[1-4]", "year": r"\d{4}"}[frequency]
    return re.fullmatch(pattern, period) is not None
