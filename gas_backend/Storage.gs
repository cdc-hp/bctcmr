function sheet_(name) {
  var sheet = getSpreadsheet_().getSheetByName(name);
  if (!sheet) throw appError_("SHEET_NOT_FOUND", "Không tìm thấy sheet hệ thống: " + name);
  return sheet;
}

function records_(name) {
  var sheet = sheet_(name);
  var lastRow = sheet.getLastRow();
  var lastColumn = TCMR.SHEETS[name].length;
  if (lastRow < 2) return [];
  var values = sheet.getRange(1, 1, lastRow, lastColumn).getValues();
  var headers = values[0];
  return values.slice(1).filter(function (row) { return row.some(function (value) { return value !== ""; }); }).map(function (row, index) {
    var record = { _row: index + 2 };
    headers.forEach(function (header, column) { record[header] = row[column]; });
    return record;
  });
}

function sheetSafe_(value) { return typeof value === "string" && /^[=+\-@]/.test(value) ? "'" + value : value; }
function rowValues_(name, record) { return TCMR.SHEETS[name].map(function (header) { return sheetSafe_(record[header] == null ? "" : record[header]); }); }

function appendRecords_(name, rows) {
  if (!rows || !rows.length) return;
  var sheet = sheet_(name);
  var values = rows.map(function (record) { return rowValues_(name, record); });
  sheet.getRange(sheet.getLastRow() + 1, 1, values.length, values[0].length).setValues(values);
}

function findBy_(name, key, value) {
  var column = TCMR.SHEETS[name].indexOf(key) + 1;
  if (!column) throw appError_("INVALID_STORAGE_KEY", "Cột không tồn tại: " + name + "." + key);
  var sheet = sheet_(name);
  if (sheet.getLastRow() < 2) return null;
  var found = sheet.getRange(2, column, sheet.getLastRow() - 1, 1).createTextFinder(String(value)).matchEntireCell(true).findNext();
  if (!found) return null;
  var values = sheet.getRange(found.getRow(), 1, 1, TCMR.SHEETS[name].length).getValues()[0];
  var record = { _row: found.getRow() };
  TCMR.SHEETS[name].forEach(function (header, index) { record[header] = values[index]; });
  return record;
}

function updateRecord_(name, rowNumber, changes) {
  var sheet = sheet_(name); var headers = TCMR.SHEETS[name];
  var row = sheet.getRange(rowNumber, 1, 1, headers.length).getValues()[0];
  headers.forEach(function (header, index) { if (Object.prototype.hasOwnProperty.call(changes, header)) row[index] = changes[header]; });
  sheet.getRange(rowNumber, 1, 1, headers.length).setValues([row]);
}

function upsertByKey_(name, key, value, record) {
  var existing = findBy_(name, key, value);
  if (existing) updateRecord_(name, existing._row, record); else appendRecords_(name, [record]);
}

function activeRecords_(name) { return records_(name).filter(function (row) { return truthy_(row.ACTIVE); }); }

function audit_(requestId, actor, action, targetType, targetId, result, detail) {
  appendRecords_("AUDIT_LOG", [{ AUDIT_ID: uuid_(), REQUEST_ID: requestId || "", ACTOR: actor || "PUBLIC", ACTION: action, TARGET_TYPE: targetType || "", TARGET_ID: targetId || "", RESULT: result, DETAIL_JSON: JSON.stringify(detail || {}), CREATED_AT: nowIso_() }]);
}

function catalogCache_(name) {
  var cache = CacheService.getScriptCache(); var key = "CATALOG_" + name; var cached = cache.get(key);
  if (cached) return JSON.parse(cached);
  var rows = activeRecords_(name); cache.put(key, JSON.stringify(rows), 300); return rows;
}

function clearCatalogCache_(name) { CacheService.getScriptCache().remove("CATALOG_" + name); }
