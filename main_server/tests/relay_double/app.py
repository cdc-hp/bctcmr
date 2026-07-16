"""Test double mô phỏng API của backup_server_gas (Google Apps Script Web App).

CHỈ dùng cho pytest trong sandbox không có quyền truy cập Google thật — xem
docs/01-architecture.md mục 1.4. Cùng field, cùng trạng thái, cùng quy tắc
chống trùng/khoá/ack với API contract thật ở docs/05-api-contract.md mục 5.2,
nhưng lưu trên đĩa cục bộ (JSON + thư mục file) thay vì Sheet/Drive.
"""

from __future__ import annotations

import base64
import hashlib
import secrets
import uuid
from datetime import datetime, timedelta, timezone
from typing import Any

from fastapi import FastAPI, HTTPException, Query, Request, status
from fastapi.middleware.cors import CORSMiddleware

from tests.relay_double.storage import RelayRecord, RelayStorage

ZIP_MAGIC_BYTES = b"PK\x03\x04"
MAX_RETRY_BEFORE_REJECTED = 5
LOCK_TTL_MINUTES = 10


def _now_iso() -> str:
    return datetime.now(timezone.utc).isoformat()


def _new_receipt_code(year: int) -> str:
    return f"TCMR-{year}-B{secrets.token_hex(3).upper()}"


def create_relay_double_app(
    storage: RelayStorage,
    token: str,
    max_file_size_bytes: int = 10 * 1024 * 1024,
    catalog: dict[str, Any] | None = None,
) -> FastAPI:
    """`catalog` mô phỏng sheet `Catalog` của backup_server_gas thật (mục 5.2)
    cho action `config` — chỉ cần khi muốn test/demo trang nộp công khai gọi
    thẳng vào relay double; các test pytest về đồng bộ không dùng tới."""
    app = FastAPI(title="Relay test double (mô phỏng GAS Web App)")
    # GAS Web App triển khai "Anyone" tự động cho phép gọi cross-origin; test
    # double cần khai báo CORS thủ công để dùng được cho demo trình duyệt
    # thật (không ảnh hưởng tới pytest vì đó dùng ASGITransport, không qua CORS).
    app.add_middleware(
        CORSMiddleware, allow_origins=["*"], allow_methods=["*"], allow_headers=["*"]
    )
    catalog = catalog or {"organizations": [], "templates": [], "reporting_periods": [], "captcha_enabled": False}

    def _require_token(body_or_query_token: str | None) -> None:
        if body_or_query_token != token:
            raise HTTPException(status.HTTP_401_UNAUTHORIZED, "invalid_token")

    @app.get("/")
    async def dispatch_get(action: str = Query(...), relay_id: str | None = None, token_param: str | None = Query(None, alias="token")):
        if action == "health":
            return {"status": "ready"}

        if action == "config":
            return catalog

        if action == "pending":
            _require_token(token_param)
            items = storage.list_by_status("PENDING")
            return {
                "items": [
                    {
                        "relay_id": r.relay_id,
                        "organization_id": r.organization_id,
                        "template_id": r.template_id,
                        "reporting_period_id": r.reporting_period_id,
                        "file_checksum": r.file_checksum,
                        "submitted_at": r.submitted_at,
                        "retry_count": r.retry_count,
                    }
                    for r in items
                ]
            }

        if action == "download":
            _require_token(token_param)
            record = storage.get(relay_id or "")
            if record is None:
                raise HTTPException(status.HTTP_404_NOT_FOUND, "relay_id not found")
            record.sync_status = "SYNCING"
            storage.save(record)
            file_bytes = storage.file_path(record.relay_id).read_bytes()
            return {
                "metadata": {
                    "relay_id": record.relay_id,
                    "submission_id": record.submission_id,
                    "receipt_code": record.receipt_code,
                    "idempotency_key": record.idempotency_key,
                    "organization_id": record.organization_id,
                    "template_id": record.template_id,
                    "reporting_period_id": record.reporting_period_id,
                    "submitter_name": record.submitter_name,
                    "submitter_phone": record.submitter_phone,
                    "submitter_email": record.submitter_email,
                    "note": record.note,
                    "original_filename": record.original_filename,
                    "file_size": record.file_size,
                    "file_checksum": record.file_checksum,
                    "submitted_at": record.submitted_at,
                },
                "file_base64": base64.b64encode(file_bytes).decode("ascii"),
            }

        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"unknown action: {action}")

    @app.post("/")
    async def dispatch_post(request: Request, action: str = Query(...)):
        body: dict[str, Any] = await request.json()

        if action == "upload":
            return _handle_upload(storage, body, max_file_size_bytes)

        _require_token(body.get("token"))

        if action == "lock-batch":
            return _handle_lock_batch(storage, body)
        if action == "ack":
            return _handle_ack(storage, body)
        if action == "release":
            return _handle_release(storage, body)
        if action == "mark-failed":
            return _handle_mark_failed(storage, body)

        raise HTTPException(status.HTTP_400_BAD_REQUEST, f"unknown action: {action}")

    return app


