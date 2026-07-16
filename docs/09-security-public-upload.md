# 9. Bảo mật khu vực nộp công khai

## 9.1. Implement thật (không stub)

| Biện pháp | Cách làm |
|---|---|
| HTTPS | Trách nhiệm của hosting/reverse proxy khi triển khai thật; sandbox dev chạy HTTP cục bộ, ghi rõ trong README triển khai |
| Giới hạn dung lượng file | Kiểm tra `Content-Length` trước khi đọc hết body; giới hạn cứng theo `report_template_versions.max_file_size_bytes`, mặc định fallback từ `settings.MAX_UPLOAD_SIZE_BYTES` |
| Chỉ nhận `.xlsx`/`.xlsm` | Whitelist đuôi file **và** kiểm tra magic bytes (file `.xlsx`/`.xlsm` là ZIP, header `PK\x03\x04`) — không tin đuôi file hay `Content-Type` client gửi |
| Chống file thực thi giả dạng | Sau khi qua kiểm tra magic bytes, mở thử bằng `openpyxl.load_workbook(..., read_only=True)`; nếu raise exception → từ chối, không lưu |
| Kiểm tra sheet bắt buộc | So `required_sheet_names` của `report_template_versions` đang hiệu lực với `workbook.sheetnames` |
| Checksum | SHA-256 tính trong lúc stream file vào đĩa (không đọc 2 lần) |
| Tên file lưu trên đĩa | Luôn là `{uuid4}{ext}`, không dùng bất kỳ phần nào của tên người dùng gửi lên; tên gốc chỉ lưu trong cột `original_filename` để hiển thị (đã qua `secure_filename`-style sanitize) |
| Không công khai đường dẫn file | File nằm ngoài thư mục static, chỉ tải qua `/admin/submissions/{id}/download` có kiểm tra JWT + role |
| Không cho liệt kê file | Không có endpoint public list; `/submission/receipt/{code}` chỉ trả trạng thái tối thiểu |
| Rate limiting theo IP | `slowapi` (Starlette middleware) trên `POST /submission/upload`: mặc định 5 lần/phút/IP, có thể cấu hình; vượt ngưỡng trả `429` |
| Khoá tạm khi lạm dụng | Đếm số lần bị từ chối (sai định dạng/quá size) theo IP trong cửa sổ thời gian; vượt ngưỡng → tạm chặn IP đó thêm 15 phút (áp dụng chung với rate limiter, cấu hình `ABUSE_BLOCK_MINUTES`) |
| Ghi log tối thiểu | `audit_logs` ghi `ip_address`, `user_agent` (rút gọn), **không** ghi toàn bộ nội dung file hay dữ liệu nhạy cảm ngoài phạm vi cần thiết |
| Chống chọn đường dẫn lưu | Client không bao giờ được gửi `storage_path`; server luôn tự sinh dựa trên `settings.STORAGE_ROOT/{yyyy}/{mm}/{uuid}` |

## 9.2. Stub có điểm mở rộng rõ ràng (đúng thoả thuận MVP)

Đặt trong `main_server/app/services/security_stubs.py`, bật/tắt bằng config:

```python
# CAPTCHA_ENABLED = False theo mặc định MVP
def verify_captcha(token: str | None) -> bool:
    """Điểm tích hợp Cloudflare Turnstile / Google reCAPTCHA thật.
    Khi CAPTCHA_ENABLED=False (mặc định MVP), luôn trả True.
    Khi bật, gọi POST https://challenges.cloudflare.com/turnstile/v0/siteverify
    (hoặc API tương đương) với token, secret key lấy từ settings, và kiểm tra
    response.success trước khi cho phép tiếp tục xử lý upload."""

# AV_SCAN_ENABLED = False theo mặc định MVP
def scan_file(path: str) -> ScanResult:
    """Điểm tích hợp ClamAV (vd qua `clamd` daemon hoặc `pyclamd`).
    Khi AV_SCAN_ENABLED=False (mặc định MVP), luôn trả ScanResult(clean=True).
    Khi bật, gọi clamd.scan_file(path) và từ chối lưu nếu phát hiện mã độc."""
```

Cả hai được gọi **trước khi** ghi transaction vào DB, để một request bị CAPTCHA/AV từ chối không để lại bất kỳ dấu vết dữ liệu nào ngoài audit log từ chối.

## 9.3. HMAC/API key cho API nội bộ (main ↔ relay)

- MVP dùng **shared-secret token** (`RELAY_TOKEN`) — đơn giản, đủ đúng yêu cầu "API key máy chủ" nêu ở mục 18.
- Token được gửi trong **body JSON** (không phải header) vì Google Apps Script Web App không đảm bảo forward custom header một cách nhất quán tới `doGet`/`doPost`.
- Ghi rõ trong code: nếu hạ tầng thật cần chống replay mạnh hơn, nâng cấp sang HMAC-SHA256 ký trên `{action}:{timestamp}:{body_hash}` với cửa sổ thời gian hợp lệ ngắn (vd 5 phút) — không cần đổi entrypoint, chỉ đổi cách main tính chữ ký và cách GAS xác minh.

## 9.4. Người nộp không được xem/tải lại báo cáo

Trang công khai chỉ có 2 hành động: gửi file, nhận mã. Không có bất kỳ route nào (main hay relay) cho phép liệt kê hoặc tải file bằng mã tiếp nhận hay mã đơn vị — đây là quyết định thiết kế, không phải thiếu sót, đúng mục 15 của đề bài ("không sử dụng mã đơn vị đơn thuần như một cơ chế bảo mật để xem dữ liệu").
