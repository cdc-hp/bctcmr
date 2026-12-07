"""Nạp ảnh chụp dữ liệu (tcmr_snapshot.json tải từ Google Drive) vào CSDL đang cấu hình.

    python -m app.restore tcmr_snapshot.json
"""

import json
import sys

from .db import Base, SessionLocal, engine
from .services.storage import import_snapshot


def main() -> None:
    if len(sys.argv) != 2:
        raise SystemExit("Cách dùng: python -m app.restore <file.json>")
    with open(sys.argv[1], encoding="utf-8") as f:
        data = json.load(f)
    Base.metadata.create_all(engine)
    with SessionLocal() as db:
        n = import_snapshot(db, data)
    print(f"Đã nạp {n} dòng vào {engine.url.render_as_string(hide_password=True)}")


if __name__ == "__main__":
    main()
