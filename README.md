# TCMR · Hệ thống báo cáo Tiêm chủng mở rộng

Trạm Y tế nộp báo cáo theo mẫu, CDC tổng hợp và xuất Excel, đối soát số liệu với file PDF.
Backend **FastAPI**, lưu trữ **PostgreSQL** hoặc **Google Drive**, giao diện **React + Tailwind** (tiếng Việt).

## Triển khai lấy link xem ngay (Render, miễn phí)

[![Deploy to Render](https://render.com/images/deploy-to-render-button.svg)](https://render.com/deploy?repo=https://github.com/cdc-hp/bctcmr/tree/tcmr-v2-drive)

Bấm nút, đăng nhập Render bằng GitHub, bấm **Deploy Blueprint**. Sau 5–8 phút có link dạng `https://tcmr-app-xxxx.onrender.com`.
Gói miễn phí ngủ sau 15 phút không dùng (lần mở sau chờ khoảng 1 phút). Muốn dữ liệu được giữ lại, thêm `RELAY_URL`, `RELAY_TOKEN`,
`RELAY_PUBLIC_TOKEN` (xem [drive_relay/README.md](drive_relay/README.md)) ở **Environment** của dịch vụ trên Render.

## Chạy thử ngay trên GitHub (Codespaces)

1. (Nên làm) Dựng kho Google Drive theo [drive_relay/README.md](drive_relay/README.md), rồi vào
   **GitHub → Settings → Codespaces → Secrets** thêm `RELAY_URL`, `RELAY_TOKEN`, `RELAY_PUBLIC_TOKEN`, `SECRET_KEY`
   và cho phép repo này dùng các secret đó. Bỏ qua bước này thì app vẫn chạy, nhưng dữ liệu chỉ nằm trong Codespace.
2. Trên trang repo: **Code → Codespaces → Create codespace on main**. Chờ 2–3 phút cài đặt.
3. App tự chạy ở cổng 8000 và tự mở trình duyệt (tab **Ports** nếu chưa mở). Nhật ký: `tail -f /tmp/tcmr.log`.

Mỗi lần đẩy code, GitHub Actions tự chạy kiểm thử backend (PostgreSQL và SQLite), build giao diện và build Docker (tab **Actions**).

## Lưu trữ: hai kênh

| `STORAGE_MODE` | Dữ liệu chính | Google Drive dùng để |
|---|---|---|
| `drive` (dùng tạm, mặc định trong Codespaces) | Google Drive (`tcmr_snapshot.json`). Máy chủ chỉ giữ bản đệm SQLite, khởi động là tải lại từ Drive, mỗi lần ghi thì đẩy lên sau vài giây | Kho chính + file PDF đối soát |
| `postgres` (lâu dài) | PostgreSQL | Sao lưu định kỳ (`BACKUP_MINUTES`) và **nhận báo cáo khi máy chủ offline** |

**Khi máy chủ offline:** trang web đang mở trên máy Trạm vẫn dùng được (số liệu và mẫu lấy từ bộ nhớ trình duyệt).
Bấm Lưu/Nộp, trình duyệt gửi thẳng báo cáo lên Google Drive (thư mục `pending/`). Máy chủ chạy lại sẽ tự kéo về mỗi
`PENDING_SYNC_SECONDS` giây, kiểm tra chữ ký đăng nhập của người gửi, không ghi đè báo cáo CDC đã duyệt hoặc bản mới hơn,
rồi chuyển file sang `processed/` kèm kết quả. Admin bấm ô *Lưu trữ* ở góc trái dưới để đồng bộ ngay.

Chuyển từ `drive` sang `postgres` sau này: tải `tcmr_snapshot.json` từ Drive rồi chạy
`python -m app.restore tcmr_snapshot.json` với `DATABASE_URL` trỏ tới PostgreSQL.

## Chạy nhanh bằng Docker

```bash
docker compose up --build
```
Mở http://localhost:8000. Tài khoản dùng thử (khi `SEED_DEMO=true`):

| Vai trò | Tài khoản | Mật khẩu |
|---|---|---|
| Quản trị | admin | admin123 |
| CDC | cdc | cdc123 |
| Trạm Y tế | tram01 … tram08 | tram123 |

Khi dùng thật: đặt `SEED_DEMO=false` (chỉ tạo tài khoản `admin`/`admin123`, nhớ đổi mật khẩu), đổi `SECRET_KEY`.

## Chạy khi phát triển

```bash
# Backend
cd backend && pip install -r requirements.txt
cp .env.example .env            # sửa DATABASE_URL cho đúng PostgreSQL của bạn
uvicorn app.main:app --reload   # API docs: http://localhost:8000/api/docs

# Frontend (cửa sổ khác)
cd frontend && npm install && npm run dev   # http://localhost:5173
```
Kiểm thử backend: tạo CSDL `tcmr_test` rồi chạy `cd backend && pytest` (cần `reportlab` để sinh PDF thử).

## Chức năng

| Vai trò | Làm được |
|---|---|
| **Quản trị** | Tải file Excel mẫu → xem trước, sửa trường → lưu mẫu; quản lý đơn vị, người dùng; mọi quyền của CDC |
| **CDC** | Xem/duyệt/trả lại báo cáo, nhập hộ; tổng hợp theo kỳ, xem Trạm chưa nộp, xuất Excel; đối soát PDF với số tổng hợp hoặc từng Trạm |
| **Trạm Y tế** | Nhập, lưu nháp, nộp báo cáo; xem ý kiến CDC; đối soát PDF với báo cáo của Trạm mình |

### File Excel mẫu
Sheet `Thong tin` (Mã mẫu, Tên mẫu, Kỳ báo cáo) và sheet có các cột:
`Mã trường | Tên chỉ tiêu | Nhóm | Đơn vị tính | Kiểu dữ liệu | Tổng hợp | Bắt buộc | Công thức`.
- **Kiểu dữ liệu**: Số nguyên, Số thập phân, Văn bản, Công thức.
- **Tổng hợp** (cách CDC gộp số các Trạm): Tổng, Trung bình, Lớn nhất, Nhỏ nhất, Không tổng hợp.
- **Công thức** dùng mã trường, ví dụ `TCDD / DT_DUOI1 * 100`; được tính lại sau khi tổng hợp (tỷ lệ toàn CDC không phải cộng các tỷ lệ).
- Nếu file chỉ là biểu mẫu thường, hệ thống lấy dòng tiêu đề đầu tiên làm danh sách trường (kiểu số, cộng tổng) để admin chỉnh tiếp.

Tải file mẫu tại màn hình *Mẫu báo cáo* → *Tải file Excel mẫu*.

### Đối soát PDF
Đọc lớp chữ và bảng trong PDF (pdfplumber), tìm từng chỉ tiêu theo **mã trường** hoặc **tên chỉ tiêu** (so khớp gần đúng, bỏ dấu, phân biệt "mũi 1/2/3"), lấy số đầu tiên sau tên, so với số trên hệ thống.
Kết quả: *Khớp*, *Lệch* (kèm chênh lệch), *Không thấy trong PDF*, *Hệ thống chưa có số*. Trường công thức cho phép sai số 0,1.
**Chưa hỗ trợ PDF scan (ảnh)** — sẽ cần thêm OCR (Tesseract tiếng Việt).

## Cấu trúc
```
backend/app/
  models.py            Unit, User, Template, TemplateField, Report, Reconciliation
  api/                 auth, admin (đơn vị, người dùng), templates, reports, aggregate (+đối soát, tổng quan)
  services/excel.py    đọc mẫu Excel, sinh file mẫu, xuất Excel tổng hợp
  services/aggregation.py  gộp số liệu + tính công thức
  services/pdf_reconcile.py trích số từ PDF và đối soát
frontend/src/pages/    Đăng nhập, Tổng quan, Báo cáo, Nhập báo cáo, Tổng hợp, Đối soát, Mẫu, Đơn vị, Người dùng
```

## Việc nên làm tiếp
- OCR cho PDF scan; nhập báo cáo của Trạm bằng file Excel.
- Báo cáo cộng dồn (luỹ kế từ đầu năm), hạn nộp và nhắc hạn.
- Alembic migration thay cho `create_all` khi lên môi trường thật.
