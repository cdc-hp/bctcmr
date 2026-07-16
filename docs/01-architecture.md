# 1. Sơ đồ kiến trúc

## 1.1. Ba thành phần

```mermaid
flowchart LR
    U["Người nộp báo cáo\n(Trạm Y tế, không cần đăng nhập)"]
    F["submission_frontend\n(static HTML/CSS/JS)\nluôn online (hosting tĩnh bất kỳ)"]
    M["main_server\nFastAPI + PostgreSQL\n(máy chủ chính, có thể tắt/bật)"]
    R["backup_server_gas\nGoogle Apps Script Web App\nGoogle Sheet + Google Drive\n(luôn online)"]
    A["Quản trị viên\n(chỉ dùng khi main_server hoạt động)"]

    U -->|mở 1 link duy nhất| F
    F -->|1. health check /health/ready| M
    F -->|2a. multipart upload nếu main OK| M
    F -->|2b. base64 JSON upload nếu main tắt| R
    M -->|đồng bộ định kỳ: pull/lock/download/ack| R
    A -->|đăng nhập, xem/duyệt/tải file| M
```

## 1.2. Đặc điểm từng thành phần

| Thành phần | Vai trò | Trạng thái hoạt động | Lưu trữ |
|---|---|---|---|
| `submission_frontend` | Giao diện nộp công khai, tự chọn máy chủ đích | Luôn online (hosting tĩnh) | Không lưu gì, chỉ gọi API |
| `main_server` | Nguồn dữ liệu chính thức, quản trị, tổng hợp | Có thể tắt/bật | PostgreSQL + kho file trên đĩa/S3 |
| `backup_server_gas` | Tiếp nhận tạm khi main tắt, không có nghiệp vụ | Luôn online (hạ tầng Google) | Google Sheet (metadata) + Google Drive (file tạm) |

## 1.3. Vì sao chọn Google Apps Script cho máy chủ phụ

- Yêu cầu bắt buộc: máy chủ phụ phải **luôn trực tuyến**, nhưng **không cần** tổng hợp/duyệt/quản lý tài khoản/hiển thị cho quản trị viên — tức là một dịch vụ rất mỏng.
- Apps Script Web App (`doGet`/`doPost`) triển khai miễn phí, chạy trên hạ tầng Google, không cần vận hành server riêng, không cần lo hosting "luôn bật" cho một thành phần vốn dĩ chỉ cần tồn tại tạm thời.
- Google Sheet đóng vai trò "bảng metadata" tối giản (đúng tinh thần mục 2.3: không cần cấu trúc dữ liệu phức tạp), Google Drive lưu file nhị phân.
- Giới hạn cần lưu ý (ghi trong `docs/10-test-plan.md`): thời gian thực thi tối đa ~6 phút/lần gọi, quota số lần gọi/ngày, không có transaction thật (phải tự cài khoá bằng cột `sync_status`/`locked_at` + `LockService` của Apps Script để tránh 2 tiến trình cùng sửa 1 dòng).

## 1.4. Giới hạn của môi trường build hiện tại

Repo này được phát triển trong sandbox không có quyền truy cập Google (không đăng nhập, không gọi được `script.google.com`). Do đó:
- `backup_server_gas/` chứa **mã nguồn Apps Script thật**, người vận hành tự deploy bằng `clasp` hoặc Apps Script editor (xem README trong thư mục đó).
- Để tự động hoá kiểm thử luồng đồng bộ trong sandbox, có thêm `main_server/tests/relay_double/` — một FastAPI nhỏ **chỉ dùng cho pytest**, mô phỏng đúng API contract của GAS Web App (cùng field, cùng trạng thái). Đây **không phải** một thành phần sản phẩm, không triển khai thật.
