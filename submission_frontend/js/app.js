import { fileToBase64, isGasConfigured, loadPublicConfig, submitReport, uploadOriginal } from "./api.js";
import { idempotencyKey, newUuid, sha256File } from "./crypto.js";
import { readExcelFile } from "./excel-reader.js";
import { normalizeWorkbook } from "./normalizer.js";
import { loadTemplate } from "./template-loader.js";
import { validateWorkbook } from "./validator.js";
import { clearFormError, downloadErrors, errorsToText, finishProgress, hideSystemMessage, populateSelect, renderErrors, resetProgress, selectedItem, setStep, setSubmitting, showFormError, showResult, showSystemMessage } from "./ui.js";

const config = globalThis.TCMR_CONFIG || {};
const state = { catalogs: { organizations: [], templates: [], reportingPeriods: [] }, errors: [] };
const ids = ["submit-form", "organization_id", "template_id", "reporting_period_id", "submitter_name", "submitter_phone", "submitter_email", "note", "file", "file-picker-text", "file-info", "copy-errors", "download-errors", "copy-receipt", "submit-another"];
const el = Object.fromEntries(ids.map((id) => [id.replaceAll("-", "_"), document.getElementById(id)]));

async function initialize() {
  if (!isGasConfigured()) {
    showSystemMessage("Hệ thống chưa được cấu hình địa chỉ Google Apps Script. Quản trị viên cần cập nhật GAS_WEB_APP_URL trong config.js.", "error");
    document.getElementById("submit-button").disabled = true; return;
  }
  try {
    const data = await loadPublicConfig();
    state.catalogs = {
      organizations: data.organizations || [], templates: data.templates || [], reportingPeriods: data.reportingPeriods || [],
      saveOriginalFile: Boolean(data.saveOriginalFile), maxOriginalFileBytes: Number(data.maxOriginalFileBytes || 0),
    };
    populateSelect(el.organization_id, state.catalogs.organizations, "-- Chọn đơn vị --");
    populateSelect(el.template_id, state.catalogs.templates, "-- Chọn biểu mẫu --");
    populateSelect(el.reporting_period_id, state.catalogs.reportingPeriods, "-- Chọn kỳ báo cáo --");
    hideSystemMessage();
  } catch (error) { showSystemMessage(error.message, "error"); }
}

el.file.addEventListener("change", () => {
  const file = el.file.files[0];
  el.file_picker_text.textContent = file ? file.name : "Chọn file Excel từ thiết bị";
  el.file_info.textContent = file ? `${(file.size / 1024 / 1024).toFixed(2)} MB — nhấn để chọn file khác` : "Dung lượng tối đa 10 MB";
  renderErrors([]);
});

function validateBasic(file) {
  if (!el.organization_id.value || !el.template_id.value || !el.reporting_period_id.value || !el.submitter_name.value.trim() || !el.submitter_phone.value.trim() || !file) return "Vui lòng điền đủ các trường có dấu * và chọn file Excel.";
  if (!/\.(xlsx|xlsm)$/i.test(file.name)) return "Chỉ chấp nhận file .xlsx hoặc .xlsm.";
  if (file.size > Number(config.MAX_FILE_SIZE_BYTES || 10 * 1024 * 1024)) return "File vượt quá dung lượng cho phép.";
  return "";
}

el.submit_form.addEventListener("submit", async (event) => {
  event.preventDefault(); clearFormError(); renderErrors([]);
  const file = el.file.files[0]; const basicError = validateBasic(file);
  if (basicError) { showFormError(basicError); return; }
  setSubmitting(true); resetProgress();
  try {
    setStep("read"); const workbook = await readExcelFile(file);
    setStep("identify"); const template = await loadTemplate(el.template_id.value, config.TEMPLATE_INDEX_URL);
    const organization = selectedItem(el.organization_id, state.catalogs.organizations);
    const period = selectedItem(el.reporting_period_id, state.catalogs.reportingPeriods);
    setStep("structure"); await Promise.resolve();
    setStep("data"); state.errors = validateWorkbook(workbook, template, { organization, period });
    if (state.errors.length) { renderErrors(state.errors); throw new Error("File có lỗi nên chưa được gửi lên hệ thống."); }
    setStep("normalize"); const rows = normalizeWorkbook(workbook, template, { organization, period });
    if (!rows.length) throw new Error("Không tìm thấy số liệu cần gửi theo cấu hình biểu mẫu.");
    const fileSha256 = await sha256File(file);
    const report = { organizationId: organization.id, templateId: template.templateId, templateVersion: template.version, reportingPeriodId: period.id };
    const payload = {
      action: "submit-report", requestId: newUuid(), idempotencyKey: idempotencyKey(report, fileSha256), report,
      submitter: { name: el.submitter_name.value.trim(), phone: el.submitter_phone.value.trim(), email: el.submitter_email.value.trim(), note: el.note.value.trim() },
      fileMetadata: { name: file.name, size: file.size, lastModified: file.lastModified, sha256: fileSha256 }, rows,
    };
    setStep("send"); const result = await submitReport(payload);
    let originalNote = "Hệ thống chỉ lưu dữ liệu JSON đã chuẩn hóa.";
    if (state.catalogs.saveOriginalFile && file.size <= state.catalogs.maxOriginalFileBytes) {
      try {
        await uploadOriginal({ requestId: newUuid(), submissionId: result.submissionId, fileSha256, fileName: file.name, mimeType: file.type || "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet", fileSize: file.size, fileBase64: await fileToBase64(file) });
        originalNote = "File Excel gốc đã được lưu kèm trên Google Drive.";
      } catch (uploadError) {
        originalNote = `Dữ liệu đã tiếp nhận; file gốc chưa lưu được (${uploadError.message}). Hãy cung cấp mã tiếp nhận cho quản trị viên.`;
      }
    } else if (state.catalogs.saveOriginalFile) originalNote = "Dữ liệu đã tiếp nhận; file gốc không được lưu vì vượt giới hạn upload qua Apps Script.";
    setStep("done"); finishProgress(); showResult(result.receiptCode, originalNote);
  } catch (error) { showFormError(error.message); }
  finally { setSubmitting(false); }
});

el.copy_errors.addEventListener("click", () => navigator.clipboard.writeText(errorsToText(state.errors)).then(() => showSystemMessage("Đã sao chép danh sách lỗi.")));
el.download_errors.addEventListener("click", () => downloadErrors(state.errors));
el.copy_receipt.addEventListener("click", () => navigator.clipboard.writeText(document.getElementById("receipt-code").textContent));
el.submit_another.addEventListener("click", () => { el.submit_form.reset(); el.file_picker_text.textContent = "Chọn file Excel từ thiết bị"; document.getElementById("result-card").classList.add("hidden"); el.submit_form.classList.remove("hidden"); document.getElementById("progress-panel").classList.add("hidden"); renderErrors([]); window.scrollTo({ top: 0, behavior: "smooth" }); });

initialize();
