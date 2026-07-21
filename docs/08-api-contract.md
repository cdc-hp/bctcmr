# 08. API contract

Mọi phản hồi:

```json
{"success":true,"data":{},"error":null,"requestId":"uuid"}
```

Lỗi có `error.code`, `error.message`, `error.details[]`. POST dùng `Content-Type: text/plain;charset=utf-8` để tránh preflight không cần thiết; body vẫn là JSON.

| Method | Action | Quyền | Mục đích |
|---|---|---|---|
| GET | `health` | Công khai | Tình trạng/version |
| GET | `config` | Công khai | Đơn vị, biểu mẫu, kỳ, cấu hình file gốc |
| POST | `submit-report` | Công khai | Gửi JSON chuẩn hóa |
| POST | `upload-original` | Công khai, ràng buộc submission+SHA | Gửi file gốc sau khi JSON được nhận |
| POST | `login` / `logout` | Công khai / phiên | Quản lý phiên |
| POST | `admin-config` | Phiên | Danh mục và người dùng hiện tại |
| POST | `progress` | Phiên | Tiến độ nộp |
| POST | `submissions` | Phiên | Danh sách lọc, giới hạn 500 |
| POST | `submission-detail` | Phiên | Hồ sơ, dữ liệu, lịch sử |
| POST | `update-status` | ADMIN/REVIEWER | Đổi trạng thái |

`submit-report` gồm `requestId`, `idempotencyKey`, `report`, `submitter`, `fileMetadata` và `rows[]`. Mỗi dòng có `indicatorCode`, `rowCode`, `columnCode`, `value`, tùy chọn `sourceRow`. File Excel không nằm trong request này.

`upload-original` gồm `submissionId`, `fileSha256`, `fileName`, `mimeType`, `fileSize`, `fileBase64`. Endpoint chỉ hoạt động khi `SAVE_ORIGINAL_FILE=TRUE`.
