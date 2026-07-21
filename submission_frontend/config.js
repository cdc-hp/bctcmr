/**
 * Cấu hình công khai của GitHub Pages.
 *
 * Chỉ thay GAS_WEB_APP_URL sau khi triển khai Google Apps Script Web App.
 * Không đặt mật khẩu, token, Spreadsheet ID hoặc Drive Folder ID trong file này.
 */
window.TCMR_CONFIG = Object.freeze({
  GAS_WEB_APP_URL: "CHUA_CAU_HINH_GAS_WEB_APP_URL",
  TEMPLATE_INDEX_URL: "./config/templates/index.json",
  MAX_FILE_SIZE_BYTES: 10 * 1024 * 1024,
  REQUEST_TIMEOUT_MS: 60000,
});
