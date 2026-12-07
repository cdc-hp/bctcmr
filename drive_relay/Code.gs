/**
 * Kho Google Drive cho app TCMR (Apps Script Web App).
 *
 * Hai việc:
 *  1. Lưu trữ cho FastAPI khi chạy STORAGE_MODE=drive: ảnh chụp toàn bộ dữ liệu
 *     (tcmr_snapshot.json) và file PDF đối soát (thư mục uploads/).
 *  2. Kênh dự phòng: khi máy chủ chính offline, trình duyệt gửi báo cáo vào
 *     thư mục pending/. Máy chủ chạy lại sẽ tự kéo về, kiểm tra và nhập vào CSDL.
 *
 * Script Properties cần đặt (Project Settings > Script properties):
 *   SERVER_TOKEN  chuỗi bí mật dài, chỉ máy chủ FastAPI biết (mọi thao tác)
 *   PUBLIC_TOKEN  chuỗi cho trình duyệt, chỉ được gửi báo cáo tạm (pending_put)
 *   FOLDER_ID     (tuỳ chọn) ID thư mục Drive dùng làm kho; bỏ trống thì tự tạo "TCMR-Data"
 *
 * Mọi request: POST, body JSON {token, action, ...}. Apps Script luôn trả HTTP 200,
 * kết quả nằm trong body: {ok: true, ...} hoặc {ok: false, error}.
 */

var SNAPSHOT_NAME = "tcmr_snapshot.json";
var MAX_PENDING_BYTES = 2 * 1024 * 1024;

function doGet() {
  return out_({ ok: true, service: "tcmr-drive-relay", time: new Date().toISOString() });
}

function doPost(e) {
  var body;
  try {
    body = JSON.parse(e.postData.contents);
  } catch (err) {
    return out_({ ok: false, error: "Body không phải JSON" });
  }
  var props = PropertiesService.getScriptProperties();
  var serverToken = props.getProperty("SERVER_TOKEN");
  var publicToken = props.getProperty("PUBLIC_TOKEN");
  var isServer = !!serverToken && body.token === serverToken;
  var isPublic = !!publicToken && body.token === publicToken;
  if (!isServer && !isPublic) return out_({ ok: false, error: "Sai token" });

  var action = body.action;
  try {
    if (action === "ping") return out_({ ok: true, role: isServer ? "server" : "public" });
    if (action === "pending_put") return out_(pendingPut_(body.payload));
    if (!isServer) return out_({ ok: false, error: "Token này chỉ được gửi báo cáo tạm" });
    switch (action) {
      case "snapshot_get": return out_(snapshotGet_());
      case "snapshot_put": return out_(withLock_(function () { return snapshotPut_(body.data); }));
      case "file_put": return out_(filePut_(body.name, body.base64, body.mime));
      case "file_get": return out_(fileGet_(body.name));
      case "pending_list": return out_(pendingList_(body.limit || 50));
      case "pending_ack": return out_(pendingAck_(body.items || []));
      default: return out_({ ok: false, error: "Action không hỗ trợ: " + action });
    }
  } catch (err) {
    return out_({ ok: false, error: String(err && err.message ? err.message : err) });
  }
}

// ---------- Thư mục ----------
function root_() {
  var id = PropertiesService.getScriptProperties().getProperty("FOLDER_ID");
  if (id) return DriveApp.getFolderById(id);
  var it = DriveApp.getRootFolder().getFoldersByName("TCMR-Data");
  var folder = it.hasNext() ? it.next() : DriveApp.getRootFolder().createFolder("TCMR-Data");
  PropertiesService.getScriptProperties().setProperty("FOLDER_ID", folder.getId());
  return folder;
}

function sub_(name) {
  var r = root_();
  var it = r.getFoldersByName(name);
  return it.hasNext() ? it.next() : r.createFolder(name);
}

