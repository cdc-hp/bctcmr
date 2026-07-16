# 11. Kế hoạch xây dựng MVP

Theo đúng 18 mục ở mục 21 của đề bài, nhóm lại thành các bước xây dựng tuần tự:

1. Tài liệu thiết kế (`docs/*`) — **xong trước khi viết mã**.
2. `main_server`: skeleton FastAPI + cấu hình + kết nối PostgreSQL + Alembic khởi tạo.
3. Models toàn bộ bảng (`docs/03`) + migration đầu tiên + script seed (2-3 đơn vị, 1 biểu mẫu + 1 version, 1-2 kỳ báo cáo, 1 tài khoản `SYSTEM_ADMIN`).
4. Services lõi: `file_validation`, `receipt_code`, `submission_service` (idempotency + versioning), `security_stubs`.
5. API công khai: `health/ready`, `submission/config`, `submission/upload`, `submission/receipt/{code}` — đáp ứng mục 21 #5, #6, #8.
6. Auth JWT (`/auth/*`) — mục 21 #14.
7. API + giao diện quản trị (Jinja2): danh sách/lọc theo đơn vị-biểu mẫu-kỳ, tải file, theo dõi đơn vị đã/chưa nộp — mục 21 #15, #16, #17, #18.
8. `backup_server_gas/`: mã Apps Script thật (Sheet + Drive) — mục 21 #11.
9. `relay_test_double` (chỉ dùng cho pytest, mô phỏng API GAS) để có thể tự động kiểm thử toàn bộ luồng đồng bộ trong sandbox không có quyền Google.
10. `relay_client` + `relay_sync` (dịch vụ đồng bộ chạy nền trong main_server) + ACK/xoá file tạm — mục 21 #12, #13.
11. `submission_frontend`: trang tĩnh với health-check + tự chuyển máy chủ — mục 21 #1, #7.
12. `docker-compose.yml` cho main_server + PostgreSQL — mục 21 #9, #10 (kho file tạm của relay đã có sẵn trong GAS, mục #11).
13. Bộ test pytest theo `docs/10-test-plan.md` + kiểm thử thủ công end-to-end.

## Việc **không** làm trong MVP (đúng thoả thuận, để dành mở rộng sau)

- Trích xuất toàn bộ chỉ tiêu trong Excel vào các bảng số liệu chi tiết (mục 13 giai đoạn sau) — MVP chỉ lưu file + metadata + cho tải xuống kiểm tra thủ công.
- CAPTCHA/Turnstile thật và quét virus thật — chỉ có interface/stub + cờ bật tắt.
- RBAC chi tiết theo từng hành động (bảng `roles`/`permissions` đầy đủ) — MVP dùng `users.role` đơn giản.
- HMAC ký request nội bộ — MVP dùng shared-secret token, có ghi chú nâng cấp.
