# Trang nộp báo cáo (submission_frontend)

Trang tĩnh (không cần build step) — người nộp chỉ dùng **1 đường link duy
nhất**, không cần đăng nhập. Xem luồng chi tiết ở `docs/02-flows.md` và
`docs/16` (mục 16 đề bài: health check + chuyển máy chủ).

## Chạy thử cục bộ

```bash
cd submission_frontend
python3 -m http.server 5500
# mở http://localhost:5500
```

Sửa `config.js` để trỏ đúng:
- `MAIN_API_BASE_URL`: URL của `main_server` (vd `http://localhost:8000/api/v1`).
- `RELAY_BASE_URL`: URL Web App của `backup_server_gas` sau khi deploy (xem
  README trong thư mục đó), dạng `https://script.google.com/macros/s/XXXXX/exec`.

## Cách hoạt động

1. Khi tải trang, gọi `GET {MAIN_API_BASE_URL}/health/ready` với timeout ngắn
   (`AbortController`, mặc định 3 giây — cấu hình ở `config.js`).
   - `200` → dùng máy chủ chính, tải danh mục từ `MAIN_API_BASE_URL`.
   - `503` (main tự báo "chưa sẵn sàng") hoặc timeout/lỗi kết nối → dùng máy
     chủ phụ, hiển thị banner "Hệ thống chính hiện chưa hoạt động...", tải
     danh mục từ `RELAY_BASE_URL?action=config`.
   - Mã lỗi khác (401/403/422/500 — bất thường với 1 endpoint vốn công khai)
     → **không** tự động chuyển sang máy chủ phụ, báo lỗi và khoá nút nộp
     (đúng mục 16 đề bài).
2. Khi nộp: gửi `multipart/form-data` tới main (nếu main đang là đích) hoặc
   JSON có `file_base64` tới máy chủ phụ (đúng khác biệt ở
   `docs/05-api-contract.md` mục 5.2 — GAS Web App không nhận multipart thật).
3. `Idempotency-Key` được sinh 1 lần bằng `crypto.randomUUID()` và lưu tạm
   trong `sessionStorage` theo tổ hợp đơn vị+biểu mẫu+kỳ — nếu request lỗi do
   mất mạng và người dùng bấm nộp lại (chưa tải lại trang), cùng key được
   gửi lại để không tạo bản ghi trùng (xem `docs/06-dedup-idempotency.md`).
4. Sau khi nộp thành công, xoá key khỏi `sessionStorage` và hiển thị mã tiếp
   nhận trả về từ server — **không tự bịa mã hay tự ý đổi thông báo** thành
   "đã lưu vào hệ thống chính" khi thực tế file chỉ mới nằm ở máy chủ phụ.

## Triển khai thật

Có thể host ở bất kỳ dịch vụ hosting tĩnh nào (Netlify, Cloudflare Pages,
GitHub Pages, Nginx tĩnh...) miễn là **luôn online** — đúng yêu cầu mục 2.1
của đề bài. Không cần backend riêng cho trang này.
