# 4. Mô hình dữ liệu máy chủ phụ (Google Apps Script)

Máy chủ phụ **không dùng PostgreSQL**. Toàn bộ trạng thái nằm trong:
- 1 **Google Sheet** (`RelaySubmissions`) — mỗi dòng là 1 lần nộp tạm.
- 1 **Google Drive folder** (`relay_files/`) — chứa file Excel tạm, xoá sau khi ACK thành công.
- `PropertiesService`/`Config` sheet — chứa `RELAY_TOKEN` (shared secret) và danh mục đơn vị/biểu mẫu/kỳ (đồng bộ thủ công hoặc kéo từ main khi main còn sống — MVP: cấu hình tĩnh trong Sheet `Catalog`).

## 4.1. Sheet `RelaySubmissions` — cột

| cột | ghi chú |
|---|---|
| relay_id | uuid, khoá chính logic |
| submission_id | để trống lúc tạo — main gán khi biết trước, hoặc dùng chính `relay_id` làm `submission_id` tạm; sau khi import main giữ nguyên uuid đã phát sinh ở đây làm `submissions.id` nếu chưa tồn tại nhóm nào cùng business_key, hoặc chỉ dùng để map version mới nếu nhóm đã tồn tại (main tự quyết, xem docs/06) |
| receipt_code | mã đã cấp cho người nộp — bất biến |
| idempotency_key | dùng chống trùng khi người nộp gửi lại |
| organization_id | id theo Catalog |
| template_id | id theo Catalog |
| reporting_period_id | id theo Catalog |
| submitter_name / submitter_phone / submitter_email | |
| original_filename | tên gốc đã làm sạch (hiển thị) |
| stored_filename | `{relay_id}.xlsx` |
| drive_file_id | id file trên Drive (tương đương "file_path") |
| file_size | bytes |
| file_checksum | sha256 hex, tính lúc nhận file |
| submitted_at | ISO timestamp |
| sync_status | `PENDING \| LOCKED \| SYNCING \| SYNCED \| FAILED \| REJECTED` |
| retry_count | số lần đồng bộ thất bại |
| last_error | text |
| locked_at / lock_expires_at | dùng để 1 batch không bị đồng bộ 2 lần song song |
| ip_address / user_agent | ghi tối thiểu phục vụ chống lạm dụng |

## 4.2. Vòng đời 1 dòng

```mermaid
stateDiagram-v2
    [*] --> PENDING: upload thành công
    PENDING --> LOCKED: lock-batch (main bắt đầu đồng bộ)
    LOCKED --> SYNCING: download được gọi
    SYNCING --> SYNCED: ack hợp lệ (checksum khớp) -> xoá file Drive, rút gọn dòng
    SYNCING --> FAILED: ack báo checksum lệch / mark-failed
    LOCKED --> PENDING: lock hết hạn (lock_expires_at trôi qua) mà chưa có ack/mark-failed -> tự nhả khoá
    FAILED --> PENDING: retry_count tăng, quay lại hàng chờ (có ngưỡng tối đa, vượt ngưỡng -> REJECTED)
    FAILED --> REJECTED: vượt số lần thử tối đa, cần con người can thiệp
```

## 4.3. Sau khi SYNCED — rút gọn dữ liệu (đúng mục 9)

Xoá: `original_filename, stored_filename, drive_file_id (file đã xoá khỏi Drive), submitter_*, ip_address, user_agent, last_error`.
Giữ lại: `relay_id, submission_id, receipt_code, file_checksum, submitted_at, synced_at (thêm cột khi ack), sync_status=SYNCED`.
Có thể chạy 1 trigger theo thời gian (time-driven trigger của Apps Script) để xoá hẳn các dòng `SYNCED` quá N ngày (log kỹ thuật tối thiểu, cấu hình N trong `Config`).

## 4.4. Vì sao không dùng Firestore/DB ngoài

Đề bài yêu cầu máy chủ phụ tối giản, không có nghiệp vụ, không cần transaction phức tạp — 1 dòng Sheet + `LockService.getScriptLock()` của Apps Script đủ để đảm bảo không 2 tiến trình đồng bộ cùng khoá 1 dòng, mà không cần thêm hạ tầng ngoài Google.
