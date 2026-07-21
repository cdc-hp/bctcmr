function doGet(e) {
  var action = cleanText_(e && e.parameter && e.parameter.action, 60) || "health"; var requestId = uuid_();
  try {
    if (action === "health") return ok_({ service: "BCTCMR GAS", version: TCMR.VERSION, status: "ok", time: nowIso_() }, requestId);
    if (action === "config") return ok_(publicConfig_(), requestId);
    throw appError_("METHOD_NOT_ALLOWED", "Action này không hỗ trợ GET. Các thao tác có phiên đăng nhập phải dùng POST.");
  } catch (error) { return fail_(error, requestId); }
}

function doPost(e) {
  var payload = {}; var requestId = uuid_();
  try {
    payload = JSON.parse(e && e.postData && e.postData.contents ? e.postData.contents : "{}"); requestId = cleanText_(payload.requestId, 100) || requestId;
    var action = cleanText_(payload.action, 60);
    if (action === "submit-report") return ok_(submitReport_(payload, requestId), requestId);
    if (action === "upload-original") return ok_(uploadOriginal_(payload, requestId), requestId);
    if (action === "login") return ok_(login_(payload, requestId), requestId);
    if (action === "logout") return ok_(logout_(payload, requestId), requestId);
    if (action === "admin-config") return ok_(adminConfig_(payload), requestId);
    if (action === "progress") return ok_(adminProgress_(payload), requestId);
    if (action === "submissions") return ok_(adminSubmissions_(payload), requestId);
    if (action === "submission-detail") return ok_(adminSubmissionDetail_(payload), requestId);
    if (action === "update-status") return ok_(updateStatus_(payload, requestId), requestId);
    throw appError_("INVALID_ACTION", "Action không được hỗ trợ.");
  } catch (error) { return fail_(error, requestId); }
}

function publicConfig_() {
  var settings = getSystemConfig_();
  return { serviceVersion: TCMR.VERSION, organizations: publicOrganizations_(), templates: publicTemplates_(), reportingPeriods: publicPeriods_(), saveOriginalFile: truthy_(settings.SAVE_ORIGINAL_FILE), maxOriginalFileBytes: Number(settings.MAX_ORIGINAL_FILE_BYTES || TCMR.LIMITS.MAX_ORIGINAL_BYTES) };
}

function publicOrganizations_() { return catalogCache_("ORGANIZATIONS").map(function (row) { return { id: String(row.ORGANIZATION_ID), code: String(row.CODE), name: String(row.NAME), level: String(row.LEVEL), parentId: String(row.PARENT_ID || "") }; }); }
function publicTemplates_() { return catalogCache_("TEMPLATES").map(function (row) { return { id: String(row.TEMPLATE_ID), code: String(row.CODE), name: String(row.NAME), version: String(row.VERSION), reportingLevel: String(row.REPORTING_LEVEL) }; }); }
function publicPeriods_() { return catalogCache_("REPORTING_PERIODS").map(function (row) { return { id: String(row.REPORTING_PERIOD_ID), code: String(row.CODE), name: String(row.NAME), periodType: String(row.PERIOD_TYPE), startDate: row.START_DATE, endDate: row.END_DATE, dueDate: row.DUE_DATE }; }); }
