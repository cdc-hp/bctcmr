import base64
import hashlib
import uuid
from datetime import datetime, timezone

import httpx
import pytest

from app.models.relay import IdempotencyRecord
from app.models.submission import Submission
from app.services.relay_client import RelayClient
from app.services.relay_sync import run_sync_once
from tests.conftest import TestSessionLocal, settings
from tests.relay_double.app import create_relay_double_app
from tests.relay_double.storage import RelayStorage


def _make_relay_client(tmp_path) -> tuple[RelayClient, RelayStorage]:
    storage = RelayStorage(tmp_path / "relay_storage")
    relay_app = create_relay_double_app(storage, token=settings.RELAY_TOKEN)
    async_client = httpx.AsyncClient(transport=httpx.ASGITransport(app=relay_app), base_url="http://relaytest")
    return RelayClient(client=async_client), storage


async def _upload_to_relay(relay_client: RelayClient, seed_catalog, file_bytes: bytes, idem: str | None = None) -> dict:
    body = {
        "organization_id": str(seed_catalog["organization"].id),
        "template_id": str(seed_catalog["template"].id),
        "reporting_period_id": str(seed_catalog["period"].id),
        "submitter_name": "Nguyen Van B",
        "submitter_phone": "0911111111",
        "submitter_email": None,
        "note": None,
        "idempotency_key": idem or str(uuid.uuid4()),
        "original_filename": "baocao.xlsx",
        "file_base64": base64.b64encode(file_bytes).decode("ascii"),
        "file_size": len(file_bytes),
    }
    resp = await relay_client._client.post("", params={"action": "upload"}, json=body)
    resp.raise_for_status()
    return resp.json()


@pytest.mark.asyncio
async def test_full_sync_flow_imports_and_relay_deletes_file(tmp_path, seed_catalog, sample_xlsx_bytes, db_session):
    relay_client, storage = _make_relay_client(tmp_path)
    try:
        upload_result = await _upload_to_relay(relay_client, seed_catalog, sample_xlsx_bytes)
        relay_id = upload_result["relay_id"]
        receipt_code = upload_result["receipt_code"]
        assert receipt_code.startswith("TCMR-")
        assert receipt_code.split("-")[-1].startswith("B")

        result = await run_sync_once(TestSessionLocal, relay_client)
        assert result.imported == 1
        assert result.failed == 0

        submission = db_session.query(Submission).filter_by(receipt_code=receipt_code).one()
        assert submission.source.value == "BACKUP_SERVER"
        assert submission.organization_id == seed_catalog["organization"].id

        record = storage.get(relay_id)
        assert record.sync_status == "SYNCED"
        assert not storage.file_path(relay_id).exists()  # relay đã xoá file sau ACK hợp lệ
    finally:
        await relay_client.aclose()


@pytest.mark.asyncio
async def test_checksum_mismatch_keeps_relay_file_and_does_not_import(tmp_path, seed_catalog, sample_xlsx_bytes, db_session):
    relay_client, storage = _make_relay_client(tmp_path)
    try:
        upload_result = await _upload_to_relay(relay_client, seed_catalog, sample_xlsx_bytes)
        relay_id = upload_result["relay_id"]

        # Giả lập dữ liệu bị hỏng giữa lúc lưu và lúc đồng bộ: sửa checksum khai báo sai lệch với file thật.
        record = storage.get(relay_id)
        record.file_checksum = "0" * 64
        storage.save(record)

        result = await run_sync_once(TestSessionLocal, relay_client)
        assert result.imported == 0
        assert result.failed == 1

        assert storage.file_path(relay_id).exists()  # KHÔNG được xoá file khi lỗi
        assert db_session.query(Submission).count() == 0

        refreshed = storage.get(relay_id)
        assert refreshed.sync_status == "PENDING"  # mark-failed đưa về PENDING để thử lại vòng sau
        assert refreshed.retry_count == 1
    finally:
        await relay_client.aclose()


@pytest.mark.asyncio
async def test_resend_after_lost_ack_does_not_duplicate(tmp_path, seed_catalog, sample_xlsx_bytes, db_session):
    """Mô phỏng main crash giữa lúc COMMIT xong và trước khi gọi ack (mục 20 test #12)."""
    relay_client, storage = _make_relay_client(tmp_path)
    idem_key = str(uuid.uuid4())
    try:
        upload_result = await _upload_to_relay(relay_client, seed_catalog, sample_xlsx_bytes, idem=idem_key)
        relay_id = upload_result["relay_id"]

        # Vòng 1: chạy sync bình thường -> import + ack thành công.
        first_result = await run_sync_once(TestSessionLocal, relay_client)
        assert first_result.imported == 1
        submission_count_after_first = db_session.query(Submission).count()

        # Giả lập ack bị mất: relay vẫn còn PENDING với cùng dữ liệu (thao tác thủ công
        # mô phỏng vì relay-double thật đã tự xoá sau ack thành công ở vòng 1).
        record = storage.get(relay_id)
        record.sync_status = "PENDING"
        storage.file_path(relay_id).write_bytes(sample_xlsx_bytes)
        storage.save(record)

        second_result = await run_sync_once(TestSessionLocal, relay_client)
        assert second_result.imported == 1  # vẫn "thành công" (idempotent), không lỗi
        assert db_session.query(Submission).count() == submission_count_after_first  # KHÔNG tạo thêm bản ghi

        idem_count = db_session.query(IdempotencyRecord).filter_by(idempotency_key=idem_key).count()
        assert idem_count == 1
    finally:
        await relay_client.aclose()


