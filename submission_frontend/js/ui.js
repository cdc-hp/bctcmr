import { csvSafe } from "./normalizer.js";

const byId = (id) => document.getElementById(id);

export function showSystemMessage(message, kind = "info") {
  const el = byId("system-message"); el.textContent = message; el.className = `notice ${kind === "error" ? "error" : ""}`;
}
export function hideSystemMessage() { byId("system-message").classList.add("hidden"); }
export function showFormError(message) { const el = byId("form-error"); el.textContent = message; el.classList.remove("hidden"); }
export function clearFormError() { const el = byId("form-error"); el.textContent = ""; el.classList.add("hidden"); }

export function populateSelect(element, items, placeholder) {
  element.replaceChildren(new Option(placeholder, ""));
  (items || []).forEach((item) => element.add(new Option(`${item.name}${item.code ? ` (${item.code})` : ""}`, item.id)));
}

export function selectedItem(element, items) { return (items || []).find((item) => String(item.id) === element.value); }

export function resetProgress() {
  byId("progress-panel").classList.remove("hidden");
  document.querySelectorAll("#progress-steps li").forEach((item) => item.className = "");
}
export function setStep(step) {
  const steps = [...document.querySelectorAll("#progress-steps li")];
  const index = steps.findIndex((item) => item.dataset.step === step);
  steps.forEach((item, itemIndex) => item.className = itemIndex < index ? "done" : itemIndex === index ? "active" : "");
}
export function finishProgress() { document.querySelectorAll("#progress-steps li").forEach((item) => item.className = "done"); }

function errorLine(item) {
  return [item.type, item.sheet, item.cell, item.row ?? "", item.column ?? "", item.currentValue, item.rule, item.guidance];
}

export function errorsToCsv(errors) {
  const rows = [["Loại lỗi", "Sheet", "Ô", "Dòng", "Cột", "Giá trị hiện tại", "Quy tắc", "Hướng dẫn"], ...errors.map(errorLine)];
  return "\uFEFF" + rows.map((row) => row.map((value) => `"${csvSafe(value).replaceAll('"', '""')}"`).join(",")).join("\r\n");
}

export function errorsToText(errors) {
  return errors.map((item, index) => `${index + 1}. [${item.type}] ${item.sheet}!${item.cell}: ${item.rule} — ${item.guidance}`).join("\n");
}

export function renderErrors(errors) {
  const panel = byId("error-panel"); const tbody = byId("error-rows"); tbody.replaceChildren();
  errors.forEach((item) => {
    const row = document.createElement("tr");
    const values = [item.type, `${item.sheet || "—"}${item.cell ? `!${item.cell}` : ""}`, item.currentValue || "(rỗng)", `${item.rule} ${item.guidance}`];
    values.forEach((value) => { const cell = document.createElement("td"); cell.textContent = value; row.appendChild(cell); });
    tbody.appendChild(row);
  });
  byId("error-count").textContent = String(errors.length);
  byId("error-summary").textContent = `Phát hiện ${errors.length} lỗi. Hãy sửa file rồi chọn lại trước khi nộp.`;
  panel.classList.toggle("hidden", errors.length === 0);
}

export function downloadErrors(errors) {
  const url = URL.createObjectURL(new Blob([errorsToCsv(errors)], { type: "text/csv;charset=utf-8" }));
  const link = document.createElement("a"); link.href = url; link.download = `loi-bao-cao-${new Date().toISOString().slice(0, 10)}.csv`; link.click(); URL.revokeObjectURL(url);
}

export function showResult(receiptCode, originalNote = "") {
  byId("submit-form").classList.add("hidden"); byId("result-card").classList.remove("hidden");
  byId("receipt-code").textContent = receiptCode; byId("original-upload-note").textContent = originalNote;
}

export function setSubmitting(value) {
  const button = byId("submit-button"); button.disabled = value; button.textContent = value ? "Đang xử lý…" : "Kiểm tra và nộp báo cáo";
}