def _handle_upload(storage: RelayStorage, body: dict[str, Any], max_file_size_bytes: int) -> dict[str, Any]:
    idempotency_key = body["idempotency_key"]
    existing = storage.find_by_idempotency_key(idempotency_key)
    if existing is not None:
        return {"receipt_code": existing.receipt_code, "relay_id": existing.relay_id, "note": "idempotency_key đã tồn tại, trả lại kết quả cũ"}

    try:
        file_bytes = base64.b64decode(body["file_base64"], validate=True)
    except Exception as exc:  # noqa: BLE001
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "File base64 không hợp lệ") from exc

    if len(file_bytes) == 0 or not file_bytes.startswith(ZIP_MAGIC_BYTES):
        raise HTTPException(status.HTTP_422_UNPROCESSABLE_ENTITY, "Sai định dạng file")
    if len(file_bytes) > max_file_size_bytes:
        raise HTTPException(status.HTTP_413_REQUEST_ENTITY_TOO_LARGE, "File vượt quá dung lượng cho phép")

    relay_id = str(uuid.uuid4())
    checksum = hashlib.sha256(file_bytes).hexdigest()
    now = datetime.now(timezone.utc)

    storage.file_path(relay_id).write_bytes(file_bytes)
    record = RelayRecord(
        relay_id=relay_id,
        submission_id=relay_id,
        receipt_code=_new_receipt_code(now.year),
        idempotency_key=idempotency_key,
        organization_id=body["organization_id"],
        template_id=body["template_id"],
        reporting_period_id=body["reporting_period_id"],
        submitter_name=body.get("submitter_name", ""),
        submitter_phone=body.get("submitter_phone", ""),
        submitter_email=body.get("submitter_email"),
        note=body.get("note"),
        original_filename=body.get("original_filename", "upload.xlsx"),
        stored_filename=f"{relay_id}.xlsx",
        file_size=len(file_bytes),
        file_checksum=checksum,
        submitted_at=now.isoformat(),
        ip_address=body.get("ip_address"),
        user_agent=body.get("user_agent"),
    )
    storage.save(record)
    return {"receipt_code": record.receipt_code, "relay_id": relay_id}


def _handle_lock_batch(storage: RelayStorage, body: dict[str, Any]) -> dict[str, Any]:
    now = datetime.now(timezone.utc)
    expires = now + timedelta(minutes=LOCK_TTL_MINUTES)
    locked: list[str] = []
    already_locked: list[str] = []

    for relay_id in body["relay_ids"]:
        record = storage.get(relay_id)
        if record is None:
            continue
        if record.sync_status != "PENDING":
            already_locked.append(relay_id)
            continue
        record.sync_status = "LOCKED"
        record.locked_at = now.isoformat()
        record.lock_expires_at = expires.isoformat()
        storage.save(record)
        locked.append(relay_id)

    return {"locked": locked, "already_locked": already_locked}


def _handle_ack(storage: RelayStorage, body: dict[str, Any]) -> dict[str, Any]:
    record = storage.get(body["relay_id"])
    if record is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "relay_id not found")

    if record.file_checksum != body["main_checksum"]:
        record.sync_status = "PENDING"
        record.retry_count += 1
        record.last_error = "ack_checksum_mismatch"
        storage.save(record)
        return {"confirmed": False, "reason": "checksum_mismatch"}

    # Chỉ xoá file + rút gọn dữ liệu SAU KHI xác nhận checksum khớp — mục 9 đề bài.
    storage.delete_file(record.relay_id)
    record.sync_status = "SYNCED"
    record.synced_at = _now_iso()
    record.original_filename = ""
    record.stored_filename = ""
    record.submitter_name = ""
    record.submitter_phone = ""
    record.submitter_email = None
    record.ip_address = None
    record.user_agent = None
    record.last_error = None
    storage.save(record)
    return {"confirmed": True}


def _handle_release(storage: RelayStorage, body: dict[str, Any]) -> dict[str, Any]:
    record = storage.get(body["relay_id"])
    if record is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "relay_id not found")
    record.sync_status = "PENDING"
    record.locked_at = None
    record.lock_expires_at = None
    storage.save(record)
    return {"released": True}


def _handle_mark_failed(storage: RelayStorage, body: dict[str, Any]) -> dict[str, Any]:
    record = storage.get(body["relay_id"])
    if record is None:
        raise HTTPException(status.HTTP_404_NOT_FOUND, "relay_id not found")
    record.retry_count += 1
    record.last_error = body.get("error", "unknown_error")
    record.sync_status = "REJECTED" if record.retry_count >= MAX_RETRY_BEFORE_REJECTED else "PENDING"
    storage.save(record)
    return {"status": record.sync_status}
