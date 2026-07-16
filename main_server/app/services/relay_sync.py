"""Dịch vụ đồng bộ định kỳ từ máy chủ phụ về máy chủ chính.

Thuật toán chi tiết: docs/02-flows.md mục 2.3. Quy tắc bất biến quan trọng
nhất: KHÔNG BAO GIỜ gọi `ack` trước khi transaction Postgres đã commit, và
KHÔNG BAO GIỜ tạo bản ghi trùng khi cùng relay_id được tải lại do ack trước
đó bị mất (dựa vào idempotency_key, xem docs/06-dedup-idempotency.md).
"""

from __future__ import annotations

import asyncio
import base64
import hashlib
import logging
import uuid
from dataclasses import dataclass, field
from datetime import datetime, timezone
from pathlib import Path

from sqlalchemy.orm import Session, sessionmaker

from app.core.config import get_settings
from app.models.enums import BatchStatus, SubmissionSource
from app.models.relay import RelayImportBatch
from app.models.template import ReportTemplateVersion
from app.services.relay_client import RelayClient
from app.services.submission_service import IncomingFile, create_or_resubmit

logger = logging.getLogger("relay_sync")
settings = get_settings()


@dataclass
class SyncBatchResult:
    imported: int = 0
    failed: int = 0
    errors: list[str] = field(default_factory=list)


def _resolve_template_version(db: Session, template_id: uuid.UUID, submitted_at: datetime) -> ReportTemplateVersion | None:
    submitted_date = submitted_at.date()
    candidates = (
        db.query(ReportTemplateVersion)
        .filter(ReportTemplateVersion.template_id == template_id, ReportTemplateVersion.is_active.is_(True))
        .order_by(ReportTemplateVersion.version_no.desc())
        .all()
    )
    for candidate in candidates:
        if candidate.effective_from <= submitted_date and (
            candidate.effective_to is None or submitted_date <= candidate.effective_to
        ):
            return candidate
    return candidates[0] if candidates else None


def _save_relay_file(file_bytes: bytes, original_filename: str, submitted_at: datetime) -> tuple[str, str, Path]:
    ext = Path(original_filename or "upload.xlsx").suffix.lower() or ".xlsx"
    relative_dir = Path(f"{submitted_at.year:04d}") / f"{submitted_at.month:02d}"
    absolute_dir = settings.STORAGE_ROOT / relative_dir
    absolute_dir.mkdir(parents=True, exist_ok=True)
    stored_filename = f"{uuid.uuid4().hex}{ext}"
    absolute_path = absolute_dir / stored_filename
    absolute_path.write_bytes(file_bytes)
    return stored_filename, str(relative_dir / stored_filename), absolute_path


async def run_sync_once(session_factory: sessionmaker, relay_client: RelayClient) -> SyncBatchResult:
    result = SyncBatchResult()

    try:
        await relay_client.health()
    except Exception as exc:  # noqa: BLE001
        logger.info("Bỏ qua vòng đồng bộ: máy chủ phụ không phản hồi (%s)", exc)
        return result

    pending = await relay_client.list_pending()
    if not pending:
        return result

    batch_id = uuid.uuid4().hex
    relay_ids = [item["relay_id"] for item in pending[: settings.RELAY_SYNC_BATCH_SIZE]]

    db_batch_log: Session = session_factory()
    batch = RelayImportBatch(batch_id=batch_id)
    db_batch_log.add(batch)
    db_batch_log.flush()
    batch_pk = batch.id  # đọc trước khi đóng session để tránh DetachedInstanceError
    db_batch_log.commit()
    db_batch_log.close()

    lock_result = await relay_client.lock_batch(relay_ids, batch_id)
    locked_ids = lock_result.get("locked", relay_ids)

    for relay_id in locked_ids:
        db = session_factory()
        try:
            await _import_one_async(db, relay_client, relay_id, result)
        finally:
            db.close()

    db_batch_log = session_factory()
    persisted_batch = db_batch_log.get(RelayImportBatch, batch_pk)
    if persisted_batch is not None:
        persisted_batch.finished_at = datetime.now(timezone.utc)
        persisted_batch.status = BatchStatus.COMPLETED if not result.errors else BatchStatus.FAILED
        persisted_batch.imported_count = result.imported
        persisted_batch.failed_count = result.failed
        persisted_batch.error_summary = "; ".join(result.errors) or None
        db_batch_log.commit()
    db_batch_log.close()

    return result


