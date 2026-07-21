# 05. Triển khai GitHub Pages

1. Deploy GAS và lấy URL `/exec`.
2. Cập nhật `submission_frontend/config.js`; URL phải dùng HTTPS và không chứa token.
3. Push vào nhánh mặc định.
4. Trong **Settings → Pages → Build and deployment**, chọn **GitHub Actions**.
5. Chạy workflow `Deploy GitHub Pages` hoặc push thay đổi frontend.
6. Kiểm tra trang gốc và `/admin/` trên điện thoại và máy tính.

Workflow `.github/workflows/pages.yml` upload đúng thư mục `submission_frontend`; `.nojekyll` ngăn Jekyll làm thay đổi asset. SheetJS dùng CDN chính thức qua HTTPS với phiên bản ghim cứng; cần cho phép miền `cdn.sheetjs.com` trên mạng của đơn vị.

Trước mở cho 114 trạm: kiểm tra `health`, danh mục dropdown, một file đúng, từng nhóm file sai, mã tiếp nhận, nộp lại cùng file, nộp bản mới, trang quản trị và CSV.
