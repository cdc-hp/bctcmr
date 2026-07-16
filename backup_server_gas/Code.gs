/**
 * Điểm vào Web App — Google Apps Script chỉ hỗ trợ đúng 2 hàm toàn cục này
 * (doGet/doPost), dispatch qua tham số `action` — xem docs/05-api-contract.md
 * mục 5.2 và docs/01-architecture.md mục 1.3.
 *
 * Deploy: Deploy > New deployment > Web app > Execute as "Me", Who has
 * access "Anyone" (để trang nộp công khai gọi được `upload`/`config`/`health`
 * mà không cần đăng nhập Google) — xem README.md để biết đầy đủ các bước.
 */

// Các action làm thay đổi dữ liệu (không phải chỉ đọc) cần khoá để 2 lần gọi
// đồng thời (vd 2 vòng đồng bộ chồng nhau) không cùng sửa 1 dòng Sheet.
const MUTATING_ACTIONS_ = ["upload", "lock-batch", "ack", "release", "mark-failed"];

function doGet(e) {
  return withErrorHandling_(function () {
    const params = (e && e.parameter) || {};
    const action = params.action;

    switch (action) {
      case "health":
        return handleHealth_();
      case "config":
        return handleConfig_();
      case "pending":
        return withLock_(function () { return handlePending_(params.token); });
      case "download":
        return withLock_(function () { return handleDownload_(params.relay_id, params.token); });
      default:
        return jsonOutput_({ error: "unknown_action" }, 400);
    }
  });
}

function doPost(e) {
  return withErrorHandling_(function () {
    const params = (e && e.parameter) || {};
    const action = params.action;
    const body = JSON.parse((e && e.postData && e.postData.contents) || "{}");

    if (MUTATING_ACTIONS_.indexOf(action) === -1) {
      return jsonOutput_({ error: "unknown_action" }, 400);
    }

    return withLock_(function () {
      switch (action) {
        case "upload":
          return handleUpload_(body);
        case "lock-batch":
          return handleLockBatch_(body);
        case "ack":
          return handleAck_(body);
        case "release":
          return handleRelease_(body);
        case "mark-failed":
          return handleMarkFailed_(body);
      }
    });
  });
}

function withLock_(fn) {
  const lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    return fn();
  } finally {
    lock.releaseLock();
  }
}

function withErrorHandling_(fn) {
  try {
    return fn();
  } catch (err) {
    if (err instanceof RelayAuthError_) {
      return jsonOutput_({ error: "invalid_token" }, 401);
    }
    return jsonOutput_({ error: String(err && err.message ? err.message : err) }, 500);
  }
}
