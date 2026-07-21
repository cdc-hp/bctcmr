# BCTCMR — tiếp nhận báo cáo TCMR bằng GitHub Pages và Google Apps Script

Hệ thống dành cho trạm y tế xã/phường nộp báo cáo Excel mà không cần tài khoản. Trình duyệt đọc và kiểm tra workbook bằng SheetJS, chỉ gửi JSON đã chuẩn hóa đến Google Apps Script (GAS). GAS kiểm tra lại, ghi theo lô vào Google Sheets và có thể lưu file gốc vào Google Drive. Không cần VPS, tên miền hay cơ sở dữ liệu riêng.

## Thành phần chính

| Thư mục | Vai trò |
|---|---|
| `submission_frontend/` | Trang nộp công khai và trang quản trị tĩnh trên GitHub Pages |
| `gas_backend/` | Backend chính GAS Web App; xác thực, kiểm tra, versioning, Google Sheets/Drive |
| `tests/` | Kiểm thử validator frontend, duplicate/idempotency và cú pháp GAS |
| `docs/` | Hướng dẫn kiến trúc, cài đặt, biểu mẫu, vận hành, bảo mật và API |
| `main_server/`, `backup_server_gas/`, `docker-compose.yml` | Kiến trúc FastAPI/relay cũ, giữ nguyên đường dẫn để tham khảo (`legacy`) |
| `legacy/` | Ghi chú phạm vi legacy và hướng dẫn không triển khai nhầm |

## Cài đặt lần đầu

1. Tạo một Google Spreadsheet trống dành riêng cho hệ thống và sao chép ID trong URL.
2. Mở Apps Script có Script ID `1eGwiik14MjXp2VyfrN9g-k__f8GZV6J3BHInF9IZmpGYRCIYPidP4BfT` hoặc tạo project khác nếu cần.
3. Cài Node.js và `clasp`, đăng nhập Google: `npm install -g @google/clasp && clasp login`.
4. Tại thư mục gốc repo, chạy `clasp push` để đưa mã trong `gas_backend/` lên project.
5. Trong Apps Script, chạy `setupSystem("SPREADSHEET_ID")` một lần và cấp quyền.
6. Điền 114 trạm thật vào `ORGANIZATIONS` và các kỳ thật vào `REPORTING_PERIODS`; không dùng dữ liệu minh họa trong vận hành.
7. Tạo Script Property `BOOTSTRAP_ADMIN_PASSWORD` bằng mật khẩu mạnh, chạy `createAdminUserFromScriptProperty("admin", "Quản trị CDC", "ADMIN")`; thuộc tính mật khẩu sẽ tự bị xóa sau khi tạo.
8. Nếu lưu file gốc, tạo thư mục Drive rồi cập nhật `SAVE_ORIGINAL_FILE=TRUE` và `ORIGINAL_FILE_FOLDER_ID` trong `SYSTEM_CONFIG`.
9. Deploy Apps Script dạng **Web app**, execute as người triển khai, access **Anyone**; sao chép URL kết thúc bằng `/exec`.
10. Điền URL đó vào `submission_frontend/config.js` tại `GAS_WEB_APP_URL`.
11. Commit/push, bật GitHub Pages bằng **GitHub Actions**; workflow `.github/workflows/pages.yml` sẽ xuất bản `submission_frontend/`.
12. Mở `GITHUB_PAGES_URL` và `GITHUB_PAGES_URL/admin/`, kiểm tra `GET GAS_URL?action=health`.
13. Chạy `npm install && npm test`, sau đó nộp thử một báo cáo và đối chiếu đủ `SUBMISSIONS`, `SUBMISSION_DATA`, `SUBMISSION_HISTORY`, `SUMMARY_PROGRESS`.

Chi tiết: [cài đặt GAS](docs/02-cai-dat-gas.md), [cấu hình Google Sheet](docs/03-cau-hinh-google-sheet.md), [cấu hình biểu mẫu](docs/04-cau-hinh-bieu-mau.md), [GitHub Pages](docs/05-trien-khai-github-pages.md).

## Kiểm thử

```bash
npm install
npm test
npm run test:sample -- "/duong-dan/BC TCMR 5-2026.xlsx" "Trạm Y tế xã An Trường" "Tháng 5 năm 2026"
```

File mẫu tuyến TTYT khu vực đã được dùng để xây cấu hình `BCTCMR-TYT-2026`. Hệ thống chỉ trích các dòng xác định được an toàn theo trạm đã chọn; năm sheet tổng hợp tuyến khu vực chưa được suy diễn thành chỉ tiêu cấp xã khi chưa có mẫu TYT chính thức.
