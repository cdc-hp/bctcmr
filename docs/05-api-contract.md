# 5. API Contract

## 5.1. Máy chủ chính — prefix `/api/v1`

### Public

**`GET /health/ready`**
```json
200 {"status": "ready", "database": "ok", "storage": "ok"}
503 {"status": "not_ready", "database": "error", "detail": "..."}
```

**`GET /submission/config`** — danh mục để render form (đơn vị, biểu mẫu, kỳ báo cáo còn hiệu lực)
```json
200 {
  "organizations": [{"id": "...", "code": "TYT-001", "name": "Trạm Y tế xã A"}],
  "templates": [{"id": "...", "code": "TCMR-01", "name": "Báo cáo tháng", "max_file_size_bytes": 5242880, "allowed_extensions": [".xlsx", ".xlsm"]}],
  "reporting_periods": [{"id": "...", "code": "2026-07", "name": "Tháng 7/2026"}],
  "captcha_enabled": false
}
```

**`POST /submission/upload`** — `multipart/form-data`
- form fields: `organization_id, template_id, reporting_period_id, submitter_name, submitter_phone, submitter_email?, note?, captcha_token?, file`
- header: `Idempotency-Key: <uuid do client sinh>`
```json
201 {"submission_id": "...", "receipt_code": "TCMR-2026-000123", "version_no": 1, "status": "RECEIVED"}
409 {"detail": "Trùng nội dung đã nộp trước đó", "receipt_code": "TCMR-2026-000123"}   // idempotency replay -> thực ra trả 200, xem docs/06
422 {"detail": "File không đúng định dạng .xlsx/.xlsm"}
413 {"detail": "File vượt quá dung lượng cho phép (5MB)"}
429 {"detail": "Bạn nộp quá nhiều lần trong thời gian ngắn, vui lòng thử lại sau"}
```

**`GET /submission/receipt/{receipt_code}`** — tra cứu tối thiểu, không đăng nhập
```json
200 {"receipt_code": "TCMR-2026-000123", "status": "PENDING_REVIEW", "submitted_at": "2026-07-16T08:00:00Z", "organization_name": "Trạm Y tế xã A"}
404 {"detail": "Không tìm thấy mã tiếp nhận"}
```
> Không trả file, không trả danh sách theo đơn vị, không trả thông tin liên hệ người nộp.

### Quản trị (yêu cầu `Authorization: Bearer <access_token>`)

- `POST /auth/login` `{username, password}` → `{access_token, refresh_token, expires_in}`
- `POST /auth/refresh` `{refresh_token}` → `{access_token, expires_in}`
- `POST /auth/logout` `{refresh_token}` → `204`
- `GET /admin/submissions?organization_id=&template_id=&reporting_period_id=&status=&page=&page_size=` → danh sách + phân trang
- `GET /admin/submissions/{submission_id}` → chi tiết + toàn bộ `submission_versions`
- `GET /admin/submissions/{submission_id}/download?version_no=` → file (mặc định version hiệu lực)
- `POST /admin/submissions/{submission_id}/review` `{result, comment, version_no?}` → cập nhật `business_status` + ghi `submission_reviews` + `submission_status_history`
- `POST /admin/submissions/{submission_id}/set-effective` `{version_no}` → đổi `effective_version_no`
- `GET /admin/reporting-progress?template_id=&reporting_period_id=` → `{total_organizations, submitted_count, missing_count}`
- `GET /admin/missing-organizations?template_id=&reporting_period_id=` → danh sách đơn vị chưa nộp
- `POST /admin/templates` (SYSTEM_ADMIN) → tạo template/version mới
- `POST /admin/reporting-periods` (SYSTEM_ADMIN) → tạo kỳ báo cáo

### Nội bộ đồng bộ (main gọi, hoặc admin xem trạng thái)

- `GET /internal/relay/status` (admin xem) → `{last_run_at, last_result, pending_estimate, recent_batches: [...]}`
- Các thao tác `pull/import/ack` thật sự **không phải route của main_server** — main_server là **client** gọi ra Web App URL của GAS (xem mục 5.2). `POST /internal/relay/pull|import|ack` trong đề bài mục 17 được hiện thực nội bộ dưới dạng lời gọi của `relay_sync` service ra ngoài; route HTTP duy nhất lộ ra ngoài phía main chỉ là `/internal/relay/status` để admin quan sát (tránh lộ endpoint kích hoạt đồng bộ ra ngoài).

## 5.2. Máy chủ phụ — Google Apps Script Web App

Một URL duy nhất (`https://script.google.com/macros/s/<id>/exec`), dispatch qua tham số `action`. GAS chỉ hỗ trợ `doGet`/`doPost` nên **không có REST path thật** — mọi request POST đều là JSON body (không multipart thật) để đơn giản hoá parse trong Apps Script.

### Public

**`GET ?action=health`**
```json
{"status": "ready"}
```

**`GET ?action=config`** → giống `/submission/config` phía main (đọc từ sheet `Catalog`).

**`POST ?action=upload`** — body JSON:
```json
{
  "organization_id": "...", "template_id": "...", "reporting_period_id": "...",
  "submitter_name": "...", "submitter_phone": "...", "submitter_email": "",
  "note": "", "idempotency_key": "uuid-...",
  "original_filename": "baocao_thang7.xlsx",
  "file_base64": "<base64 nội dung file>",
  "file_size": 123456
}
```
```json
201 {"receipt_code": "TCMR-2026-B7F3A1", "relay_id": "..."}
409 {"receipt_code": "TCMR-2026-B7F3A1", "relay_id": "...", "note": "idempotency_key đã tồn tại, trả lại kết quả cũ"}
422 {"error": "Sai định dạng file"}
```
> **Quan trọng**: đây là điểm khác biệt so với `/submission/upload` của main (multipart) — `submission_frontend/app.js` phải encode file thành base64 khi gửi cho GAS.

### Nội bộ (chỉ main_server gọi, bắt buộc `token` trùng `RELAY_TOKEN`)

- `GET ?action=pending&token=...` → `{items: [{relay_id, organization_id, template_id, reporting_period_id, file_checksum, submitted_at, retry_count}, ...]}`
- `POST ?action=lock-batch` body `{token, relay_ids: [...], batch_id}` → `{locked: [...], already_locked: [...]}`
- `GET ?action=download&relay_id=...&token=...` → `{metadata: {...toàn bộ cột...}, file_base64: "..."}`
- `POST ?action=ack` body `{token, relay_id, main_checksum}` → `{confirmed: true}` nếu khớp và đã xoá file; `{confirmed: false, reason: "checksum_mismatch"}` nếu lệch (không xoá)
- `POST ?action=release` body `{token, relay_id}` → nhả khoá về `PENDING` (dùng khi main gặp lỗi tạm thời, không phải lỗi dữ liệu)
- `POST ?action=mark-failed` body `{token, relay_id, error}` → tăng `retry_count`, ghi `last_error`, set `FAILED` (hoặc `REJECTED` nếu vượt ngưỡng)

Tất cả response lỗi xác thực: `401 {"error": "invalid_token"}`.
