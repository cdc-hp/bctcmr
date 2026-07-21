function submitReport_(payload, requestId) {
  var context = validateSubmission_(payload);
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(20000)) throw appError_("SYSTEM_BUSY", "Hệ thống đang tiếp nhận báo cáo khác. Vui lòng thử lại sau.");
  try {
    var existing = records_("SUBMISSIONS");
    var decision = domainDuplicateDecision(existing, payload.report, payload.idempotencyKey, payload.fileMetadata.sha256);
    if (decision.kind === "IDEMPOTENT_REPLAY" || decision.kind === "DUPLICATE_SHA") {
      audit_(requestId, "PUBLIC", "SUBMIT_REPORT", "SUBMISSION", decision.submission.SUBMISSION_ID, decision.kind, {});
      return submissionReceipt_(decision.submission, decision.kind);
    }

    var now = nowIso_(); var id = uuid_(); var version = decision.nextVersion;
    var receipt = "TCMR-" + Utilities.formatDate(new Date(), "Asia/Ho_Chi_Minh", "yyyyMMdd-HHmmss") + "-" + id.slice(0, 6).toUpperCase();
    var previous = decision.submission;
    var record = {
      SUBMISSION_ID: id, RECEIPT_CODE: receipt, ORGANIZATION_ID: payload.report.organizationId, TEMPLATE_ID: payload.report.templateId,
      TEMPLATE_VERSION: payload.report.templateVersion, REPORTING_PERIOD_ID: payload.report.reportingPeriodId, VERSION: version, STATUS: "RECEIVED",
      IDEMPOTENCY_KEY: payload.idempotencyKey, FILE_SHA256: String(payload.fileMetadata.sha256).toLowerCase(), FILE_NAME: cleanText_(payload.fileMetadata.name, 240), FILE_SIZE: Number(payload.fileMetadata.size || 0), DRIVE_FILE_ID: "",
      SUBMITTER_NAME: cleanText_(payload.submitter.name, 120), SUBMITTER_PHONE: cleanText_(payload.submitter.phone, 30), SUBMITTER_EMAIL: cleanText_(payload.submitter.email, 160), NOTE: cleanText_(payload.submitter.note, 500),
      SUBMITTED_AT: now, SUPERSEDES_ID: previous ? previous.SUBMISSION_ID : "", SUPERSEDED_BY_ID: "", UPDATED_AT: now
    };
    appendRecords_("SUBMISSIONS", [record]);
    if (previous) updateRecord_("SUBMISSIONS", previous._row, { SUPERSEDED_BY_ID: id, UPDATED_AT: now });
    appendRecords_("SUBMISSION_DATA", payload.rows.map(function (row) { return { DATA_ID: uuid_(), SUBMISSION_ID: id, INDICATOR_CODE: row.indicatorCode, ROW_CODE: cleanText_(row.rowCode, 200), COLUMN_CODE: cleanText_(row.columnCode, 80), VALUE_JSON: JSON.stringify(row.value), SOURCE_ROW: row.sourceRow || "", CREATED_AT: now }; }));
    appendRecords_("SUBMISSION_HISTORY", [{ HISTORY_ID: uuid_(), SUBMISSION_ID: id, FROM_STATUS: "", TO_STATUS: "RECEIVED", CHANGED_BY: "PUBLIC", NOTE: "Hệ thống tiếp nhận báo cáo", CHANGED_AT: now }]);
    upsertByKey_("SUMMARY_PROGRESS", "SUMMARY_ID", summaryId_(record), { SUMMARY_ID: summaryId_(record), REPORTING_PERIOD_ID: record.REPORTING_PERIOD_ID, TEMPLATE_ID: record.TEMPLATE_ID, ORGANIZATION_ID: record.ORGANIZATION_ID, LATEST_SUBMISSION_ID: id, STATUS: record.STATUS, VERSION: version, SUBMITTED_AT: now, UPDATED_AT: now });
    audit_(requestId, "PUBLIC", "SUBMIT_REPORT", "SUBMISSION", id, "SUCCESS", { rows: payload.rows.length, version: version });
    return submissionReceipt_(record, decision.kind);
  } finally { lock.releaseLock(); }
}

function summaryId_(submission) { return [submission.REPORTING_PERIOD_ID, submission.TEMPLATE_ID, submission.ORGANIZATION_ID].join("|"); }
function submissionReceipt_(record, duplicateKind) { return { submissionId: record.SUBMISSION_ID, receiptCode: record.RECEIPT_CODE, version: Number(record.VERSION), status: record.STATUS, duplicateKind: duplicateKind || "NEW", submittedAt: record.SUBMITTED_AT }; }
