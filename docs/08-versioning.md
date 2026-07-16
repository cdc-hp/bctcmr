# 8. Quy tắc quản lý phiên bản báo cáo & biểu mẫu

## 8.1. Phiên bản báo cáo (submission_versions)

- Mỗi lần nộp (kể cả lần đầu) tạo đúng 1 dòng `submission_versions`, `version_no` tăng dần bắt đầu từ 1, không tái sử dụng số đã dùng.
- File của mọi version đều được giữ vĩnh viễn trong kho file chính (không xoá version cũ khi có version mới) — phục vụ truy vết/thanh tra.
- Đúng 1 version trong 1 `submissions` có `is_effective = true` tại một thời điểm — đại diện "bản đang được dùng để tổng hợp số liệu".
- Mặc định `is_effective` chuyển sang version mới nhất mỗi khi có version mới, **nhưng** quản trị viên (`REPORT_MANAGER` trở lên) có thể gọi `set-effective` để chọn lại version khác bất kỳ lúc nào (vd version mới bị lỗi nặng hơn version cũ).
- Đổi `is_effective` được ghi vào `audit_logs` (action=`submission.set_effective`) — không sửa lịch sử ngầm.

## 8.2. Phiên bản biểu mẫu (report_template_versions)

- Mỗi `report_templates` có nhiều `report_template_versions` theo thời gian (`effective_from/effective_to`).
- **Không sửa đè** một version đã có `submission_versions.template_version_id` trỏ tới — muốn thay đổi cấu trúc file mẫu (thêm sheet, đổi vùng dữ liệu…) phải tạo version mới, set `effective_to` cho version cũ và `is_active=false`.
- `submission/config` chỉ trả về `report_template_versions` có `is_active=true` và nằm trong khoảng hiệu lực tại thời điểm hiện tại — người nộp luôn thấy đúng bản đang dùng.
- Mỗi `submission_versions` ghi lại chính xác `template_version_id` đã dùng lúc nộp → khi tổng hợp/kiểm tra sau này biết chắc dữ liệu được validate theo cấu trúc sheet nào (tránh áp sai rule của version mới cho file cũ).

## 8.3. Vì sao không cho phép ghi đè ngầm

Ghi đè file/biểu mẫu cũ sẽ phá vỡ khả năng thanh tra ("đơn vị X đã nộp bản nào, khi nào, theo mẫu nào") — đây là yêu cầu tường minh ở mục 6 và mục 12 của đề bài. Toàn bộ thao tác "thay thế" trong hệ thống này đều là **thêm dòng mới + đổi cờ hiệu lực**, chưa bao giờ là `UPDATE`/`DELETE` trên dữ liệu đã tồn tại (trừ các cột rút gọn phía relay sau khi đã đồng bộ xong, theo mục 9 đề bài).
