# 04. Cấu hình biểu mẫu Excel

Cấu hình frontend nằm tại `submission_frontend/config/templates/`; `index.json` liệt kê mẫu và file JSON tương ứng. Một cấu hình có thể khai báo sheet bắt buộc, ô đơn vị/kỳ/phiên bản, vùng số, giá trị cho phép, vùng dữ liệu, phép tổng, quan hệ dòng và ánh xạ đầu ra.

`BCTCMR-TYT-2026.json` được đối chiếu với file **BC TCMR 5-2026.xlsx** tuyến TTYT khu vực. Tên sheet được trim khoảng trắng đầu/cuối khi đọc. Đơn vị người nộp được xác thực bằng dòng trạm trong các bảng và chỉ dòng của trạm đã chọn được chuẩn hóa.

Các vùng đã ánh xạ an toàn ở cấp trạm:

| Sheet | Mã chỉ tiêu |
|---|---|
| `BC trẻ < 1 tuổi` | `TRE_DUOI_1_TUOI` |
| `BC trẻ > 1 tuổi` | `TRE_TREN_1_TUOI` |
| `BC Uốn ván` | `UON_VAN_PNCT` |
| `Danh sách trường hợp sởi, rubel` | `CA_SOI_RUBELLA` |

`VXVT-01`, `VX- Thông tư 34`, `BC BTN trong TCMR`, `BC chết sơ sinh`, `BC PU thông thường` vẫn được kiểm tra cấu trúc nhưng chưa gửi thành dữ liệu cấp trạm vì file nguồn là bảng tổng hợp TTYT và không có ánh xạ trạm rõ ràng. Chỉ bổ sung mapping sau khi có mẫu TYT xã/phường chính thức; không đoán ô.

Khi phát hành mẫu mới: sao chép JSON, đổi `templateId/version`, thêm vào `index.json`, đồng bộ `TEMPLATES`/`INDICATORS`/`TEMPLATE_RULES`, tạo workbook kiểm thử và chạy `npm test`.
