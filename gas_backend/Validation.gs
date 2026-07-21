function validateSubmission_(payload) {
  var errors = domainValidateRequest(payload, "submit-report", { maxRows: TCMR.LIMITS.MAX_ROWS, maxJsonChars: TCMR.LIMITS.MAX_JSON_BYTES });
  if (jsonSize_(payload) > TCMR.LIMITS.MAX_JSON_BYTES) errors.push({ code: "PAYLOAD_TOO_LARGE", field: "body", message: "Dữ liệu JSON vượt giới hạn cho phép." });
  if (errors.length) throw appError_("VALIDATION_FAILED", "Dữ liệu gửi lên chưa hợp lệ.", errors.slice(0, 200));

  var report = payload.report;
  var organization = findBy_("ORGANIZATIONS", "ORGANIZATION_ID", report.organizationId);
  var template = findBy_("TEMPLATES", "TEMPLATE_ID", report.templateId);
  var period = findBy_("REPORTING_PERIODS", "REPORTING_PERIOD_ID", report.reportingPeriodId);
  if (!organization || !truthy_(organization.ACTIVE)) errors.push({ code: "ORGANIZATION_NOT_FOUND", field: "report.organizationId", message: "Đơn vị không tồn tại hoặc đã ngừng hoạt động." });
  if (!template || !truthy_(template.ACTIVE)) errors.push({ code: "TEMPLATE_NOT_FOUND", field: "report.templateId", message: "Biểu mẫu không tồn tại hoặc đã ngừng hoạt động." });
  if (template && String(template.VERSION) !== String(report.templateVersion)) errors.push({ code: "TEMPLATE_VERSION_MISMATCH", field: "report.templateVersion", message: "Phiên bản biểu mẫu không còn hiệu lực." });
  if (template && organization && template.REPORTING_LEVEL && String(template.REPORTING_LEVEL) !== String(organization.LEVEL)) errors.push({ code: "REPORTING_LEVEL_MISMATCH", field: "report.organizationId", message: "Cấp đơn vị không phù hợp biểu mẫu." });
  if (!period || !truthy_(period.ACTIVE)) errors.push({ code: "PERIOD_NOT_FOUND", field: "report.reportingPeriodId", message: "Kỳ báo cáo không tồn tại hoặc đã đóng." });

  var templateConfig = {};
  try { templateConfig = template && template.CONFIG_JSON ? JSON.parse(template.CONFIG_JSON) : {}; } catch (_) { errors.push({ code: "TEMPLATE_CONFIG_INVALID", field: "report.templateId", message: "Cấu hình biểu mẫu trung tâm không hợp lệ." }); }
  if (templateConfig.maxRows && payload.rows.length > Number(templateConfig.maxRows)) errors.push({ code: "TEMPLATE_ROW_LIMIT", field: "rows", message: "Số dòng vượt giới hạn của biểu mẫu." });
  var allowedIndicators = templateConfig.allowedIndicators || [];
  var indicators = {};
  activeRecords_("INDICATORS").forEach(function (item) { indicators[String(item.CODE)] = item; });
  payload.rows.forEach(function (row, index) {
    var indicator = indicators[String(row.indicatorCode)];
    if (!indicator) { errors.push({ code: "INDICATOR_NOT_FOUND", field: "rows[" + index + "].indicatorCode", message: "Mã chỉ tiêu chưa được cấu hình." }); return; }
    if (allowedIndicators.length && allowedIndicators.indexOf(String(row.indicatorCode)) < 0) { errors.push({ code: "INDICATOR_NOT_ALLOWED", field: "rows[" + index + "].indicatorCode", message: "Mã chỉ tiêu không thuộc biểu mẫu này." }); return; }
    if (String(indicator.VALUE_TYPE) === "INTEGER") {
      if (typeof row.value !== "number" || !isFinite(row.value) || Math.floor(row.value) !== row.value) errors.push({ code: "INVALID_INTEGER", field: "rows[" + index + "].value", message: "Giá trị phải là số nguyên." });
      if (indicator.MIN_VALUE !== "" && Number(row.value) < Number(indicator.MIN_VALUE)) errors.push({ code: "BELOW_MINIMUM", field: "rows[" + index + "].value", message: "Giá trị nhỏ hơn mức cho phép." });
      if (indicator.MAX_VALUE !== "" && Number(row.value) > Number(indicator.MAX_VALUE)) errors.push({ code: "ABOVE_MAXIMUM", field: "rows[" + index + "].value", message: "Giá trị lớn hơn mức cho phép." });
    }
  });
  validateCentralRules_(payload, errors);
  if (errors.length) throw appError_("VALIDATION_FAILED", "Dữ liệu gửi lên chưa hợp lệ.", errors.slice(0, 200));
  return { organization: organization, template: template, period: period };
}

function validateCentralRules_(payload, errors) {
  var rules = records_("TEMPLATE_RULES").filter(function (row) { return truthy_(row.ACTIVE) && String(row.TEMPLATE_ID) === String(payload.report.templateId); });
  var index = {};
  payload.rows.forEach(function (row) { index[[row.indicatorCode, row.rowCode, row.columnCode].join("|")] = row.value; });
  rules.forEach(function (record) {
    try {
      var rule = JSON.parse(record.RULE_JSON || "{}");
      if (record.RULE_TYPE === "REQUIRED_ROW") {
        var key = [rule.indicatorCode, rule.rowCode || "", rule.columnCode || ""].join("|");
        if (!Object.prototype.hasOwnProperty.call(index, key)) errors.push({ code: "CENTRAL_REQUIRED_ROW", field: key, message: rule.message || "Thiếu dữ liệu bắt buộc." });
      } else if (record.RULE_TYPE === "RELATION") {
        var left = Number(index[[rule.left.indicatorCode, rule.left.rowCode || "", rule.left.columnCode || ""].join("|")]);
        var right = Number(index[[rule.right.indicatorCode, rule.right.rowCode || "", rule.right.columnCode || ""].join("|")]);
        if (!domainCompare(left, rule.operator, right, rule.tolerance)) errors.push({ code: "CENTRAL_RELATION", field: record.RULE_ID, message: rule.message || "Quan hệ dữ liệu không hợp lệ." });
      }
    } catch (error) { console.error("Invalid TEMPLATE_RULES row " + record.RULE_ID + ": " + error.message); }
  });
}
