function appError_(code, message, details) {
  var error = new Error(message);
  error.appCode = code;
  error.details = details || [];
  return error;
}

function response_(success, data, error, requestId) {
  var body = { success: Boolean(success), data: success ? (data || {}) : null, error: success ? null : error, requestId: requestId || uuid_() };
  return ContentService.createTextOutput(JSON.stringify(body)).setMimeType(ContentService.MimeType.JSON);
}

function ok_(data, requestId) { return response_(true, data, null, requestId); }
function fail_(error, requestId) {
  var code = error && error.appCode ? error.appCode : "INTERNAL_ERROR";
  var message = code === "INTERNAL_ERROR" ? "Hệ thống chưa xử lý được yêu cầu." : error.message;
  console.error(JSON.stringify({ requestId: requestId, code: code, message: error && error.message, stack: error && error.stack }));
  return response_(false, null, { code: code, message: message, details: error && error.details ? error.details : [] }, requestId);
}
