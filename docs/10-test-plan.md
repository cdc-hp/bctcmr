# 10. Danh sách kiểm thử

Đánh số theo đúng mục 20 của đề bài. Cột "Tự động trong sandbox" cho biết test này có chạy được bằng `pytest` trong môi trường build hiện tại (không có quyền truy cập Google thật) hay không.

| # | Kịch bản | Tự động trong sandbox | Ghi chú |
|---|---|---|---|
| 1 | Người dùng nộp file không cần đăng nhập | ✅ | `test_submission_direct.py` |
| 2 | Máy chủ chính hoạt động, nhận file trực tiếp | ✅ | idem |
| 3 | PostgreSQL lưu metadata thành công | ✅ | assert qua DB session sau request |
| 4 | Main tắt, trang tự gửi sang máy chủ phụ | ⚠️ một phần | Logic fallback nằm ở `submission_frontend/app.js` (JS phía trình duyệt) — test bằng cách giả lập `fetch` thất bại trong 1 test JS thủ công (mở file `.html` bằng trình duyệt, tắt main, quan sát); phần "gửi tới relay" được test bằng cách gọi thẳng relay-double |
| 5 | Máy chủ phụ cấp mã tiếp nhận | ✅ | test trên `relay_double`, và mô tả hành vi tương đương ở GAS thật |
| 6 | File còn nguyên sau khi máy chủ phụ khởi động lại | ❌ (thật) / ✅ (double) | GAS thật: Drive bền vững qua restart theo bản chất hạ tầng Google, không cần test riêng; relay-double: assert file trên đĩa còn nguyên sau khi "restart" (khởi tạo lại app) |
| 7 | Main bật lại và lấy file | ✅ | `test_relay_sync.py` chạy vòng đồng bộ với relay-double |
| 8 | Checksum trước/sau đồng bộ giống nhau | ✅ | assert sha256 trước upload == sau khi main lưu |
| 9 | Postgres commit thành công trước ACK | ✅ | assert thứ tự gọi (mock ghi log thứ tự: DB commit trước, relay ack sau) |
| 10 | Relay xoá file sau ACK | ✅ | assert file biến mất khỏi relay-double storage sau ack thành công |
| 11 | Không xoá file nếu ACK thất bại | ✅ | giả lập checksum lệch → assert file relay-double vẫn còn, `sync_status=FAILED` |
| 12 | Gửi lại cùng request không tạo bản ghi trùng | ✅ | `test_idempotency_versioning.py`: gửi 2 lần cùng `Idempotency-Key` |
| 13 | Nộp lại cùng kỳ tạo phiên bản mới | ✅ | gửi 2 lần khác `Idempotency-Key`, cùng business_key → assert `version_no` tăng |
| 14 | File sai định dạng bị từ chối | ✅ | `test_public_security.py` |
| 15 | File quá dung lượng bị từ chối | ✅ | idem |
| 16 | CAPTCHA và rate limiting hoạt động | ⚠️ một phần | Rate limiting: ✅ test thật (gửi >N request/phút → 429). CAPTCHA: chỉ test được cơ chế bật/tắt bằng cờ cấu hình (không có Turnstile thật trong sandbox) |
| 17 | Người không đăng nhập không truy cập được khu vực quản trị | ✅ | `test_admin_auth_and_listing.py` |
| 18 | Quản trị viên đăng nhập khi main hoạt động | ✅ | idem |
| 19 | Quản trị viên xem và tải được file | ✅ | idem |
| 20 | Máy chủ phụ không cung cấp giao diện xem báo cáo | ✅ (theo thiết kế) | Không có route nào trong `backup_server_gas`/`relay_double` trả danh sách hoặc UI xem báo cáo — kiểm chứng bằng cách liệt kê toàn bộ action được dispatch trong `Router.gs` và assert không có `list`/`view` public |

## Giới hạn đã biết khi test GAS thật (ghi để người vận hành tự xác nhận sau khi deploy)

- Thời gian thực thi tối đa của 1 lần gọi Apps Script Web App là 6 phút — với file rất lớn có thể cần polling thay vì đồng bộ 1 lần.
- Quota gọi Apps Script (số request/ngày) tuỳ theo loại tài khoản Google — nếu tần suất đồng bộ (poll mỗi N giây) vượt quota, cần tăng chu kỳ `RELAY_SYNC_INTERVAL_SECONDS`.
- `LockService.getScriptLock()` chỉ khoá trong phạm vi 1 project Apps Script — đủ dùng vì chỉ có `main_server` là caller duy nhất của các action nội bộ.
