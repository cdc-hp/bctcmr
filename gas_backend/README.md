# GAS backend chính

Project này là Web App công khai cho endpoint nộp báo cáo và có phiên đăng nhập cho endpoint quản trị. Dữ liệu được ghi vào Spreadsheet do `SPREADSHEET_ID` trong Script Properties trỏ tới.

## Cài đặt nhanh

```bash
npm install -g @google/clasp
clasp login
clasp push
```

Trong Apps Script editor:

```javascript
setupSystem("ID_GOOGLE_SPREADSHEET");
createAdminUserFromScriptProperty("admin", "Quản trị CDC", "ADMIN");
```

Trước khi chạy dòng thứ hai, vào **Project Settings → Script Properties**, tạo tạm `BOOTSTRAP_ADMIN_PASSWORD` với mật khẩu mạnh. Hàm sẽ xóa property này trong khối `finally` ngay sau khi tạo hoặc cập nhật tài khoản.

Nạp danh mục thật bằng `replaceOrganizations()` và `replaceReportingPeriods()`. Có thể thay cấu hình bằng `setSystemConfig(key, value, description)`. Sau đó deploy Web App với execute as người triển khai, access Anyone.

## Hàm vận hành

- `setupSystem(spreadsheetId)`: tạo/chuẩn hóa 13 sheet và seed mẫu/chỉ tiêu ban đầu; chạy lại không ghi đè cấu hình hệ thống đã có.
- `createAdminUserFromScriptProperty(username, displayName, role)`: tạo hoặc đặt lại tài khoản mà không đặt mật khẩu trong mã hay execution log.
- `replaceOrganizations(rows)`, `replaceReportingPeriods(rows)`: thay danh mục theo lô.
- `setSystemConfig(...)`: bật lưu file gốc, đặt Folder ID, giới hạn file và thời lượng phiên.

Không đặt Spreadsheet ID, Folder ID, mật khẩu hoặc token trong code/frontend. Script ID trong `.clasp.json` là định danh project, không phải bí mật đăng nhập và không phải URL Web App.
