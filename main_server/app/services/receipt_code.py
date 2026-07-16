"""Sinh mã tiếp nhận — quy tắc chi tiết ở docs/07-receipt-code.md."""

from datetime import date

from sqlalchemy import text
from sqlalchemy.orm import Session


def generate_receipt_code(db: Session, *, year: int | None = None) -> str:
    year = year or date.today().year
    sequence_name = f"receipt_seq_{year}"
    db.execute(text(f'CREATE SEQUENCE IF NOT EXISTS "{sequence_name}" START 1'))
    seq_no = db.execute(text(f'SELECT nextval(\'"{sequence_name}"\')')).scalar_one()
    return f"TCMR-{year}-{seq_no:06d}"
