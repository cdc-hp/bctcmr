/**
 * Cấu hình triển khai — sửa 2 URL dưới đây cho đúng môi trường thật khi host
 * trang này (Netlify, GitHub Pages, hosting tĩnh bất kỳ). Không cần build
 * step, chỉ cần sửa file này rồi upload lại.
 */
window.TCMR_CONFIG = {
  // URL gốc của máy chủ chính (main_server), không có dấu "/" ở cuối.
  MAIN_API_BASE_URL: "http://localhost:8000/api/v1",

  // URL Web App của máy chủ phụ (Google Apps Script) — dạng
  // https://script.google.com/macros/s/XXXXX/exec — xem backup_server_gas/README.md
  RELAY_BASE_URL: "http://localhost:8000/__relay_double_not_configured__",

  // Timeout kiểm tra máy chủ chính (ms) — ngắn để người dùng không cảm thấy trang bị treo.
  HEALTH_CHECK_TIMEOUT_MS: 3000,
};
