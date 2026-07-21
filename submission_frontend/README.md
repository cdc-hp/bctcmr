# Frontend GitHub Pages

Trang tĩnh không cần build. `index.html` dành cho TYT nộp báo cáo; `admin/` dành cho người quản trị.

Trước khi phát hành, thay `CHUA_CAU_HINH_GAS_WEB_APP_URL` trong `config.js` bằng URL Web App GAS kết thúc bằng `/exec`. Không đặt mật khẩu, token hoặc Drive ID trong frontend.

Chạy thử cục bộ:

```bash
python3 -m http.server 5500 --directory submission_frontend
```

Mở `http://127.0.0.1:5500/`. Việc đọc Excel chỉ diễn ra trong trình duyệt. SheetJS được tải từ CDN chính thức bằng URL HTTPS ghim cứng phiên bản `0.20.3`.
