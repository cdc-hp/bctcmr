# 02. Cài đặt Google Apps Script

## Đồng bộ mã

`.clasp.json` đã chứa Script ID do chủ dự án cung cấp và `rootDir=gas_backend`.

```bash
npm install -g @google/clasp
clasp login
clasp push
```

Nếu dùng project khác, chạy `clasp clone SCRIPT_ID` ở thư mục tạm rồi cập nhật trường `scriptId`; không commit credential của `clasp`.

## Khởi tạo

1. Tạo Google Spreadsheet trống.
2. Trong Apps Script editor chạy `setupSystem("ID_SPREADSHEET")`.
3. Xác nhận 13 sheet hệ thống đã được tạo.
4. Nhập danh mục đơn vị và kỳ báo cáo theo [03-cau-hinh-google-sheet.md](03-cau-hinh-google-sheet.md).
5. Trong Project Settings, tạo tạm Script Property `BOOTSTRAP_ADMIN_PASSWORD` với mật khẩu mạnh tối thiểu 12 ký tự; chạy `createAdminUserFromScriptProperty("admin", "Quản trị CDC", "ADMIN")`. Property sẽ tự bị xóa ngay sau khi xử lý.

## Deploy Web App

Chọn **Deploy → New deployment → Web app**, execute as **Me**, access **Anyone**. Lưu Deployment ID và URL `/exec`. Khi sửa mã, tạo version/deployment mới hoặc edit deployment hiện có; kiểm tra:

```text
GET https://script.google.com/macros/s/DEPLOYMENT_ID/exec?action=health
```

Script ID không phải Deployment ID và không thể dùng thay URL `/exec` trong frontend.
