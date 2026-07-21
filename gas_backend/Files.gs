function bytesToHex_(bytes) { return bytes.map(function (value) { return (value & 255).toString(16).padStart(2, "0"); }).join(""); }
function sha256Bytes_(bytes) { return bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, bytes)); }
function safeFileName_(value) { return cleanText_(value, 180).replace(/[\\/:*?"<>|\u0000-\u001f]/g, "_").replace(/^\.+/, "") || "bao-cao.xlsx"; }

function childFolder_(parent, name) {
  var iterator = parent.getFoldersByName(name); return iterator.hasNext() ? iterator.next() : parent.createFolder(name);
}

function uploadOriginal_(payload, requestId) {
  var settings = getSystemConfig_();
  if (!truthy_(settings.SAVE_ORIGINAL_FILE)) throw appError_("ORIGINAL_UPLOAD_DISABLED", "Hệ thống không bật lưu file Excel gốc.");
  var submission = findBy_("SUBMISSIONS", "SUBMISSION_ID", cleanText_(payload.submissionId, 80));
  if (!submission) throw appError_("SUBMISSION_NOT_FOUND", "Không tìm thấy hồ sơ đã tiếp nhận.");
  if (submission.DRIVE_FILE_ID) return { submissionId: submission.SUBMISSION_ID, driveFileId: submission.DRIVE_FILE_ID, duplicate: true };
  if (String(submission.FILE_SHA256).toLowerCase() !== String(payload.fileSha256 || "").toLowerCase()) throw appError_("SHA256_MISMATCH", "Mã SHA-256 không khớp hồ sơ.");
  var bytes;
  try { bytes = Utilities.base64Decode(payload.fileBase64 || ""); } catch (error) { throw appError_("INVALID_BASE64", "Dữ liệu file gốc không hợp lệ."); }
  var maxBytes = Number(settings.MAX_ORIGINAL_FILE_BYTES || TCMR.LIMITS.MAX_ORIGINAL_BYTES);
  if (!bytes.length || bytes.length > maxBytes) throw appError_("ORIGINAL_FILE_TOO_LARGE", "File gốc vượt giới hạn lưu trữ.");
  if (sha256Bytes_(bytes) !== String(payload.fileSha256).toLowerCase()) throw appError_("SHA256_MISMATCH", "Nội dung file gốc không khớp SHA-256.");
  if (!settings.ORIGINAL_FILE_FOLDER_ID) throw appError_("DRIVE_NOT_CONFIGURED", "Chưa cấu hình thư mục Drive lưu file gốc.");
  var root = DriveApp.getFolderById(settings.ORIGINAL_FILE_FOLDER_ID);
  var periodFolder = childFolder_(root, safeFileName_(String(submission.REPORTING_PERIOD_ID)));
  var organizationFolder = childFolder_(periodFolder, safeFileName_(String(submission.ORGANIZATION_ID)));
  var file = organizationFolder.createFile(Utilities.newBlob(bytes, payload.mimeType || "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", safeFileName_(payload.fileName)));
  updateRecord_("SUBMISSIONS", submission._row, { DRIVE_FILE_ID: file.getId(), UPDATED_AT: nowIso_() });
  audit_(requestId, "PUBLIC", "UPLOAD_ORIGINAL", "SUBMISSION", submission.SUBMISSION_ID, "SUCCESS", { size: bytes.length, driveFileId: file.getId() });
  return { submissionId: submission.SUBMISSION_ID, driveFileId: file.getId(), duplicate: false };
}
