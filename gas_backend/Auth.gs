function passwordHash_(password, salt) {
  var value = String(salt) + "|" + String(password);
  for (var index = 0; index < TCMR.LIMITS.PASSWORD_ITERATIONS; index += 1) value = bytesToHex_(Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, value + "|" + salt + "|" + index, Utilities.Charset.UTF_8));
  return value;
}

function secureEquals_(left, right) {
  left = String(left || ""); right = String(right || ""); var result = left.length ^ right.length;
  for (var index = 0; index < Math.max(left.length, right.length); index += 1) result |= left.charCodeAt(index % (left.length || 1)) ^ right.charCodeAt(index % (right.length || 1));
  return result === 0;
}

function createAdminUser(username, password, displayName, role) {
  username = cleanText_(username, 80).toLowerCase(); role = role || TCMR.ROLES.ADMIN;
  if (!/^[a-z0-9._-]{3,80}$/.test(username)) throw appError_("INVALID_USERNAME", "Tên đăng nhập không hợp lệ.");
  if (String(password || "").length < 12) throw appError_("WEAK_PASSWORD", "Mật khẩu phải có ít nhất 12 ký tự.");
  if (!TCMR.ROLES[role]) throw appError_("INVALID_ROLE", "Vai trò không hợp lệ.");
  var existing = findBy_("USERS", "USERNAME", username); var salt = uuid_() + uuid_(); var now = nowIso_();
  var record = { USER_ID: existing ? existing.USER_ID : uuid_(), USERNAME: username, DISPLAY_NAME: cleanText_(displayName || username, 120), ROLE: role, PASSWORD_SALT: salt, PASSWORD_HASH: passwordHash_(password, salt), ACTIVE: true, CREATED_AT: existing ? existing.CREATED_AT : now, UPDATED_AT: now, LAST_LOGIN_AT: existing ? existing.LAST_LOGIN_AT : "" };
  if (existing) updateRecord_("USERS", existing._row, record); else appendRecords_("USERS", [record]);
  return { userId: record.USER_ID, username: username, role: role };
}

function createAdminUserFromScriptProperty(username, displayName, role) {
  var properties = PropertiesService.getScriptProperties();
  var password = properties.getProperty("BOOTSTRAP_ADMIN_PASSWORD");
  if (!password) throw appError_("BOOTSTRAP_PASSWORD_MISSING", "Hãy tạo Script Property BOOTSTRAP_ADMIN_PASSWORD trước khi chạy hàm này.");
  try {
    return createAdminUser(username, password, displayName, role || TCMR.ROLES.ADMIN);
  } finally {
    properties.deleteProperty("BOOTSTRAP_ADMIN_PASSWORD");
  }
}

function login_(payload, requestId) {
  var username = cleanText_(payload.username, 80).toLowerCase(); var cache = CacheService.getScriptCache(); var rateKey = "LOGIN_FAIL_" + username;
  var failures = Number(cache.get(rateKey) || 0); if (failures >= 8) throw appError_("LOGIN_RATE_LIMIT", "Đăng nhập sai quá nhiều lần. Vui lòng thử lại sau.");
  var user = findBy_("USERS", "USERNAME", username);
  if (!user || !truthy_(user.ACTIVE) || !secureEquals_(passwordHash_(String(payload.password || ""), user.PASSWORD_SALT), user.PASSWORD_HASH)) {
    cache.put(rateKey, String(failures + 1), 600); audit_(requestId, username || "UNKNOWN", "LOGIN", "USER", user ? user.USER_ID : "", "FAILED", {}); throw appError_("LOGIN_FAILED", "Tên đăng nhập hoặc mật khẩu không đúng.");
  }
  cache.remove(rateKey); var token = (uuid_() + uuid_()).replace(/-/g, ""); var now = new Date(); var settings = getSystemConfig_(); var hours = Number(settings.SESSION_HOURS || TCMR.LIMITS.SESSION_HOURS);
  appendRecords_("SESSIONS", [{ SESSION_ID: uuid_(), USER_ID: user.USER_ID, TOKEN_HASH: sha256Bytes_(Utilities.newBlob(token).getBytes()), CREATED_AT: now.toISOString(), EXPIRES_AT: new Date(now.getTime() + hours * 3600000).toISOString(), REVOKED_AT: "", LAST_SEEN_AT: now.toISOString() }]);
  updateRecord_("USERS", user._row, { LAST_LOGIN_AT: now.toISOString(), UPDATED_AT: now.toISOString() }); audit_(requestId, user.USERNAME, "LOGIN", "USER", user.USER_ID, "SUCCESS", {});
  return { sessionToken: token, expiresAt: new Date(now.getTime() + hours * 3600000).toISOString(), user: publicUser_(user) };
}

function requireSession_(token, allowedRoles) {
  if (!token) throw appError_("SESSION_INVALID", "Thiếu phiên đăng nhập.");
  var session = findBy_("SESSIONS", "TOKEN_HASH", sha256Bytes_(Utilities.newBlob(String(token)).getBytes()));
  if (!session || session.REVOKED_AT) throw appError_("SESSION_INVALID", "Phiên đăng nhập không hợp lệ.");
  if (new Date(session.EXPIRES_AT).getTime() <= Date.now()) throw appError_("SESSION_EXPIRED", "Phiên đăng nhập đã hết hạn.");
  var user = findBy_("USERS", "USER_ID", session.USER_ID);
  if (!user || !truthy_(user.ACTIVE)) throw appError_("SESSION_INVALID", "Tài khoản không còn hoạt động.");
  if (allowedRoles && allowedRoles.indexOf(String(user.ROLE)) < 0) throw appError_("FORBIDDEN", "Tài khoản không có quyền thực hiện thao tác này.");
  updateRecord_("SESSIONS", session._row, { LAST_SEEN_AT: nowIso_() }); return { session: session, user: user };
}

function logout_(payload, requestId) {
  var auth = requireSession_(payload.sessionToken); updateRecord_("SESSIONS", auth.session._row, { REVOKED_AT: nowIso_(), LAST_SEEN_AT: nowIso_() }); audit_(requestId, auth.user.USERNAME, "LOGOUT", "USER", auth.user.USER_ID, "SUCCESS", {}); return { loggedOut: true };
}

function publicUser_(user) { return { userId: user.USER_ID, username: user.USERNAME, displayName: user.DISPLAY_NAME, role: user.ROLE }; }
