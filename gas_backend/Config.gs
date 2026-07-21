var TCMR = Object.freeze({
  VERSION: "2.0.0",
  SHEETS: Object.freeze({
    ORGANIZATIONS: ["ORGANIZATION_ID", "CODE", "NAME", "LEVEL", "PARENT_ID", "ACTIVE", "CREATED_AT", "UPDATED_AT"],
    TEMPLATES: ["TEMPLATE_ID", "CODE", "NAME", "VERSION", "REPORTING_LEVEL", "ACTIVE", "CONFIG_JSON", "CREATED_AT", "UPDATED_AT"],
    TEMPLATE_RULES: ["RULE_ID", "TEMPLATE_ID", "RULE_TYPE", "RULE_JSON", "ACTIVE", "CREATED_AT", "UPDATED_AT"],
    INDICATORS: ["INDICATOR_ID", "CODE", "NAME", "VALUE_TYPE", "MIN_VALUE", "MAX_VALUE", "ACTIVE", "CREATED_AT", "UPDATED_AT"],
    REPORTING_PERIODS: ["REPORTING_PERIOD_ID", "CODE", "NAME", "PERIOD_TYPE", "START_DATE", "END_DATE", "DUE_DATE", "ACTIVE", "CREATED_AT", "UPDATED_AT"],
    USERS: ["USER_ID", "USERNAME", "DISPLAY_NAME", "ROLE", "PASSWORD_SALT", "PASSWORD_HASH", "ACTIVE", "CREATED_AT", "UPDATED_AT", "LAST_LOGIN_AT"],
    SESSIONS: ["SESSION_ID", "USER_ID", "TOKEN_HASH", "CREATED_AT", "EXPIRES_AT", "REVOKED_AT", "LAST_SEEN_AT"],
    SUBMISSIONS: ["SUBMISSION_ID", "RECEIPT_CODE", "ORGANIZATION_ID", "TEMPLATE_ID", "TEMPLATE_VERSION", "REPORTING_PERIOD_ID", "VERSION", "STATUS", "IDEMPOTENCY_KEY", "FILE_SHA256", "FILE_NAME", "FILE_SIZE", "DRIVE_FILE_ID", "SUBMITTER_NAME", "SUBMITTER_PHONE", "SUBMITTER_EMAIL", "NOTE", "SUBMITTED_AT", "SUPERSEDES_ID", "SUPERSEDED_BY_ID", "UPDATED_AT"],
    SUBMISSION_DATA: ["DATA_ID", "SUBMISSION_ID", "INDICATOR_CODE", "ROW_CODE", "COLUMN_CODE", "VALUE_JSON", "SOURCE_ROW", "CREATED_AT"],
    SUBMISSION_HISTORY: ["HISTORY_ID", "SUBMISSION_ID", "FROM_STATUS", "TO_STATUS", "CHANGED_BY", "NOTE", "CHANGED_AT"],
    SUMMARY_PROGRESS: ["SUMMARY_ID", "REPORTING_PERIOD_ID", "TEMPLATE_ID", "ORGANIZATION_ID", "LATEST_SUBMISSION_ID", "STATUS", "VERSION", "SUBMITTED_AT", "UPDATED_AT"],
    AUDIT_LOG: ["AUDIT_ID", "REQUEST_ID", "ACTOR", "ACTION", "TARGET_TYPE", "TARGET_ID", "RESULT", "DETAIL_JSON", "CREATED_AT"],
    SYSTEM_CONFIG: ["KEY", "VALUE", "DESCRIPTION", "UPDATED_AT"]
  }),
  ROLES: Object.freeze({ ADMIN: "ADMIN", REVIEWER: "REVIEWER", CDC_VIEWER: "CDC_VIEWER" }),
  STATUSES: Object.freeze(["RECEIVED", "UNDER_REVIEW", "ACCEPTED", "REJECTED"]),
  LIMITS: Object.freeze({ MAX_ROWS: 5000, MAX_JSON_BYTES: 2500000, MAX_ORIGINAL_BYTES: 5000000, LIST_LIMIT: 500, SESSION_HOURS: 8, PASSWORD_ITERATIONS: 2000 })
});

function getSpreadsheet_() {
  var id = PropertiesService.getScriptProperties().getProperty("SPREADSHEET_ID");
  if (!id) throw appError_("SYSTEM_NOT_CONFIGURED", "Chưa cấu hình SPREADSHEET_ID. Chạy setupSystem(spreadsheetId) trong Apps Script.");
  return SpreadsheetApp.openById(id);
}

function nowIso_() { return new Date().toISOString(); }
function uuid_() { return Utilities.getUuid(); }
function truthy_(value) { return value === true || String(value).toUpperCase() === "TRUE" || String(value) === "1"; }
function cleanText_(value, maxLength) { return String(value == null ? "" : value).trim().slice(0, maxLength || 500); }
function jsonSize_(value) { return Utilities.newBlob(JSON.stringify(value)).getBytes().length; }

function getSystemConfig_() {
  var cache = CacheService.getScriptCache();
  var cached = cache.get("SYSTEM_CONFIG_V1");
  if (cached) return JSON.parse(cached);
  var result = {};
  records_("SYSTEM_CONFIG").forEach(function (row) { result[row.KEY] = row.VALUE; });
  cache.put("SYSTEM_CONFIG_V1", JSON.stringify(result), 300);
  return result;
}

function setSystemConfig_(key, value, description) {
  upsertByKey_("SYSTEM_CONFIG", "KEY", key, { KEY: key, VALUE: String(value), DESCRIPTION: description || "", UPDATED_AT: nowIso_() });
  CacheService.getScriptCache().remove("SYSTEM_CONFIG_V1");
}
