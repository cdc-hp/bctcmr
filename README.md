# Hệ thống Tiếp nhận Báo cáo Tiêm chủng Mở rộng (TCMR)

Ứng dụng web tiếp nhận, lưu trữ và quản lý báo cáo Tiêm chủng mở rộng bằng
file Excel — người nộp không cần tài khoản, chỉ dùng 1 đường link; nếu máy
chủ chính đang tắt, file tự động được lưu tạm ở máy chủ phụ và tự chuyển về
máy chủ chính khi nó hoạt động trở lại.

**Đọc `docs/` trước khi đọc code** — toàn bộ thiết kế (kiến trúc, luồng
nghiệp vụ, mô hình dữ liệu, API contract, quy tắc chống trùng/mã tiếp
nhận/versioning, bảo mật, kế hoạch MVP) nằm ở đó, đánh số 01-12.

## Ba thành phần

| Thư mục | Vai trò | Công nghệ |
|---|---|---|
| `submission_frontend/` | Trang nộp báo cáo công khai, luôn online | HTML/CSS/JS thuần, không cần build |
| `main_server/` | Máy chủ chính — lưu trữ chính thức, quản trị | FastAPI + PostgreSQL + SQLAlchemy + Alembic |
| `backup_server_gas/` | Máy chủ phụ — tiếp nhận tạm khi main tắt | Google Apps Script Web App + Sheet + Drive |

Chi tiết kiến trúc: `docs/01-architecture.md`.

## Cài đặt từ bản phát hành (Release) — cách nhanh nhất để triển khai

Mỗi khi có tag dạng `vX.Y.Z` được đẩy lên, GitHub Actions
(`.github/workflows/release.yml`) tự động đóng gói và tạo 1 bản phát hành ở
tab **Releases** của repo, gồm file `tcmr-release-vX.Y.Z.tar.gz` chứa **toàn
bộ** những gì cần để triển khai: mã nguồn `main_server` (kèm `Dockerfile`),
`docker-compose.yml`, `backup_server_gas/`, `submission_frontend/`, `docs/`
và `README.md` — không cần clone repo hay cài công cụ dựng gói nào khác.

```bash
# 1. Tải và giải nén bản phát hành mới nhất từ tab Releases
tar -xzf tcmr-release-vX.Y.Z.tar.gz
cd tcmr-release-vX.Y.Z

# 2. Cấu hình bí mật thật (bắt buộc trước khi dùng thật)
cp main_server/.env.example main_server/.env
# sửa JWT_SECRET_KEY, RELAY_TOKEN, DATABASE_URL... trong file .env vừa tạo

# 3. Dựng và chạy main_server + PostgreSQL — tự áp dụng migration khi khởi động
docker compose up --build -d

# 4. (Tuỳ chọn) tạo dữ liệu mẫu + tài khoản admin để dùng thử ngay
docker compose exec main_server python -m app.seed
```

Sau đó:
- API sẵn sàng tại `http://<host>:8000/api/v1/...`
- Giao diện quản trị tại `http://<host>:8000/admin`
- Host `submission_frontend/` (tĩnh) ở dịch vụ hosting bất kỳ, trỏ
  `config.js` → `MAIN_API_BASE_URL` về địa chỉ main_server thật.
- Deploy `backup_server_gas/` lên Google theo `backup_server_gas/README.md`
  trong gói, rồi cập nhật `RELAY_BASE_URL`/`RELAY_TOKEN` ở cả `.env` và
  `submission_frontend/config.js`.

## Chạy từ mã nguồn (dev, không qua Release)

### 1. Máy chủ chính (`main_server`)

```bash
cd main_server
python3 -m venv .venv && source .venv/bin/activate
pip install -r requirements.txt

# Cần PostgreSQL chạy sẵn (local hoặc `docker compose up postgres` từ thư mục gốc)
cp .env.example .env   # rồi chỉnh DATABASE_URL nếu cần
alembic upgrade head
python -m app.seed     # tạo dữ liệu mẫu + tài khoản admin/ChangeMe123!

uvicorn app.main:app --reload --port 8000
```

- API: `http://localhost:8000/api/v1/...` (xem `docs/05-api-contract.md`)
- Giao diện quản trị: `http://localhost:8000/admin` (tài khoản mẫu:
  `admin` / `ChangeMe123!` — **đổi ngay** khi triển khai thật)

### 2. Trang nộp báo cáo (`submission_frontend`)

```bash
cd submission_frontend
python3 -m http.server 5500
```

Sửa `config.js` trỏ `MAIN_API_BASE_URL` về `http://localhost:8000/api/v1`
rồi mở `http://localhost:5500`.

### 3. Máy chủ phụ (`backup_server_gas`)

Đây là mã Apps Script thật, cần deploy lên Google (xem
`backup_server_gas/README.md` — không thể tự động hoá trong môi trường build
này vì không có quyền truy cập Google). Sau khi deploy, cập nhật:
- `submission_frontend/config.js` → `RELAY_BASE_URL`
- `main_server/.env` → `RELAY_BASE_URL`, `RELAY_TOKEN`, `RELAY_SYNC_ENABLED=true`

### Docker Compose (main_server + PostgreSQL)

```bash
docker compose up --build
```

(Máy chủ phụ không nằm trong docker-compose vì đó là dịch vụ Google Apps
Script bên ngoài, không phải container tự host.)

## Kiểm thử

```bash
cd main_server
source .venv/bin/activate
pytest
```

Bộ test dùng PostgreSQL thật (database `tcmr_test`, tự tạo nếu chưa có — role
Postgres cần quyền `CREATEDB`) và một **test double** mô phỏng đúng API của
`backup_server_gas` (`main_server/tests/relay_double/`) để tự động kiểm thử
toàn bộ luồng nộp — bao gồm đồng bộ và xoá file tạm — mà không cần Google
thật. Xem `docs/10-test-plan.md` để biết kịch bản nào tự động được trong môi
trường build này và kịch bản nào cần người vận hành tự xác nhận sau khi
deploy Apps Script thật.

## Trạng thái MVP

Đã hoàn thành đầy đủ 18 mục MVP ở `docs/11-mvp-plan.md`, đã kiểm thử thủ
công qua trình duyệt thật (Playwright) cả 2 luồng: nộp trực tiếp khi máy chủ
chính hoạt động, và tự động chuyển sang máy chủ phụ khi máy chủ chính tắt
rồi đồng bộ ngược lại khi bật lên.
