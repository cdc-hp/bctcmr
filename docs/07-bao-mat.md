# 07. Bảo mật

- Trang công khai không có secret. GAS tự kiểm tra lại toàn bộ payload; giới hạn JSON, dòng và file gốc.
- Mật khẩu quản trị được băm lặp bằng SHA-256 với salt ngẫu nhiên riêng; không lưu mật khẩu rõ. Token phiên ngẫu nhiên chỉ lưu ở `sessionStorage`; Google Sheet chỉ giữ hash token và thời hạn.
- Token không đi trong query string. Vì GAS Web App không cung cấp header tùy chỉnh ổn định cho mô hình này, mọi API quản trị dùng POST `text/plain` và token trong JSON body. `GET` chỉ có `health/config`.
- Vai trò: `ADMIN` quản trị, `REVIEWER` đổi trạng thái, `CDC_VIEWER` chỉ xem. Login có giới hạn thử sai bằng cache.
- Ghi Sheets được chống formula injection; CSV export cũng thêm dấu nháy cho giá trị bắt đầu bằng `= + - @`.
- Tên file được làm sạch; file gốc bị kiểm tra kích thước và SHA-256 trước khi ghi Drive.
- Không log mật khẩu, token, base64 file hoặc dữ liệu sức khỏe chi tiết. Audit chỉ ghi hành động, chủ thể, đối tượng, kết quả và metadata tối thiểu.

Giới hạn nền tảng cần chấp nhận: URL Web App công khai để TYT nộp không đăng nhập, CORS/header của ContentService hạn chế, thời gian chạy và dung lượng Google Sheets hữu hạn. Nếu dữ liệu/tải vượt quota, cần tách Spreadsheet theo năm hoặc chuyển backend chuyên dụng sau khi đánh giá chính thức.