async def _import_one_async(db: Session, relay_client: RelayClient, relay_id: str, result: SyncBatchResult) -> None:
    try:
        payload = await relay_client.download(relay_id)
        metadata = payload["metadata"]
        file_bytes = base64.b64decode(payload["file_base64"])

        actual_checksum = hashlib.sha256(file_bytes).hexdigest()
        if actual_checksum != metadata["file_checksum"]:
            await relay_client.mark_failed(relay_id, "checksum_mismatch")
            result.failed += 1
            result.errors.append(f"{relay_id}: checksum_mismatch")
            return

        organization_id = uuid.UUID(metadata["organization_id"])
        template_id = uuid.UUID(metadata["template_id"])
        reporting_period_id = uuid.UUID(metadata["reporting_period_id"])
        submitted_at = datetime.fromisoformat(metadata["submitted_at"])

        template_version = _resolve_template_version(db, template_id, submitted_at)
        if template_version is None:
            await relay_client.mark_failed(relay_id, "template_version_not_found")
            result.failed += 1
            result.errors.append(f"{relay_id}: template_version_not_found")
            return

        stored_filename, storage_path, _ = _save_relay_file(
            file_bytes, metadata.get("original_filename", "upload.xlsx"), submitted_at
        )

        incoming_file = IncomingFile(
            original_filename=metadata.get("original_filename", "upload.xlsx"),
            stored_filename=stored_filename,
            storage_path=storage_path,
            file_size=len(file_bytes),
            checksum_sha256=actual_checksum,
            mime_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        )

        create_or_resubmit(
            db,
            organization_id=organization_id,
            template_id=template_id,
            reporting_period_id=reporting_period_id,
            template_version_id=template_version.id,
            idempotency_key=metadata["idempotency_key"],
            file=incoming_file,
            submitted_at=submitted_at,
            source=SubmissionSource.BACKUP_SERVER,
            submitter_name=metadata.get("submitter_name", ""),
            submitter_phone=metadata.get("submitter_phone", ""),
            submitter_email=metadata.get("submitter_email"),
            note=metadata.get("note"),
            ip_address=metadata.get("ip_address"),
            user_agent=metadata.get("user_agent"),
            changed_by="RELAY_SYNC",
            preset_receipt_code=metadata["receipt_code"],
        )
        db.commit()  # PHẢI commit trước khi gọi ack — xem docs/02-flows.md

        ack_result = await relay_client.ack(relay_id, actual_checksum)
        if not ack_result.get("confirmed"):
            # Dữ liệu đã lưu chính thức ở main; relay tự giữ file để không mất
            # dữ liệu phía họ, vòng sau sẽ tự nhận diện qua idempotency_key.
            result.errors.append(f"{relay_id}: ack_not_confirmed")
        result.imported += 1

    except Exception as exc:  # noqa: BLE001
        db.rollback()
        try:
            await relay_client.release(relay_id)
        except Exception:  # noqa: BLE001
            pass
        result.failed += 1
        result.errors.append(f"{relay_id}: {exc}")


class RelaySyncScheduler:
    """Vòng lặp nền chạy trong FastAPI lifespan — start/stop cùng app."""

    def __init__(self, session_factory: sessionmaker) -> None:
        self._session_factory = session_factory
        self._task: asyncio.Task | None = None
        self.last_result: SyncBatchResult | None = None
        self.last_run_at: datetime | None = None

    async def _loop(self) -> None:
        while True:
            relay_client = RelayClient()
            try:
                self.last_result = await run_sync_once(self._session_factory, relay_client)
                self.last_run_at = datetime.now(timezone.utc)
            except Exception:  # noqa: BLE001
                logger.exception("Lỗi không mong đợi trong vòng đồng bộ relay")
            finally:
                await relay_client.aclose()
            await asyncio.sleep(settings.RELAY_SYNC_INTERVAL_SECONDS)

    def start(self) -> None:
        if settings.RELAY_SYNC_ENABLED and self._task is None:
            self._task = asyncio.create_task(self._loop())

    async def stop(self) -> None:
        if self._task is not None:
            self._task.cancel()
            self._task = None
