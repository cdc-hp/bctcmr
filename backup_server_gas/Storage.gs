/**
 * Truy cập "database" của máy chủ phụ: Sheet RelaySubmissions (metadata) +
 * Drive folder (file Excel tạm) — tương đương docs/04-data-model-relay.md.
 */

function getOrCreateSheet_() {
  const spreadsheet = getSpreadsheet_();
  let sheet = spreadsheet.getSheetByName(SHEET_NAME);
  if (!sheet) {
    sheet = spreadsheet.insertSheet(SHEET_NAME);
  }
  if (sheet.getLastRow() === 0) {
    sheet.appendRow(SHEET_HEADERS);
  }
  return sheet;
}

function headerIndexMap_() {
  const map = {};
  SHEET_HEADERS.forEach(function (name, idx) {
    map[name] = idx;
  });
  return map;
}

function rowToRecord_(row) {
  const map = headerIndexMap_();
  const record = {};
  SHEET_HEADERS.forEach(function (name) {
    record[name] = row[map[name]];
  });
  return record;
}

function recordToRow_(record) {
  return SHEET_HEADERS.map(function (name) {
    return record[name] !== undefined && record[name] !== null ? record[name] : "";
  });
}

/** Trả về {rowNumber, record} hoặc null. rowNumber là số dòng thật trên Sheet (1-based, có header). */
function findRowByRelayId_(sheet, relayId) {
  const data = sheet.getDataRange().getValues();
  const map = headerIndexMap_();
  for (let i = 1; i < data.length; i++) {
    if (data[i][map["relay_id"]] === relayId) {
      return { rowNumber: i + 1, record: rowToRecord_(data[i]) };
    }
  }
  return null;
}

function findRowByIdempotencyKey_(sheet, idempotencyKey) {
  const data = sheet.getDataRange().getValues();
  const map = headerIndexMap_();
  for (let i = 1; i < data.length; i++) {
    if (data[i][map["idempotency_key"]] === idempotencyKey) {
      return { rowNumber: i + 1, record: rowToRecord_(data[i]) };
    }
  }
  return null;
}

function listRowsByStatus_(sheet, status) {
  const data = sheet.getDataRange().getValues();
  const map = headerIndexMap_();
  const results = [];
  for (let i = 1; i < data.length; i++) {
    if (data[i][map["sync_status"]] === status) {
      results.push(rowToRecord_(data[i]));
    }
  }
  return results;
}

function appendRecord_(sheet, record) {
  sheet.appendRow(recordToRow_(record));
}

function updateRowByRelayId_(sheet, relayId, patch) {
  const found = findRowByRelayId_(sheet, relayId);
  if (!found) return null;
  const updated = Object.assign({}, found.record, patch);
  const map = headerIndexMap_();
  const rowValues = recordToRow_(updated);
  sheet.getRange(found.rowNumber, 1, 1, rowValues.length).setValues([rowValues]);
  return updated;
}

function saveFileToDrive_(relayId, fileBytes) {
  const folder = getDriveFolder_();
  const blob = Utilities.newBlob(fileBytes, MimeType.MICROSOFT_EXCEL, relayId + ".xlsx");
  const file = folder.createFile(blob);
  return file.getId();
}

function readFileFromDriveAsBase64_(driveFileId) {
  const file = DriveApp.getFileById(driveFileId);
  return Utilities.base64Encode(file.getBlob().getBytes());
}

function deleteFileFromDrive_(driveFileId) {
  if (!driveFileId) return;
  try {
    DriveApp.getFileById(driveFileId).setTrashed(true);
  } catch (err) {
    // File đã bị xoá trước đó — bỏ qua, không chặn luồng ack.
  }
}
