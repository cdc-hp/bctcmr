# Máy chủ phụ — Google Apps Script Web App

Đây là mã nguồn thật của máy chủ phụ (mục 2.3 của đề bài): tiếp nhận và lưu
tạm file Excel khi máy chủ chính (`main_server`) đang tắt. Xem thiết kế đầy đủ
ở `docs/01-architecture.md`, `docs/04-data-model-relay.md`, `docs/05-api-contract.md`.

Môi trường build repo này **không có quyền truy cập Google** nên các bước
dưới đây cần người vận hành tự thực hiện thủ công (không thể tự động hoá
trong sandbox). Việc kiểm thử tự động luồng đồng bộ trong sandbox dùng
`main_server/tests/relay_double` (mô phỏng đúng API dưới đây), không phải
Apps Script thật.

## 1. Tạo tài nguyên Google

1. Tạo **1 Google Sheet mới** — đây sẽ là "database". Ghi lại **Spreadsheet ID**
   (chuỗi trong URL giữa `/d/` và `/edit`).
   - Sheet `RelaySubmissions` sẽ được code tự tạo ở lần gọi đầu tiên (không cần tạo tay).
   - Tự tạo thêm 1 sheet tên `Catalog` nếu muốn `?action=config` trả về danh
     mục đơn vị/biểu mẫu/kỳ báo cáo tĩnh — cột: `type` (`organization` /
     `template` / `reporting_period`), `id`, `code`, `name`, ... Nên dùng
     **đúng UUID** như bên `main_server` (copy từ bảng `organizations`,
     `report_templates`, `reporting_periods`) để khi đồng bộ về, main nhận
     diện được đúng đơn vị/biểu mẫu/kỳ.
2. Tạo **1 thư mục Google Drive** để chứa file Excel tạm. Ghi lại **Folder ID**
   (chuỗi trong URL sau `/folders/`).

## 2. Tạo Apps Script project

1. Vào [script.google.com](https://script.google.com) (hoặc dùng `clasp create --type webapp`
   nếu quản lý qua CLI) → tạo project mới, đặt tên vd "TCMR Relay Server".
2. Copy nội dung các file `.gs` trong thư mục này vào project (mỗi file `.gs`
   ở đây tương ứng 1 file script trong Apps Script editor, giữ nguyên tên):
   `Config.gs`, `Storage.gs`, `Auth.gs`, `Router.gs`, `Code.gs`.
3. Copy nội dung `appsscript.json` vào phần cấu hình project (Project Settings
   → bật "Show appsscript.json in editor" nếu chưa thấy).

### Dùng `clasp` (khuyến nghị nếu quản lý code qua Git)

```bash
npm install -g @google/clasp
clasp login
cd backup_server_gas
clasp create --type webapp --title "TCMR Relay Server"
clasp push
```

## 3. Cấu hình Script Properties

Trong Apps Script editor: **Project Settings → Script properties**, thêm:

| Key | Giá trị |
|---|---|
| `RELAY_TOKEN` | chuỗi bí mật ngẫu nhiên đủ dài, **phải trùng** biến `RELAY_TOKEN` cấu hình ở `main_server` |
| `SPREADSHEET_ID` | id Google Sheet đã tạo ở bước 1 |
| `DRIVE_FOLDER_ID` | id thư mục Drive đã tạo ở bước 1 |

## 4. Deploy Web App

**Deploy → New deployment → chọn loại "Web app"**:
- Execute as: **Me** (chủ sở hữu script) — để script luôn có quyền ghi Sheet/Drive
  bất kể ai gọi API.
- Who has access: **Anyone** — bắt buộc, vì `submission_frontend` (trang công
  khai) và `main_server` (đồng bộ) đều gọi API này mà không đăng nhập Google.

Sau khi deploy, copy **URL Web App** (dạng `https://script.google.com/macros/s/<id>/exec`)
— đây chính là `RELAY_BASE_URL` cấu hình ở `main_server` và ở `submission_frontend`.

> Mỗi lần sửa code phải **tạo deployment mới** (hoặc "Manage deployments" →
> chỉnh sửa deployment hiện có sang version mới) để URL nhận code mới nhất —
> Apps Script không tự cập nhật deployment cũ khi bạn chỉ `clasp push`.

## 5. Kiểm thử thủ công sau khi deploy

```bash
BASE_URL="https://script.google.com/macros/s/XXXXX/exec"
TOKEN="giá-trị-RELAY_TOKEN"

# health check — không cần token
curl "$BASE_URL?action=health"

# nộp thử 1 file (thay <base64> bằng nội dung file .xlsx đã base64)
curl -X POST "$BASE_URL?action=upload" -H "Content-Type: application/json" -d '{
  "organization_id": "...", "template_id": "...", "reporting_period_id": "...",
  "submitter_name": "Test", "submitter_phone": "0900000000",
  "idempotency_key": "test-key-1", "original_filename": "baocao.xlsx",
  "file_base64": "<base64>", "file_size": 1234
}'

# main_server gọi để lấy danh sách chờ đồng bộ — cần token
curl "$BASE_URL?action=pending&token=$TOKEN"
```

## 6. Giới hạn cần biết khi vận hành thật

- Thời gian thực thi tối đa của 1 lần gọi Apps Script Web App: **6 phút**. Với
  file rất lớn hoặc batch đồng bộ rất nhiều item, main_server nên giới hạn
  `RELAY_SYNC_BATCH_SIZE` đủ nhỏ.
- Quota số lần gọi Apps Script/ngày tuỳ loại tài khoản Google (cá nhân miễn
  phí có quota thấp hơn Google Workspace). Nếu tần suất đồng bộ (poll mỗi N
  giây) chạm quota, tăng `RELAY_SYNC_INTERVAL_SECONDS` phía `main_server`.
- `LockService.getScriptLock()` chỉ khoá trong phạm vi 1 Apps Script project —
  đủ dùng vì chỉ có `main_server` là caller duy nhất của các action nội bộ
  (`pending`, `lock-batch`, `download`, `ack`, `release`, `mark-failed`).
- Apps Script Web App luôn trả HTTP 200 ở tầng transport dù nghiệp vụ lỗi —
  mã lỗi thật nằm trong trường `error_code`/`error` của JSON trả về (xem
  `jsonOutput_` trong `Router.gs`). `main_server`/`relay_client` cần đọc theo
  body JSON thay vì chỉ dựa vào HTTP status khi tích hợp thật (test double
  `relay_double` trả đúng HTTP status vì đó là FastAPI thường, nhưng Apps
  Script thật thì không — đây là khác biệt cần lưu ý khi chuyển từ test
  double sang GAS thật, xem docs/01-architecture.md mục 1.4).
