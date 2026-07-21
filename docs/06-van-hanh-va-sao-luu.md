# 06. Vận hành và sao lưu

Theo dõi `AUDIT_LOG`, số hồ sơ `RECEIVED`, lỗi Apps Script/Cloud Logging và dung lượng Spreadsheet/Drive hằng tuần. Trang quản trị đọc `SUMMARY_PROGRESS` để tính số đã nộp/chưa nộp; lọc đúng kỳ và biểu mẫu trước khi đôn đốc.

Nộp lại cùng idempotency key trả đúng hồ sơ cũ. Cùng SHA-256 cho cùng đơn vị–mẫu–kỳ được nhận diện trùng. File khác tạo version tăng dần; bản mới liên kết bản cũ và `SUMMARY_PROGRESS` trỏ bản mới nhất.

Sao lưu định kỳ:

- Dùng lịch sử phiên bản Google Sheets và tạo bản sao Spreadsheet theo tháng.
- Xuất các sheet dữ liệu ra `.xlsx`/`.csv` vào thư mục chỉ quản trị truy cập.
- Nếu bật Drive, tổ chức file theo kỳ/đơn vị và sao lưu thư mục gốc bằng chính sách của tổ chức.
- Lưu Script ID, Deployment ID và hướng dẫn khôi phục ở kho mật khẩu/tài sản CNTT, không trong frontend.

Khi sự cố: tạm đóng kỳ (`ACTIVE=FALSE`), giữ nguyên dữ liệu, xem request ID trong lỗi/audit, sửa cấu hình hoặc deployment rồi thử lại. Không xóa hồ sơ để “làm sạch”; dùng trạng thái và versioning.
