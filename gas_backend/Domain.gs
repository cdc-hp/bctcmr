function domainValidateRequest(payload, expectedAction, options) {
  options = options || {};
  var errors = [];
  if (!payload || Object.prototype.toString.call(payload) !== "[object Object]") return [{ code: "INVALID_BODY", field: "body", message: "Nội dung yêu cầu phải là JSON object." }];
  if (options.maxJsonChars && JSON.stringify(payload).length > Number(options.maxJsonChars)) errors.push({ code: "PAYLOAD_TOO_LARGE", field: "body", message: "Dữ liệu JSON vượt giới hạn cho phép." });
  if (payload.action !== expectedAction) errors.push({ code: "INVALID_ACTION", field: "action", message: "Action không khớp endpoint." });
  if (expectedAction === "submit-report") {
    if (!/^[a-zA-Z0-9-]{16,100}$/.test(String(payload.idempotencyKey || ""))) errors.push({ code: "INVALID_IDEMPOTENCY_KEY", field: "idempotencyKey", message: "Idempotency key không hợp lệ." });
    ["organizationId", "templateId", "templateVersion", "reportingPeriodId"].forEach(function (field) { if (!payload.report || !String(payload.report[field] || "").trim()) errors.push({ code: "REQUIRED_FIELD", field: "report." + field, message: "Thiếu trường bắt buộc." }); });
    if (!payload.fileMetadata || !/^[a-f0-9]{64}$/i.test(String(payload.fileMetadata.sha256 || ""))) errors.push({ code: "INVALID_SHA256", field: "fileMetadata.sha256", message: "SHA-256 không hợp lệ." });
    if (!payload.submitter || !String(payload.submitter.name || "").trim()) errors.push({ code: "REQUIRED_FIELD", field: "submitter.name", message: "Thiếu tên người nộp." });
    if (!payload.submitter || !String(payload.submitter.phone || "").trim()) errors.push({ code: "REQUIRED_FIELD", field: "submitter.phone", message: "Thiếu số điện thoại người nộp." });
    if (!Array.isArray(payload.rows) || !payload.rows.length) errors.push({ code: "EMPTY_ROWS", field: "rows", message: "Không có dữ liệu chuẩn hóa." });
    if (Array.isArray(payload.rows) && payload.rows.length > Number(options.maxRows || 5000)) errors.push({ code: "TOO_MANY_ROWS", field: "rows", message: "Số dòng vượt giới hạn." });
    (payload.rows || []).forEach(function (row, index) {
      if (!row || !/^[A-Z0-9_\-]{2,100}$/.test(String(row.indicatorCode || ""))) errors.push({ code: "INVALID_INDICATOR", field: "rows[" + index + "].indicatorCode", message: "Mã chỉ tiêu không hợp lệ." });
      if (row && row.value === undefined) errors.push({ code: "REQUIRED_FIELD", field: "rows[" + index + "].value", message: "Thiếu giá trị." });
    });
  }
  return errors;
}

function domainDuplicateDecision(existing, report, idempotencyKey, sha256) {
  var byIdempotency = null; var bySha = null; var latest = null;
  (existing || []).forEach(function (item) {
    if (String(item.IDEMPOTENCY_KEY) === String(idempotencyKey)) byIdempotency = item;
    var sameBusiness = String(item.ORGANIZATION_ID) === String(report.organizationId) && String(item.TEMPLATE_ID) === String(report.templateId) && String(item.REPORTING_PERIOD_ID) === String(report.reportingPeriodId);
    if (sameBusiness && String(item.FILE_SHA256).toLowerCase() === String(sha256).toLowerCase()) bySha = item;
    if (sameBusiness && (!latest || Number(item.VERSION) > Number(latest.VERSION))) latest = item;
  });
  if (byIdempotency) return { kind: "IDEMPOTENT_REPLAY", submission: byIdempotency, nextVersion: Number(byIdempotency.VERSION) };
  if (bySha) return { kind: "DUPLICATE_SHA", submission: bySha, nextVersion: Number(bySha.VERSION) };
  return { kind: latest ? "NEW_VERSION" : "NEW", submission: latest, nextVersion: latest ? Number(latest.VERSION) + 1 : 1 };
}

function domainCompare(left, operator, right, tolerance) {
  tolerance = Number(tolerance || 0);
  if (operator === "=") return Math.abs(Number(left) - Number(right)) <= tolerance;
  if (operator === "!=") return Math.abs(Number(left) - Number(right)) > tolerance;
  if (operator === "<=") return Number(left) <= Number(right) + tolerance;
  if (operator === ">=") return Number(left) + tolerance >= Number(right);
  if (operator === "<") return Number(left) < Number(right);
  if (operator === ">") return Number(left) > Number(right);
  return false;
}
