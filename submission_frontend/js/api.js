function config() { return globalThis.TCMR_CONFIG || {}; }

export function isGasConfigured() {
  const url = String(config().GAS_WEB_APP_URL || "");
  return /^https:\/\/script\.google\.com\/macros\/s\/.+\/exec$/.test(url);
}

function actionUrl(action) {
  if (!isGasConfigured()) throw new Error("Chưa cấu hình GAS_WEB_APP_URL trong config.js.");
  const url = new URL(config().GAS_WEB_APP_URL);
  url.searchParams.set("action", action);
  return url.href;
}

async function withTimeout(url, options = {}) {
  const controller = new AbortController();
  const timeout = setTimeout(() => controller.abort(), Number(config().REQUEST_TIMEOUT_MS || 60000));
  try {
    return await fetch(url, { ...options, signal: controller.signal, redirect: "follow" });
  } catch (cause) {
    if (cause?.name === "AbortError") throw new Error("Máy chủ phản hồi quá lâu. Vui lòng thử lại.");
    throw new Error("Không kết nối được Google Apps Script Web App.", { cause });
  } finally { clearTimeout(timeout); }
}

async function parseResponse(response) {
  const body = await response.json().catch(() => null);
  if (!body) throw new Error("Máy chủ trả về dữ liệu không hợp lệ.");
  if (!body.success) {
    const err = new Error(body.error?.message || "Yêu cầu không thành công.");
    err.code = body.error?.code;
    err.details = body.error?.details || [];
    throw err;
  }
  return body.data;
}

export async function getAction(action, params = {}) {
  const url = new URL(actionUrl(action));
  Object.entries(params).forEach(([key, value]) => { if (value !== "" && value != null) url.searchParams.set(key, value); });
  return parseResponse(await withTimeout(url.href, { method: "GET", cache: "no-store" }));
}

export async function postAction(action, payload = {}) {
  const body = { ...payload, action: payload.action || action };
  return parseResponse(await withTimeout(actionUrl(action), {
    method: "POST",
    headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify(body),
  }));
}

export const loadPublicConfig = () => getAction("config");
export const submitReport = (payload) => postAction("submit-report", payload);
export const uploadOriginal = (payload) => postAction("upload-original", payload);
export const adminAction = (action, payload) => postAction(action, payload);

export function fileToBase64(file) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onload = () => resolve(String(reader.result).split(",")[1] || "");
    reader.onerror = () => reject(new Error("Không đọc được file gốc để lưu lên Drive."));
    reader.readAsDataURL(file);
  });
}
