import { adminAction, isGasConfigured } from "../js/api.js";

const $ = (id) => document.getElementById(id);
const state = { token: sessionStorage.getItem("tcmr-admin-token") || "", user: null, catalogs: {}, submissions: [], detailId: "" };

function message(text, type = "") { const element = $("message"); element.textContent = text; element.className = `notice${type ? ` ${type}` : ""}`; element.classList.toggle("hidden", !text); }
function safe(value) { return String(value ?? "").replace(/[&<>"']/g, (char) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" }[char])); }
function formatTime(value) { const date = new Date(value); return Number.isNaN(date.valueOf()) ? String(value || "") : date.toLocaleString("vi-VN"); }
function currentFilters() { return { reportingPeriodId: $("filter-period").value, templateId: $("filter-template").value, organizationId: $("filter-organization").value, status: $("filter-status").value }; }
function authenticated(action, payload = {}) { return adminAction(action, { ...payload, sessionToken: state.token }); }
function csvCell(value) { let text = String(value ?? ""); if (/^[=+\-@]/.test(text)) text = `'${text}`; return `"${text.replaceAll('"', '""')}"`; }

function fillSelect(id, values, label) {
  const select = $(id); const selected = select.value;
  select.innerHTML = `<option value="">Tất cả</option>` + (values || []).map((item) => `<option value="${safe(item.id)}">${safe(item[label] || item.name || item.code)}</option>`).join("");
  select.value = selected;
}

function renderStats(progress = {}) {
  const items = [["Đơn vị phải nộp", progress.expected || 0], ["Đã nộp", progress.submitted || 0], ["Chưa nộp", progress.missing || 0], ["Tỷ lệ hoàn thành", `${Number(progress.completionRate || 0).toLocaleString("vi-VN")}%`]];
  $("stats").innerHTML = items.map(([label, value]) => `<article class="stat-card"><span>${safe(label)}</span><strong>${safe(value)}</strong></article>`).join("");
}

function renderSubmissions() {
  $("submission-count").textContent = `${state.submissions.length} hồ sơ trong phạm vi lọc`;
  $("submission-rows").innerHTML = state.submissions.length ? state.submissions.map((item) => `<tr><td><strong>${safe(item.receiptCode)}</strong><br><small>v${safe(item.version)}</small></td><td>${safe(item.organizationName || item.organizationId)}</td><td>${safe(item.reportingPeriodName || item.reportingPeriodId)}</td><td>${safe(item.templateName || item.templateId)}</td><td>${safe(item.submitterName)}<br><small>${safe(item.submitterPhone)}</small></td><td>${safe(formatTime(item.submittedAt))}</td><td><span class="status ${safe(item.status)}">${safe(item.status)}</span></td><td><button class="link-button" type="button" data-detail="${safe(item.submissionId)}">Xem</button></td></tr>`).join("") : `<tr><td class="empty" colspan="8">Chưa có hồ sơ phù hợp.</td></tr>`;
}

async function refresh() {
  message("");
  try {
    const filters = currentFilters();
    const [progress, result] = await Promise.all([authenticated("progress", filters), authenticated("submissions", { ...filters, limit: 500 })]);
    renderStats(progress); state.submissions = result.items || []; renderSubmissions();
  } catch (error) { handleAuthError(error); }
}

function handleAuthError(error) {
  if (["SESSION_INVALID", "SESSION_EXPIRED"].includes(error.code)) { state.token = ""; sessionStorage.removeItem("tcmr-admin-token"); showLogin(); }
  message(error.message, "error");
}

function showLogin() { $("login-view").classList.remove("hidden"); $("dashboard-view").classList.add("hidden"); }
function showDashboard() { $("login-view").classList.add("hidden"); $("dashboard-view").classList.remove("hidden"); $("session-label").textContent = `${state.user?.displayName || state.user?.username || "Người dùng"} · ${state.user?.role || ""}`; }

async function loadDashboard() {
  const config = await authenticated("admin-config"); state.user = config.user; state.catalogs = config;
  $("status-form").classList.toggle("hidden", !["ADMIN", "REVIEWER"].includes(state.user?.role));
  fillSelect("filter-period", config.reportingPeriods, "name"); fillSelect("filter-template", config.templates, "name"); fillSelect("filter-organization", config.organizations, "name");
  showDashboard(); await refresh();
}

