# 2. Luồng nghiệp vụ

## 2.1. Nộp báo cáo khi máy chủ chính đang hoạt động

```mermaid
sequenceDiagram
    participant U as Người nộp
    participant F as submission_frontend
    participant M as main_server (FastAPI)
    participant DB as PostgreSQL

    U->>F: Chọn đơn vị/biểu mẫu/kỳ, nhập thông tin, chọn file
    F->>M: GET /api/v1/health/ready (timeout ngắn, AbortController)
    M-->>F: 200 {status: "ready"}
    F->>M: POST /api/v1/submission/upload (multipart, Idempotency-Key)
    M->>M: Validate file (đuôi, MIME, size, mở thử, checksum, sheet bắt buộc)
    M->>DB: BEGIN; ghi submissions/submission_versions/submission_files/idempotency_records/audit_logs
    M->>DB: COMMIT
    M-->>F: 201 {receipt_code, submission_id, status: RECEIVED}
    F-->>U: "Báo cáo đã được tiếp nhận. Mã tiếp nhận: TCMR-2026-XXXXXX"
```

## 2.2. Nộp báo cáo khi máy chủ chính đang tắt

```mermaid
sequenceDiagram
    participant U as Người nộp
    participant F as submission_frontend
    participant M as main_server
    participant R as backup_server_gas

    U->>F: Chọn đơn vị/biểu mẫu/kỳ, nhập thông tin, chọn file
    F->>M: GET /api/v1/health/ready (timeout ngắn)
    M--xF: timeout / connection error
    Note over F: KHÔNG tự chuyển nếu lỗi là 401/422 (lỗi xác thực/dữ liệu)\nChỉ chuyển khi timeout hoặc lỗi kết nối
    F-->>U: "Hệ thống chính hiện chưa hoạt động. Báo cáo sẽ được lưu trên máy chủ dự phòng..."
    F->>R: POST ?action=upload (JSON, file base64, Idempotency-Key)
    R->>R: Kiểm tra định dạng, chống trùng theo idempotency_key, cấp receipt_code (prefix B)
    R->>R: Lưu file vào Drive, ghi 1 dòng Sheet (sync_status=PENDING)
    R-->>F: 201 {receipt_code, relay_id}
    F-->>U: "Báo cáo đã được tiếp nhận. Mã tiếp nhận: TCMR-2026-BXXXXXX"
```

## 2.3. Đồng bộ từ máy chủ phụ về máy chủ chính + xoá file tạm

```mermaid
sequenceDiagram
    participant Sync as main_server.relay_sync (vòng lặp nền)
    participant R as backup_server_gas
    participant DB as PostgreSQL
    participant FS as Kho file chính thức

    loop mỗi N giây khi main_server đang chạy
        Sync->>R: GET ?action=pending&token=...
        R-->>Sync: [relay_id...]
        Sync->>R: POST ?action=lock-batch {relay_ids, batch_id}
        R-->>Sync: xác nhận LOCKED, lock_expires_at
        loop từng relay_id trong batch
            Sync->>R: GET ?action=download&relay_id=...
            R-->>Sync: {metadata, file_base64}
            Sync->>Sync: so sánh SHA-256(file) với metadata.file_checksum
            alt checksum khớp và org/template/period hợp lệ
                Sync->>DB: BEGIN
                Sync->>DB: kiểm tra idempotency_records (nếu đã có -> bỏ qua ghi mới)
                Sync->>FS: lưu file vào kho chính (nếu chưa lưu)
                Sync->>DB: ghi submissions/submission_versions/submission_files/status_history/idempotency_records/audit_logs
                Sync->>DB: COMMIT
                Sync->>R: POST ?action=ack {relay_id, main_checksum}
                R->>R: so khớp checksum lần cuối -> xoá file Drive, rút gọn dòng Sheet, sync_status=SYNCED
                R-->>Sync: {confirmed: true}
            else checksum lệch hoặc catalog không khớp hoặc lỗi DB
                Sync->>R: POST ?action=mark-failed {relay_id, error} (hoặc release nếu chỉ là hết hạn khoá)
                Note over R: KHÔNG xoá file, giữ nguyên PENDING/FAILED để thử lại vòng sau
            end
        end
    end
```

### Quy tắc bất biến trong luồng đồng bộ

- **Không bao giờ** gọi `ack` trước khi transaction Postgres đã `COMMIT` thành công.
- **Chỉ** relay được xoá file/rút gọn dữ liệu sau khi tự xác nhận `main_checksum` khớp với `file_checksum` đã lưu — main không có quyền yêu cầu xoá "chay".
- Nếu tiến trình đồng bộ crash giữa `COMMIT` và `ack`: vòng đồng bộ sau sẽ tải lại cùng relay_id, phát hiện `idempotency_key` đã tồn tại trong `idempotency_records` → không tạo bản ghi trùng, chỉ gọi lại `ack` để dọn phía relay (tự phục hồi, xem `docs/06-dedup-idempotency.md`).
