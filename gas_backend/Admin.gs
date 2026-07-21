function adminConfig_(payload) {
  var auth = requireSession_(payload.sessionToken);
  return { user: publicUser_(auth.user), organizations: publicOrganizations_(), templates: publicTemplates_(), reportingPeriods: publicPeriods_(), statuses: TCMR.STATUSES };
}

function adminProgress_(payload) {
  requireSession_(payload.sessionToken);
  var organizations = activeRecords_("ORGANIZATIONS").filter(function (row) { return (!row.LEVEL || String(row.LEVEL) === "COMMUNE_HEALTH_STATION") && (!payload.organizationId || String(row.ORGANIZATION_ID) === String(payload.organizationId)); });
  var summaries = records_("SUMMARY_PROGRESS").filter(function (row) { return (!payload.reportingPeriodId || String(row.REPORTING_PERIOD_ID) === String(payload.reportingPeriodId)) && (!payload.templateId || String(row.TEMPLATE_ID) === String(payload.templateId)) && (!payload.organizationId || String(row.ORGANIZATION_ID) === String(payload.organizationId)) && (!payload.status || String(row.STATUS) === String(payload.status)); });
  var submitted = {}; summaries.forEach(function (row) { submitted[row.ORGANIZATION_ID] = true; });
  var expected = organizations.length; var count = Object.keys(submitted).length;
  return { expected: expected, submitted: count, missing: Math.max(0, expected - count), completionRate: expected ? Math.round(count * 10000 / expected) / 100 : 0 };
}

function adminSubmissions_(payload) {
  requireSession_(payload.sessionToken);
  var limit = Math.min(Math.max(Number(payload.limit || 100), 1), TCMR.LIMITS.LIST_LIMIT);
  var organizations = mapById_("ORGANIZATIONS", "ORGANIZATION_ID"); var templates = mapById_("TEMPLATES", "TEMPLATE_ID"); var periods = mapById_("REPORTING_PERIODS", "REPORTING_PERIOD_ID");
  var rows = records_("SUBMISSIONS").filter(function (row) { return (!payload.reportingPeriodId || String(row.REPORTING_PERIOD_ID) === String(payload.reportingPeriodId)) && (!payload.templateId || String(row.TEMPLATE_ID) === String(payload.templateId)) && (!payload.organizationId || String(row.ORGANIZATION_ID) === String(payload.organizationId)) && (!payload.status || String(row.STATUS) === String(payload.status)); });
  rows.sort(function (a, b) { return String(b.SUBMITTED_AT).localeCompare(String(a.SUBMITTED_AT)); });
  return { items: rows.slice(0, limit).map(function (row) { return adminSubmissionView_(row, organizations, templates, periods); }), total: rows.length, limit: limit };
}

function adminSubmissionDetail_(payload) {
  requireSession_(payload.sessionToken); var submission = findBy_("SUBMISSIONS", "SUBMISSION_ID", cleanText_(payload.submissionId, 80));
  if (!submission) throw appError_("SUBMISSION_NOT_FOUND", "Không tìm thấy hồ sơ.");
  var view = adminSubmissionView_(submission, mapById_("ORGANIZATIONS", "ORGANIZATION_ID"), mapById_("TEMPLATES", "TEMPLATE_ID"), mapById_("REPORTING_PERIODS", "REPORTING_PERIOD_ID"));
  var data = records_("SUBMISSION_DATA").filter(function (row) { return String(row.SUBMISSION_ID) === String(submission.SUBMISSION_ID); }).map(function (row) { var value; try { value = JSON.parse(row.VALUE_JSON); } catch (_) { value = row.VALUE_JSON; } return { indicatorCode: row.INDICATOR_CODE, rowCode: row.ROW_CODE, columnCode: row.COLUMN_CODE, value: value, sourceRow: row.SOURCE_ROW }; });
  var history = records_("SUBMISSION_HISTORY").filter(function (row) { return String(row.SUBMISSION_ID) === String(submission.SUBMISSION_ID); }).map(function (row) { return { fromStatus: row.FROM_STATUS, toStatus: row.TO_STATUS, changedBy: row.CHANGED_BY, note: row.NOTE, changedAt: row.CHANGED_AT }; });
  return { submission: view, rows: data, history: history };
}

function updateStatus_(payload, requestId) {
  var auth = requireSession_(payload.sessionToken, [TCMR.ROLES.ADMIN, TCMR.ROLES.REVIEWER]); var status = String(payload.status || "");
  if (TCMR.STATUSES.indexOf(status) < 0) throw appError_("INVALID_STATUS", "Trạng thái không hợp lệ.");
  var lock = LockService.getScriptLock(); if (!lock.tryLock(10000)) throw appError_("SYSTEM_BUSY", "Hệ thống đang bận.");
  try {
    var submission = findBy_("SUBMISSIONS", "SUBMISSION_ID", cleanText_(payload.submissionId, 80)); if (!submission) throw appError_("SUBMISSION_NOT_FOUND", "Không tìm thấy hồ sơ.");
    var oldStatus = String(submission.STATUS); var now = nowIso_(); updateRecord_("SUBMISSIONS", submission._row, { STATUS: status, UPDATED_AT: now });
    appendRecords_("SUBMISSION_HISTORY", [{ HISTORY_ID: uuid_(), SUBMISSION_ID: submission.SUBMISSION_ID, FROM_STATUS: oldStatus, TO_STATUS: status, CHANGED_BY: auth.user.USERNAME, NOTE: cleanText_(payload.note, 500), CHANGED_AT: now }]);
    var summary = findBy_("SUMMARY_PROGRESS", "SUMMARY_ID", summaryId_(submission)); if (summary && String(summary.LATEST_SUBMISSION_ID) === String(submission.SUBMISSION_ID)) updateRecord_("SUMMARY_PROGRESS", summary._row, { STATUS: status, UPDATED_AT: now });
    audit_(requestId, auth.user.USERNAME, "UPDATE_STATUS", "SUBMISSION", submission.SUBMISSION_ID, "SUCCESS", { from: oldStatus, to: status }); return { submissionId: submission.SUBMISSION_ID, status: status, updatedAt: now };
  } finally { lock.releaseLock(); }
}

function mapById_(name, key) { var result = {}; records_(name).forEach(function (row) { result[String(row[key])] = row; }); return result; }
function adminSubmissionView_(row, organizations, templates, periods) { var organization = organizations[String(row.ORGANIZATION_ID)] || {}; var template = templates[String(row.TEMPLATE_ID)] || {}; var period = periods[String(row.REPORTING_PERIOD_ID)] || {}; return { submissionId: row.SUBMISSION_ID, receiptCode: row.RECEIPT_CODE, organizationId: row.ORGANIZATION_ID, organizationName: organization.NAME || "", templateId: row.TEMPLATE_ID, templateName: template.NAME || "", templateVersion: row.TEMPLATE_VERSION, reportingPeriodId: row.REPORTING_PERIOD_ID, reportingPeriodName: period.NAME || "", version: Number(row.VERSION), status: row.STATUS, submitterName: row.SUBMITTER_NAME, submitterPhone: row.SUBMITTER_PHONE, submitterEmail: row.SUBMITTER_EMAIL, note: row.NOTE, fileName: row.FILE_NAME, fileSha256: row.FILE_SHA256, driveFileId: row.DRIVE_FILE_ID, submittedAt: row.SUBMITTED_AT, supersedesId: row.SUPERSEDES_ID, supersededById: row.SUPERSEDED_BY_ID }; }
