# 7. Quy tắc mã tiếp nhận (receipt_code)

## 7.1. Định dạng

- Cấp từ **main_server**: `TCMR-{YYYY}-{seq6}`, ví dụ `TCMR-2026-000123`.
  `seq6` lấy từ 1 sequence Postgres riêng theo năm (`receipt_seq_{year}`, tạo sequence mới khi sang năm), zero-pad 6 chữ số, không tái sử dụng số đã cấp kể cả khi submission bị từ chối.
- Cấp từ **backup_server_gas** (khi main tắt): `TCMR-{YYYY}-B{6 ký tự hex viết hoa}` lấy từ 3 byte ngẫu nhiên (`Utilities.getUuid()` cắt gọn) — tiền tố `B` để phân biệt trực quan "mã cấp khi hệ thống dự phòng", tránh đụng dải số tự tăng của main. Không cần unique tuyệt đối kiểu sequence vì không gian 16^6 đủ lớn cho tần suất nộp thực tế; vẫn kiểm tra trùng trong Sheet trước khi cấp (retry sinh lại nếu trùng).

## 7.2. Bất biến sau khi cấp

- `receipt_code` được cấp **ngay khi tiếp nhận** (dù ở main hay relay) và **không bao giờ đổi** kể cả sau khi:
  - main đồng bộ file từ relay về (giữ nguyên mã, không cấp mã "chính thức" mới).
  - có version mới (nộp lại cùng kỳ) — mã vẫn là mã của lần nộp đầu tiên trong nhóm `business_key`.
  - báo cáo bị đánh dấu `INVALID`/`RESUBMISSION_REQUIRED`.
- Lý do: người nộp đã ghi lại mã này làm bằng chứng đã nộp; đổi mã sau khi họ rời trang là vi phạm trực tiếp mục 14 ("không được thông báo đã lưu vào hệ thống chính nếu file mới chỉ nằm trên máy chủ phụ" — hệ quả kéo theo là mã không được đổi khi chuyển trạng thái lưu trữ).

## 7.3. Tra cứu

- `GET /submission/receipt/{receipt_code}` hoạt động với **cả 2 định dạng mã** (có hoặc không có `B`).
- **Trường hợp cần lưu ý** (phát hiện khi kiểm thử thủ công luồng đồng bộ): nếu 1 đơn vị nộp trực tiếp qua main cho 1 kỳ, sau đó (do main từng tắt) cũng nộp qua relay cho **đúng cùng** `business_key`, relay đã cấp cho người nộp đó 1 mã riêng **trước khi** biết main sẽ ghép vào nhóm nào. Khi đồng bộ, bản ghi này trở thành version mới của nhóm đã tồn tại — mã chính thức của nhóm (`submissions.receipt_code`) **không đổi**, nhưng mã relay đã cấp vẫn phải tra cứu được, vì người nộp đã cầm mã đó làm bằng chứng.
  - Giải pháp: mỗi `submission_versions` lưu thêm cột `issued_receipt_code` = mã người nộp thực sự nhận được ở lần nộp đó (bằng `submissions.receipt_code` trong đa số trường hợp, nhưng có thể khác khi rơi vào tình huống trên).
  - `lookup_receipt` tra theo `submissions.receipt_code` trước; nếu không thấy, tra tiếp theo `submission_versions.issued_receipt_code` rồi trả về trạng thái của submission cha — không bao giờ trả 404 với 1 mã đã từng được cấp hợp lệ.

## 7.4. Chống trùng khi cấp mã

- Main: unique constraint tại DB trên `submissions.receipt_code`; nếu (cực hiếm) trùng do race điều kiện đọc sequence, insert thất bại → service tự lấy số sequence tiếp theo và thử lại tối đa 3 lần.
- Relay: kiểm tra tồn tại trong Sheet bằng tra cứu trước khi ghi dòng mới (chấp nhận độ trễ nhỏ vì tần suất nộp qua relay thấp — chỉ xảy ra khi main tắt).
