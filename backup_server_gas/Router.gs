/**
 * Xử lý nghiệp vụ theo từng action — cùng hợp đồng API với
 * docs/05-api-contract.md mục 5.2 và với `main_server/tests/relay_double`
 * (test double dùng để pytest mô phỏng đúng API này).
 */

function jsonOutput_(obj, statusCode) {
  // Apps Script ContentService không hỗ trợ set HTTP status code tuỳ ý cho
  // Web App (luôn trả 200 ở tầng HTTP) — mã lỗi nghiệp vụ nằm trong body
  // JSON (`error`, `error_code`) để main_server tự kiểm tra thay vì dựa vào
  // HTTP status. Ghi rõ ở README vì đây là giới hạn riêng của Apps Script.
  const body = statusCode && statusCode >= 400 ? Object.assign({ error_code: statusCode }, obj) : obj;
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

function handleHealth_() {
  return jsonOutput_({ status: "ready" });
}

function handleConfig_() {
  const spreadsheet = getSpreadsheet_();
  const sheet = spreadsheet.getSheetByName(CATALOG_SHEET_NAME);
  if (!sheet) {
    return jsonOutput_({ organizations: [], templates: [], reporting_periods: [], captcha_enabled: false });
  }
  const data = sheet.getDataRange().getValues();
  const header = data[0];
  const rows = data.slice(1).map(function (row) {
    const obj = {};
    header.forEach(function (h, i) {
      obj[h] = row[i];
    });
    return obj;
  });
  return jsonOutput_({
    organizations: rows.filter(function (r) { return r.type === "organization"; }),
    templates: rows.filter(function (r) { return r.type === "template"; }),
    reporting_periods: rows.filter(function (r) { return r.type === "reporting_period"; }),
    captcha_enabled: false,
  });
}

function handlePending_(token) {
  requireValidToken_(token);
  const sheet = getOrCreateSheet_();
  const items = listRowsByStatus_(sheet, "PENDING").map(function (r) {
    return {
      relay_id: r.relay_id,
      organization_id: r.organization_id,
      template_id: r.template_id,
      reporting_period_id: r.reporting_period_id,
      file_checksum: r.file_checksum,
      submitted_at: r.submitted_at,
      retry_count: r.retry_count,
    };
  });
  return jsonOutput_({ items: items });
}

function handleUpload_(body) {
  const sheet = getOrCreateSheet_();

  const existing = findRowByIdempotencyKey_(sheet, body.idempotency_key);
  if (existing) {
    return jsonOutput_({
      receipt_code: existing.record.receipt_code,
      relay_id: existing.record.relay_id,
      note: "idempotency_key đã tồn tại, trả lại kết quả cũ",
    });
  }

  const ext = (body.original_filename || "").toLowerCase();
  const extOk = ALLOWED_EXTENSIONS.some(function (allowed) { return ext.endsWith(allowed); });
  if (!extOk) {
    return jsonOutput_({ error: "Sai định dạng file" }, 422);
  }

  const fileBytes = Utilities.base64Decode(body.file_base64);
  if (!fileBytes || fileBytes.length === 0) {
    return jsonOutput_({ error: "File rỗng hoặc base64 không hợp lệ" }, 422);
  }
  // Chữ ký ZIP: 0x50 0x4B 0x03 0x04 ("PK\x03\x04") — .xlsx/.xlsm bản chất là ZIP.
  if (fileBytes[0] !== 0x50 || fileBytes[1] !== 0x4b || fileBytes[2] !== 0x03 || fileBytes[3] !== 0x04) {
    return jsonOutput_({ error: "File không đúng định dạng Excel hợp lệ" }, 422);
  }
  if (fileBytes.length > MAX_FILE_SIZE_BYTES) {
    return jsonOutput_({ error: "File vượt quá dung lượng cho phép" }, 413);
  }

  const relayId = newRelayId_();
  const checksum = sha256Hex_(fileBytes);
  const driveFileId = saveFileToDrive_(relayId, fileBytes);
  const receiptCode = newReceiptCode_();
  const now = new Date().toISOString();

  appendRecord_(sheet, {
    relay_id: relayId,
    submission_id: relayId,
    receipt_code: receiptCode,
    idempotency_key: body.idempotency_key,
    organization_id: body.organization_id,
    template_id: body.template_id,
    reporting_period_id: body.reporting_period_id,
    submitter_name: body.submitter_name || "",
    submitter_phone: body.submitter_phone || "",
    submitter_email: body.submitter_email || "",
    note: body.note || "",
    original_filename: body.original_filename,
    stored_filename: relayId + ".xlsx",
    drive_file_id: driveFileId,
    file_size: fileBytes.length,
    file_checksum: checksum,
    submitted_at: now,
    sync_status: "PENDING",
    retry_count: 0,
    last_error: "",
    locked_at: "",
    lock_expires_at: "",
    ip_address: body.ip_address || "",
    user_agent: body.user_agent || "",
    synced_at: "",
  });

  return jsonOutput_({ receipt_code: receiptCode, relay_id: relayId });
}

function handleLockBatch_(body) {
  requireValidToken_(body.token);
  const sheet = getOrCreateSheet_();
  const now = new Date();
  const expires = new Date(now.getTime() + LOCK_TTL_MINUTES * 60000);
  const locked = [];
  const alreadyLocked = [];

  (body.relay_ids || []).forEach(function (relayId) {
    const found = findRowByRelayId_(sheet, relayId);
    if (!found) return;
    if (found.record.sync_status !== "PENDING") {
      alreadyLocked.push(relayId);
      return;
    }
    updateRowByRelayId_(sheet, relayId, {
      sync_status: "LOCKED",
      locked_at: now.toISOString(),
      lock_expires_at: expires.toISOString(),
    });
    locked.push(relayId);
  });

  return jsonOutput_({ locked: locked, already_locked: alreadyLocked });
}

function handleDownload_(relayId, token) {
  requireValidToken_(token);
  const sheet = getOrCreateSheet_();
  const found = findRowByRelayId_(sheet, relayId);
  if (!found) {
    return jsonOutput_({ error: "relay_id not found" }, 404);
  }
  updateRowByRelayId_(sheet, relayId, { sync_status: "SYNCING" });
  const record = found.record;
  return jsonOutput_({
    metadata: {
      relay_id: record.relay_id,
      submission_id: record.submission_id,
      receipt_code: record.receipt_code,
      idempotency_key: record.idempotency_key,
      organization_id: record.organization_id,
      template_id: record.template_id,
      reporting_period_id: record.reporting_period_id,
      submitter_name: record.submitter_name,
      submitter_phone: record.submitter_phone,
      submitter_email: record.submitter_email,
      note: record.note,
      original_filename: record.original_filename,
      file_size: record.file_size,
      file_checksum: record.file_checksum,
      submitted_at: record.submitted_at,
    },
    file_base64: readFileFromDriveAsBase64_(record.drive_file_id),
  });
}

function handleAck_(body) {
  requireValidToken_(body.token);
  const sheet = getOrCreateSheet_();
  const found = findRowByRelayId_(sheet, body.relay_id);
  if (!found) {
    return jsonOutput_({ error: "relay_id not found" }, 404);
  }

  if (found.record.file_checksum !== body.main_checksum) {
    updateRowByRelayId_(sheet, body.relay_id, {
      sync_status: "PENDING",
      retry_count: Number(found.record.retry_count || 0) + 1,
      last_error: "ack_checksum_mismatch",
    });
    return jsonOutput_({ confirmed: false, reason: "checksum_mismatch" });
  }

  // Chỉ xoá file + rút gọn dữ liệu SAU KHI xác nhận checksum khớp — mục 9 đề bài.
  deleteFileFromDrive_(found.record.drive_file_id);
  updateRowByRelayId_(sheet, body.relay_id, {
    sync_status: "SYNCED",
    synced_at: new Date().toISOString(),
    original_filename: "",
    stored_filename: "",
    drive_file_id: "",
    submitter_name: "",
    submitter_phone: "",
    submitter_email: "",
    ip_address: "",
    user_agent: "",
    last_error: "",
  });
  return jsonOutput_({ confirmed: true });
}

function handleRelease_(body) {
  requireValidToken_(body.token);
  const sheet = getOrCreateSheet_();
  const found = findRowByRelayId_(sheet, body.relay_id);
  if (!found) {
    return jsonOutput_({ error: "relay_id not found" }, 404);
  }
  updateRowByRelayId_(sheet, body.relay_id, { sync_status: "PENDING", locked_at: "", lock_expires_at: "" });
  return jsonOutput_({ released: true });
}

function handleMarkFailed_(body) {
  requireValidToken_(body.token);
  const sheet = getOrCreateSheet_();
  const found = findRowByRelayId_(sheet, body.relay_id);
  if (!found) {
    return jsonOutput_({ error: "relay_id not found" }, 404);
  }
  const retryCount = Number(found.record.retry_count || 0) + 1;
  const nextStatus = retryCount >= MAX_RETRY_BEFORE_REJECTED ? "REJECTED" : "PENDING";
  updateRowByRelayId_(sheet, body.relay_id, {
    retry_count: retryCount,
    last_error: body.error || "unknown_error",
    sync_status: nextStatus,
  });
  return jsonOutput_({ status: nextStatus });
}
