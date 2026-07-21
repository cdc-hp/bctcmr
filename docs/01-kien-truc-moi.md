# 01. Kiến trúc mới

Luồng chính:

```mermaid
flowchart LR
  A[TYT xã/phường] --> B[GitHub Pages]
  B --> C[SheetJS kiểm tra Excel]
  C --> D[JSON tối thiểu]
  D --> E[GAS Web App]
  E --> F[Google Sheets]
  E -. tùy chọn .-> G[Google Drive]
```

Frontend kiểm tra sheet, vùng dữ liệu, đơn vị, kỳ, kiểu số, số âm, công thức lỗi, phép tổng và quan hệ cấu hình. Nếu có lỗi, không có request nộp báo cáo. Backend không tin dữ liệu phía trình duyệt: nó kiểm tra envelope, kích thước, danh mục, phiên bản mẫu, mã chỉ tiêu, kiểu/giới hạn và `TEMPLATE_RULES` trước khi ghi.

GAS dùng `LockService` chỉ trong vùng ghi, `CacheService` cho danh mục/cấu hình, `PropertiesService` cho Spreadsheet ID, và `setValues()` theo lô. Khóa idempotency và SHA-256 ngăn gửi lặp; khóa nghiệp vụ đơn vị–mẫu–kỳ tạo phiên bản mới và liên kết `SUPERSEDES_ID`/`SUPERSEDED_BY_ID`.

Trang công khai không đăng nhập. Trang quản trị dùng mật khẩu băm kèm salt và token phiên; token luôn nằm trong JSON body của POST. `GET` chỉ dành cho `health` và `config` công khai.
