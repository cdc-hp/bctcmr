# 03. Cấu hình Google Sheet

`setupSystem()` tạo 13 sheet: `ORGANIZATIONS`, `TEMPLATES`, `TEMPLATE_RULES`, `INDICATORS`, `REPORTING_PERIODS`, `USERS`, `SESSIONS`, `SUBMISSIONS`, `SUBMISSION_DATA`, `SUBMISSION_HISTORY`, `SUMMARY_PROGRESS`, `AUDIT_LOG`, `SYSTEM_CONFIG`.

## Danh mục bắt buộc

- `ORGANIZATIONS`: mỗi TYT có `ORGANIZATION_ID` ổn định, mã, tên đúng tên trong file, `LEVEL=COMMUNE_HEALTH_STATION`, `ACTIVE=TRUE`. Nhập đủ 114 đơn vị thật trước nghiệm thu sản xuất.
- `REPORTING_PERIODS`: ID ổn định, tên phải trùng ô kỳ trong Excel (ví dụ `Tháng 5 năm 2026`), ngày bắt đầu/kết thúc/hạn nộp, `ACTIVE=TRUE`.
- `TEMPLATES` và `INDICATORS`: `setupSystem()` tạo bản đầu cho cấu hình 2026.
- `TEMPLATE_RULES`: quy tắc trung tâm dạng JSON, chỉ hỗ trợ loại rõ ràng `REQUIRED_ROW` và `RELATION`; không dùng `eval`.

Có thể nạp danh mục bằng Apps Script:

```javascript
replaceOrganizations([
  {ORGANIZATION_ID: "TYT-001", CODE: "TYT-001", NAME: "Trạm Y tế ...", LEVEL: "COMMUNE_HEALTH_STATION", PARENT_ID: "TTYT-...", ACTIVE: true}
]);

replaceReportingPeriods([
  {REPORTING_PERIOD_ID: "2026-05", CODE: "2026-05", NAME: "Tháng 5 năm 2026", PERIOD_TYPE: "MONTH", START_DATE: "2026-05-01", END_DATE: "2026-05-31", DUE_DATE: "2026-06-05", ACTIVE: true}
]);
```

Không đổi tên sheet/cột hệ thống. Bảo vệ hàng tiêu đề và chỉ cấp quyền chỉnh sửa Spreadsheet cho nhóm quản trị.
