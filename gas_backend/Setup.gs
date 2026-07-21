function setupSystem(spreadsheetId) {
  if (spreadsheetId) PropertiesService.getScriptProperties().setProperty("SPREADSHEET_ID", spreadsheetId);
  var spreadsheet = getSpreadsheet_();
  Object.keys(TCMR.SHEETS).forEach(function (name) {
    var sheet = spreadsheet.getSheetByName(name) || spreadsheet.insertSheet(name);
    var headers = TCMR.SHEETS[name];
    sheet.getRange(1, 1, 1, headers.length).setValues([headers]).setFontWeight("bold").setBackground("#0c4a6e").setFontColor("#ffffff");
    sheet.setFrozenRows(1);
    if (sheet.getMaxColumns() < headers.length) sheet.insertColumnsAfter(sheet.getMaxColumns(), headers.length - sheet.getMaxColumns());
    sheet.autoResizeColumns(1, headers.length);
  });
  seedReferenceData_();
  ensureSystemConfig_("SAVE_ORIGINAL_FILE", "FALSE", "Có lưu file Excel gốc lên Google Drive hay không");
  ensureSystemConfig_("ORIGINAL_FILE_FOLDER_ID", "", "ID thư mục Drive gốc dùng lưu file Excel");
  ensureSystemConfig_("MAX_ORIGINAL_FILE_BYTES", TCMR.LIMITS.MAX_ORIGINAL_BYTES, "Giới hạn dung lượng file gốc");
  ensureSystemConfig_("SESSION_HOURS", TCMR.LIMITS.SESSION_HOURS, "Thời lượng phiên quản trị");
  ensureSystemConfig_("ALLOWED_ORIGIN", "", "Nguồn GitHub Pages dùng cho tài liệu vận hành");
  return { spreadsheetId: spreadsheet.getId(), sheets: Object.keys(TCMR.SHEETS), version: TCMR.VERSION };
}

function seedReferenceData_() {
  var now = nowIso_();
  var templateConfig = { maxRows: TCMR.LIMITS.MAX_ROWS, reportingLevel: "COMMUNE_HEALTH_STATION", allowedIndicators: ["TRE_DUOI_1_TUOI", "TRE_TREN_1_TUOI", "UON_VAN_PNCT", "CA_SOI_RUBELLA"] };
  upsertByKey_("TEMPLATES", "TEMPLATE_ID", "BCTCMR-TYT-2026", { TEMPLATE_ID: "BCTCMR-TYT-2026", CODE: "BCTCMR-TYT-2026", NAME: "Bộ báo cáo TCMR dành cho TYT xã/phường năm 2026", VERSION: "2026.1", REPORTING_LEVEL: "COMMUNE_HEALTH_STATION", ACTIVE: true, CONFIG_JSON: JSON.stringify(templateConfig), CREATED_AT: now, UPDATED_AT: now });
  [
    ["TRE_DUOI_1_TUOI", "Trẻ dưới 1 tuổi", "INTEGER"],
    ["TRE_TREN_1_TUOI", "Trẻ trên 1 tuổi", "INTEGER"],
    ["UON_VAN_PNCT", "Uốn ván phụ nữ có thai", "INTEGER"],
    ["CA_SOI_RUBELLA", "Danh sách trường hợp sởi, rubella", "AUTO"]
  ].forEach(function (item) { upsertByKey_("INDICATORS", "INDICATOR_ID", item[0], { INDICATOR_ID: item[0], CODE: item[0], NAME: item[1], VALUE_TYPE: item[2], MIN_VALUE: item[2] === "INTEGER" ? 0 : "", MAX_VALUE: "", ACTIVE: true, CREATED_AT: now, UPDATED_AT: now }); });
  clearCatalogCache_("TEMPLATES"); clearCatalogCache_("INDICATORS");
}

function replaceOrganizations(rows) { replaceCatalog_("ORGANIZATIONS", rows, "ORGANIZATION_ID"); }
function replaceReportingPeriods(rows) { replaceCatalog_("REPORTING_PERIODS", rows, "REPORTING_PERIOD_ID"); }
function setSystemConfig(key, value, description) { setSystemConfig_(cleanText_(key, 100), value, description); }

function ensureSystemConfig_(key, value, description) { if (!findBy_("SYSTEM_CONFIG", "KEY", key)) setSystemConfig_(key, value, description); }

function replaceCatalog_(name, rows, idKey) {
  if (!Array.isArray(rows) || !rows.length) throw appError_("INVALID_CATALOG", "Danh mục không được rỗng.");
  var sheet = sheet_(name); var now = nowIso_();
  var normalized = rows.map(function (row) {
    var record = {};
    TCMR.SHEETS[name].forEach(function (header) { record[header] = row[header] == null ? "" : row[header]; });
    if (!record[idKey]) throw appError_("INVALID_CATALOG", "Thiếu " + idKey + ".");
    record.ACTIVE = row.ACTIVE !== false; record.CREATED_AT = row.CREATED_AT || now; record.UPDATED_AT = now; return record;
  });
  if (sheet.getLastRow() > 1) sheet.getRange(2, 1, sheet.getLastRow() - 1, TCMR.SHEETS[name].length).clearContent();
  appendRecords_(name, normalized); clearCatalogCache_(name);
}