$("login-form").addEventListener("submit", async (event) => {
  event.preventDefault(); message("");
  try {
    const result = await adminAction("login", { username: $("username").value.trim(), password: $("password").value });
    state.token = result.sessionToken; state.user = result.user; sessionStorage.setItem("tcmr-admin-token", state.token); $("password").value = ""; await loadDashboard();
  } catch (error) { message(error.message, "error"); }
});

$("logout").addEventListener("click", async () => { try { await authenticated("logout"); } catch (_) { /* phiên có thể đã hết hạn */ } state.token = ""; state.user = null; sessionStorage.removeItem("tcmr-admin-token"); showLogin(); });
$("refresh").addEventListener("click", refresh);
[$("filter-period"), $("filter-template"), $("filter-organization"), $("filter-status")].forEach((element) => element.addEventListener("change", refresh));

$("submission-rows").addEventListener("click", async (event) => {
  const id = event.target.dataset.detail; if (!id) return;
  try {
    const detail = await authenticated("submission-detail", { submissionId: id }); state.detailId = id;
    $("detail-title").textContent = detail.submission.receiptCode;
    const s = detail.submission; const fields = [["Đơn vị", s.organizationName || s.organizationId], ["Kỳ báo cáo", s.reportingPeriodName || s.reportingPeriodId], ["Biểu mẫu", s.templateName || s.templateId], ["Người nộp", s.submitterName], ["Điện thoại", s.submitterPhone], ["Thời gian", formatTime(s.submittedAt)]];
    const history = (detail.history || []).map((item) => `<tr><td>${safe(formatTime(item.changedAt))}</td><td>${safe(item.fromStatus)} → ${safe(item.toStatus)}</td><td>${safe(item.changedBy)}</td><td>${safe(item.note)}</td></tr>`).join("");
    const rows = (detail.rows || []).slice(0, 300).map((item) => `<tr><td>${safe(item.indicatorCode)}</td><td>${safe(item.rowCode)}</td><td>${safe(item.columnCode)}</td><td>${safe(item.value)}</td></tr>`).join("");
    $("detail-content").innerHTML = `<div class="detail-grid">${fields.map(([label, value]) => `<div class="detail-item"><span>${safe(label)}</span><strong>${safe(value)}</strong></div>`).join("")}</div><section class="detail-section"><h3>Lịch sử xử lý</h3><div class="table-wrap"><table><thead><tr><th>Thời gian</th><th>Thay đổi</th><th>Người thực hiện</th><th>Ghi chú</th></tr></thead><tbody>${history || '<tr><td colspan="4">Chưa có lịch sử.</td></tr>'}</tbody></table></div><h3>Dữ liệu chuẩn hóa</h3><div class="table-wrap"><table><thead><tr><th>Chỉ tiêu</th><th>Dòng</th><th>Cột</th><th>Giá trị</th></tr></thead><tbody>${rows || '<tr><td colspan="4">Không có dữ liệu.</td></tr>'}</tbody></table></div></section>`;
    $("detail-status").value = s.status; $("status-note").value = ""; $("detail-dialog").showModal();
  } catch (error) { handleAuthError(error); }
});

$("status-form").addEventListener("submit", async (event) => {
  event.preventDefault();
  try { await authenticated("update-status", { submissionId: state.detailId, status: $("detail-status").value, note: $("status-note").value.trim() }); $("detail-dialog").close(); await refresh(); message("Đã cập nhật trạng thái hồ sơ."); } catch (error) { handleAuthError(error); }
});

$("export-csv").addEventListener("click", () => {
  const headers = ["Mã tiếp nhận", "Đơn vị", "Kỳ báo cáo", "Biểu mẫu", "Người nộp", "Điện thoại", "Thời gian", "Trạng thái"];
  const lines = [headers, ...state.submissions.map((item) => [item.receiptCode, item.organizationName || item.organizationId, item.reportingPeriodName || item.reportingPeriodId, item.templateName || item.templateId, item.submitterName, item.submitterPhone, item.submittedAt, item.status])].map((row) => row.map(csvCell).join(","));
  const url = URL.createObjectURL(new Blob(["\ufeff" + lines.join("\r\n")], { type: "text/csv;charset=utf-8" })); const link = document.createElement("a"); link.href = url; link.download = `bctcmr-submissions-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(url);
});

if (!isGasConfigured()) { message("Chưa cấu hình GAS_WEB_APP_URL trong config.js.", "error"); showLogin(); }
else if (state.token) loadDashboard().catch(handleAuthError);
else showLogin();