@pytest.mark.asyncio
async def test_no_pending_items_is_a_noop(tmp_path):
    relay_client, _storage = _make_relay_client(tmp_path)
    try:
        result = await run_sync_once(TestSessionLocal, relay_client)
        assert result.imported == 0
        assert result.failed == 0
    finally:
        await relay_client.aclose()


@pytest.mark.asyncio
async def test_relay_issued_code_stays_lookupable_after_merging_into_existing_group(
    tmp_path, client, seed_catalog, sample_xlsx_bytes, db_session
):
    """Bug thực tế phát hiện khi demo thủ công: nếu 1 đơn vị đã nộp trực tiếp
    qua main cho 1 kỳ, rồi (do main từng tắt) cũng nộp qua relay cho ĐÚNG kỳ
    đó, relay đã cấp cho người nộp 1 mã riêng trước khi main kịp biết đây là
    cùng 1 business_key. Khi đồng bộ, bản ghi merge vào group đã có (giữ mã
    gốc của group), nhưng mã relay đã cấp vẫn phải tra cứu được — không được
    trả 404 với mã người dùng thực sự đang cầm."""
    direct_resp = client.post(
        "/api/v1/submission/upload",
        headers={"Idempotency-Key": str(uuid.uuid4())},
        data={
            "organization_id": str(seed_catalog["organization"].id),
            "template_id": str(seed_catalog["template"].id),
            "reporting_period_id": str(seed_catalog["period"].id),
            "submitter_name": "Nguyen Van A",
            "submitter_phone": "0900000000",
        },
        files={"file": ("baocao.xlsx", sample_xlsx_bytes, "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet")},
    )
    assert direct_resp.status_code == 201
    original_code = direct_resp.json()["receipt_code"]

    relay_client, _storage = _make_relay_client(tmp_path)
    try:
        upload_result = await _upload_to_relay(relay_client, seed_catalog, sample_xlsx_bytes)
        relay_issued_code = upload_result["receipt_code"]
        assert relay_issued_code != original_code

        result = await run_sync_once(TestSessionLocal, relay_client)
        assert result.imported == 1

        submission = db_session.query(Submission).filter_by(receipt_code=original_code).one()
        assert submission.current_version_no == 2  # merge thành version 2 của group cũ, không tạo group mới
        assert submission.receipt_code == original_code  # mã của group KHÔNG đổi

        # Mã relay đã cấp cho người nộp vẫn phải tra cứu được — không 404.
        lookup_resp = client.get(f"/api/v1/submission/receipt/{relay_issued_code}")
        assert lookup_resp.status_code == 200
        assert lookup_resp.json()["receipt_code"] == original_code
    finally:
        await relay_client.aclose()


def test_file_survives_relay_restart(tmp_path):
    """Test double #6: file còn nguyên sau khi 'khởi động lại' máy chủ phụ."""
    storage_dir = tmp_path / "relay_storage"
    storage = RelayStorage(storage_dir)
    relay_id = str(uuid.uuid4())
    file_bytes = b"PK\x03\x04fake-xlsx-content"
    storage.file_path(relay_id).write_bytes(file_bytes)
    from tests.relay_double.storage import RelayRecord

    storage.save(
        RelayRecord(
            relay_id=relay_id,
            submission_id=relay_id,
            receipt_code="TCMR-2026-BAAAAA",
            idempotency_key=str(uuid.uuid4()),
            organization_id=str(uuid.uuid4()),
            template_id=str(uuid.uuid4()),
            reporting_period_id=str(uuid.uuid4()),
            submitter_name="Test",
            submitter_phone="0900000000",
            submitter_email=None,
            note=None,
            original_filename="baocao.xlsx",
            stored_filename=f"{relay_id}.xlsx",
            file_size=len(file_bytes),
            file_checksum=hashlib.sha256(file_bytes).hexdigest(),
            submitted_at=datetime.now(timezone.utc).isoformat(),
        )
    )

    # "Khởi động lại": tạo instance RelayStorage MỚI trỏ cùng thư mục.
    restarted_storage = RelayStorage(storage_dir)
    record = restarted_storage.get(relay_id)
    assert record is not None
    assert restarted_storage.file_path(relay_id).read_bytes() == file_bytes
