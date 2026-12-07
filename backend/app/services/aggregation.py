from typing import Any, Iterable

from .common import apply_formulas, to_number

INCLUDED_STATUSES = ("submitted", "approved")


def aggregate(fields, value_sets: Iterable[dict[str, Any]]) -> dict[str, Any]:
    """Gộp số liệu nhiều Trạm theo cách tổng hợp khai báo trong mẫu, rồi tính lại công thức."""
    value_sets = list(value_sets)
    totals: dict[str, Any] = {}
    for f in fields:
        if f.data_type in ("text", "formula") or f.aggregate == "none":
            totals[f.code] = None
            continue
        nums = [n for n in (to_number(v.get(f.code)) for v in value_sets) if n is not None]
        if not nums:
            totals[f.code] = None
        elif f.aggregate == "sum":
            totals[f.code] = round(sum(nums), 4)
        elif f.aggregate == "avg":
            totals[f.code] = round(sum(nums) / len(nums), 2)
        elif f.aggregate == "max":
            totals[f.code] = max(nums)
        elif f.aggregate == "min":
            totals[f.code] = min(nums)
        if isinstance(totals[f.code], float) and totals[f.code].is_integer():
            totals[f.code] = int(totals[f.code])
    return apply_formulas(fields, totals)
