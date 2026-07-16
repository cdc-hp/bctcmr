# 6. Quy tắc chống trùng & Idempotency

## 6.1. Hai tầng khoá khác mục đích

| Khoá | Mục đích | Phạm vi |
|---|---|---|
| `idempotency_key` | Chặn **request bị gửi lại** (mất mạng, double-click, retry client) tạo ra 2 bản ghi cho **cùng một lần thao tác** | unique toàn hệ thống (main) và trong sheet (relay) |
| `business_key = organization_id + template_id + reporting_period_id` | Xác định đây là **lần nộp lại có chủ đích** (file mới, kỳ cũ) → tạo **version mới**, không phải bản ghi trùng | unique trong bảng `submissions` (1 nhóm/business_key) |

## 6.2. Xử lý khi nhận `idempotency_key`

1. Client (frontend) sinh `idempotency_key` = UUID v4 **một lần** tại thời điểm người dùng bấm "Nộp báo cáo", lưu vào `sessionStorage` theo key `submit:{org}:{template}:{period}`. Nếu request thất bại do mất mạng và người dùng bấm lại **trước khi refresh trang**, cùng `idempotency_key` được gửi lại.
2. Server (main hoặc relay) tra `idempotency_key`:
   - **Chưa tồn tại** → xử lý bình thường, lưu `idempotency_records` (main) / cột `idempotency_key` trong Sheet (relay) trong cùng transaction với việc tạo submission.
   - **Đã tồn tại** → **không tạo bản ghi mới**, trả lại nguyên vẹn `response_snapshot` đã lưu (cùng `receipt_code`, cùng `submission_id`), HTTP 200 (không phải lỗi — đây là "đã xử lý rồi, đây là kết quả").
3. Ràng buộc unique ở DB (`idempotency_records.idempotency_key`) là tuyến phòng thủ cuối — kể cả nếu có race condition ở tầng application, insert trùng sẽ bị DB từ chối và code bắt lỗi `IntegrityError` để fallback sang "trả lại kết quả cũ".

## 6.3. Xử lý khi nộp lại cùng `business_key` (idempotency_key khác — file/thời điểm khác)

1. Tìm `submissions` theo `business_key`.
   - Không có → tạo mới `submissions` (version 1) + `submission_versions` (version_no=1, is_effective=true).
   - Có sẵn → tạo `submission_versions` mới với `version_no = current_version_no + 1`; **giữ nguyên** các version cũ (không xoá file, không xoá dòng); mặc định đặt version mới là `is_effective=true` và version trước đó chuyển `is_effective=false`, đồng thời set `submissions.business_status = RECEIVED` (chờ quản trị viên duyệt lại) và ghi `submission_status_history` (old: trạng thái trước, new: RECEIVED, reason: "resubmission").
2. `submissions.receipt_code` **không đổi** khi có version mới — người nộp lần đầu vẫn dùng được mã cũ để tra cứu trạng thái mới nhất.
3. Quản trị viên có thể gọi `POST /admin/submissions/{id}/set-effective {version_no}` để chọn một version **không phải mới nhất** làm hiệu lực (vd: version mới nộp bị lỗi, quay lại dùng version trước) — không giới hạn chỉ version mới nhất mới được là effective.

## 6.4. Trùng lặp phát sinh từ quá trình đồng bộ relay → main

Do relay có thể được `ack` chậm hoặc `main_server` crash giữa lúc `COMMIT` xong và trước khi gọi `ack`, vòng đồng bộ kế tiếp sẽ tải lại **đúng relay_id đó**. Cách main xử lý:

1. Với mỗi relay item tải về, main tra `idempotency_records` theo `idempotency_key` (được relay lưu kèm mỗi lần upload, truyền nguyên vẹn qua `download`).
2. Nếu đã tồn tại → **không** tạo `submissions`/`submission_versions` mới, chỉ đảm bảo file đã có trong kho chính (idempotent write — ghi đè cùng nội dung nếu thiếu), rồi gọi `ack` luôn để relay dọn dẹp (đây chính là bước "tự phục hồi" khi ack trước đó bị mất — mục 20 test #12).
3. Nếu chưa tồn tại → xử lý như nộp mới bình thường theo `business_key` (mục 6.3).

## 6.5. Vì sao không dùng tên file hoặc số điện thoại làm khoá chống trùng

Tên file do người dùng đặt tuỳ ý, số điện thoại không đại diện cho "1 lần nộp". Khoá nghiệp vụ dùng **id nội bộ của đơn vị/biểu mẫu/kỳ** (không dùng chuỗi tên hiển thị) để tránh sai lệch do gõ nhầm hoa/thường hoặc dấu.
