# Phạm vi legacy

- `main_server/`: FastAPI/PostgreSQL của kiến trúc trước đây.
- `backup_server_gas/`: GAS relay của kiến trúc main/backup trước đây.
- `docker-compose.yml`: môi trường chạy FastAPI/PostgreSQL cũ.
- Các tài liệu tên tiếng Anh trong `docs/`: thiết kế kiến trúc cũ; xem `docs/README.md` để phân biệt.

Các tệp được giữ nguyên tại đường dẫn lịch sử để tránh tải lại cấu hình nhạy cảm và không làm hỏng tham chiếu cũ. Không deploy các thành phần này cùng hệ thống mới.
