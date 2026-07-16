"""Lưu trữ dạng file cho relay test double — mô phỏng Google Sheet (JSON file)
+ Google Drive (thư mục file) của backup_server_gas thật.

Dùng file thật trên đĩa (không phải chỉ in-memory) để bài test #6 trong
docs/10-test-plan.md ("file còn nguyên sau khi máy chủ phụ khởi động lại")
có thể khởi tạo lại `RelayStorage` trỏ cùng thư mục và xác nhận dữ liệu
vẫn còn.
"""

from __future__ import annotations

import json
import threading
from dataclasses import asdict, dataclass, field
from pathlib import Path
from typing import Any


@dataclass
class RelayRecord:
    relay_id: str
    submission_id: str
    receipt_code: str
    idempotency_key: str
    organization_id: str
    template_id: str
    reporting_period_id: str
    submitter_name: str
    submitter_phone: str
    submitter_email: str | None
    note: str | None
    original_filename: str
    stored_filename: str
    file_size: int
    file_checksum: str
    submitted_at: str
    sync_status: str = "PENDING"
    retry_count: int = 0
    last_error: str | None = None
    locked_at: str | None = None
    lock_expires_at: str | None = None
    ip_address: str | None = None
    user_agent: str | None = None
    synced_at: str | None = None


class RelayStorage:
    """`root/metadata.json` = Sheet, `root/files/{relay_id}.xlsx` = Drive."""

    def __init__(self, root: Path) -> None:
        self.root = root
        self.files_dir = root / "files"
        self.files_dir.mkdir(parents=True, exist_ok=True)
        self.metadata_path = root / "metadata.json"
        self._lock = threading.Lock()
        if not self.metadata_path.exists():
            self.metadata_path.write_text("{}")

    def _read_all(self) -> dict[str, dict[str, Any]]:
        return json.loads(self.metadata_path.read_text() or "{}")

    def _write_all(self, data: dict[str, dict[str, Any]]) -> None:
        self.metadata_path.write_text(json.dumps(data, indent=2, ensure_ascii=False))

    def find_by_idempotency_key(self, idempotency_key: str) -> RelayRecord | None:
        with self._lock:
            for row in self._read_all().values():
                if row["idempotency_key"] == idempotency_key:
                    return RelayRecord(**row)
        return None

    def get(self, relay_id: str) -> RelayRecord | None:
        with self._lock:
            row = self._read_all().get(relay_id)
        return RelayRecord(**row) if row else None

    def save(self, record: RelayRecord) -> None:
        with self._lock:
            data = self._read_all()
            data[record.relay_id] = asdict(record)
            self._write_all(data)

    def list_by_status(self, status: str) -> list[RelayRecord]:
        with self._lock:
            return [RelayRecord(**row) for row in self._read_all().values() if row["sync_status"] == status]

    def file_path(self, relay_id: str) -> Path:
        return self.files_dir / f"{relay_id}.xlsx"

    def delete_file(self, relay_id: str) -> None:
        self.file_path(relay_id).unlink(missing_ok=True)