function findFile_(folder, name) {
  var it = folder.getFilesByName(name);
  return it.hasNext() ? it.next() : null;
}

function safeName_(name) {
  return String(name || "").replace(/[^A-Za-z0-9._-]/g, "_").slice(0, 120);
}

// ---------- Ảnh chụp dữ liệu ----------
function snapshotGet_() {
  var f = findFile_(root_(), SNAPSHOT_NAME);
  if (!f) return { ok: true, data: null };
  return { ok: true, data: JSON.parse(f.getBlob().getDataAsString("UTF-8")), updated: f.getLastUpdated().toISOString() };
}

function snapshotPut_(data) {
  if (!data || !data.tables) return { ok: false, error: "Thiếu dữ liệu" };
  var text = JSON.stringify(data);
  var folder = root_();
  var f = findFile_(folder, SNAPSHOT_NAME);
  if (f) {
    // giữ 1 bản trước đó phòng khi ghi hỏng
    var prev = findFile_(folder, SNAPSHOT_NAME + ".prev");
    if (prev) prev.setContent(f.getBlob().getDataAsString("UTF-8")); else folder.createFile(SNAPSHOT_NAME + ".prev", f.getBlob().getDataAsString("UTF-8"), "application/json");
    f.setContent(text);
  } else {
    folder.createFile(SNAPSHOT_NAME, text, "application/json");
  }
  return { ok: true, bytes: text.length };
}

// ---------- File đính kèm ----------
function filePut_(name, base64, mime) {
  name = safeName_(name);
  if (!name || !base64) return { ok: false, error: "Thiếu tên hoặc nội dung file" };
  var folder = sub_("uploads");
  var old = findFile_(folder, name);
  if (old) old.setTrashed(true);
  var blob = Utilities.newBlob(Utilities.base64Decode(base64), mime || "application/octet-stream", name);
  var f = folder.createFile(blob);
  return { ok: true, id: f.getId() };
}

function fileGet_(name) {
  var f = findFile_(sub_("uploads"), safeName_(name));
  if (!f) return { ok: true, base64: null };
  return { ok: true, base64: Utilities.base64Encode(f.getBlob().getBytes()), mime: f.getMimeType() };
}

// ---------- Báo cáo gửi tạm khi máy chủ offline ----------
function pendingPut_(payload) {
  if (!payload || !payload.auth || !payload.period || !payload.template_id) return { ok: false, error: "Thiếu thông tin báo cáo" };
  var text = JSON.stringify(payload);
  if (text.length > MAX_PENDING_BYTES) return { ok: false, error: "Báo cáo quá lớn" };
  var id = new Date().getTime() + "_" + Utilities.getUuid().slice(0, 8);
  sub_("pending").createFile(id + ".json", text, "application/json");
  return { ok: true, id: id };
}

function pendingList_(limit) {
  var it = sub_("pending").getFiles();
  var items = [];
  while (it.hasNext() && items.length < limit) {
    var f = it.next();
    try {
      items.push({ id: f.getName().replace(/\.json$/, ""), payload: JSON.parse(f.getBlob().getDataAsString("UTF-8")) });
    } catch (err) {
      items.push({ id: f.getName().replace(/\.json$/, ""), payload: null, error: "JSON hỏng" });
    }
  }
  items.sort(function (a, b) { return a.id < b.id ? -1 : 1; });
  return { ok: true, items: items };
}

function pendingAck_(items) {
  var pending = sub_("pending");
  var done = sub_("processed");
  items.forEach(function (it) {
    var f = findFile_(pending, safeName_(it.id) + ".json");
    if (!f) return;
    f.moveTo(done);
    f.setDescription(JSON.stringify({ result: it.result, message: it.message, at: new Date().toISOString() }));
  });
  return { ok: true, count: items.length };
}

// ---------- Tiện ích ----------
function withLock_(fn) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try { return fn(); } finally { lock.releaseLock(); }
}

function out_(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}
