# Kho Google Drive (Apps Script) cho TCMR

Một Web App nhỏ chạy bằng tài khoản Google của anh/chị, ghi dữ liệu vào một thư mục Drive.
Không cần tạo dự án Google Cloud hay OAuth.

## Triển khai (khoảng 5 phút)

1. Vào https://script.google.com → **New project**, đặt tên `TCMR Drive Relay`.
2. Dán nội dung `Code.gs` vào file Code.gs. Bật **Project Settings → Show "appsscript.json"** rồi dán nội dung `appsscript.json`.
3. **Project Settings → Script properties**, thêm:
   - `SERVER_TOKEN`: chuỗi ngẫu nhiên dài (ví dụ chạy `python -c "import secrets;print(secrets.token_urlsafe(32))"`).
   - `PUBLIC_TOKEN`: một chuỗi ngẫu nhiên khác (trình duyệt dùng, chỉ được gửi báo cáo tạm).
   - `FOLDER_ID` (tuỳ chọn): ID thư mục Drive muốn dùng. Bỏ trống thì script tự tạo thư mục `TCMR-Data`.
4. **Deploy → New deployment → Web app**: Execute as **Me**, Who has access **Anyone**. Cấp quyền Drive khi được hỏi.
5. Chép **Web app URL** (dạng `https://script.google.com/macros/s/.../exec`).

Đặt cho FastAPI (file `.env` hoặc Codespaces secrets):
```
RELAY_URL=<Web app URL>
RELAY_TOKEN=<SERVER_TOKEN>
RELAY_PUBLIC_TOKEN=<PUBLIC_TOKEN>
```

## Thư mục trên Drive
- `tcmr_snapshot.json`: toàn bộ dữ liệu (chế độ `STORAGE_MODE=drive`, hoặc bản sao lưu định kỳ khi chạy PostgreSQL). Có kèm `.prev` là bản trước đó.
- `uploads/`: file PDF đối soát.
- `pending/`: báo cáo Trạm gửi khi máy chủ offline, chờ máy chủ kéo về.
- `processed/`: báo cáo đã kéo về; kết quả nhập ghi ở phần Mô tả của file.

Sửa code xong cần **Deploy → Manage deployments → Edit → New version** thì mới có hiệu lực.
