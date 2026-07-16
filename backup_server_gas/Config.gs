/**
 * Cấu hình máy chủ phụ — đọc từ Script Properties (Project Settings > Script
 * properties trong Apps Script editor), không hard-code secret trong code.
 *
 * Các khoá cần thiết lập trước khi deploy (xem README.md):
 *   RELAY_TOKEN      - shared secret, phải trùng RELAY_TOKEN của main_server
 *   SPREADSHEET_ID   - id Google Sheet dùng làm "database" (bảng RelaySubmissions + Catalog)
 *   DRIVE_FOLDER_ID  - id thư mục Google Drive dùng lưu file Excel tạm
 */

const SHEET_NAME = "RelaySubmissions";
const CATALOG_SHEET_NAME = "Catalog";

const SHEET_HEADERS = [
  "relay_id", "submission_id", "receipt_code", "idempotency_key",
  "organization_id", "template_id", "reporting_period_id",
  "submitter_name", "submitter_phone", "submitter_email", "note",
  "original_filename", "stored_filename", "drive_file_id",
  "file_size", "file_checksum", "submitted_at",
  "sync_status", "retry_count", "last_error",
  "locked_at", "lock_expires_at", "ip_address", "user_agent", "synced_at",
];

const MAX_FILE_SIZE_BYTES = 10 * 1024 * 1024;
const ALLOWED_EXTENSIONS = [".xlsx", ".xlsm"];
const LOCK_TTL_MINUTES = 10;
const MAX_RETRY_BEFORE_REJECTED = 5;

function getConfigValue_(key) {
  const value = PropertiesService.getScriptProperties().getProperty(key);
  if (!value) {
    throw new Error("Thiếu cấu hình Script Property: " + key);
  }
  return value;
}

function getRelayToken_() {
  return getConfigValue_("RELAY_TOKEN");
}

function getSpreadsheet_() {
  return SpreadsheetApp.openById(getConfigValue_("SPREADSHEET_ID"));
}

function getDriveFolder_() {
  return DriveApp.getFolderById(getConfigValue_("DRIVE_FOLDER_ID"));
}
