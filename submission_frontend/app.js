(function () {
  "use strict";

  const CONFIG = window.TCMR_CONFIG;
  const state = { target: null, config: null };

  const els = {
    banner: document.getElementById("server-banner"),
    form: document.getElementById("submit-form"),
    organization: document.getElementById("organization_id"),
    template: document.getElementById("template_id"),
    period: document.getElementById("reporting_period_id"),
    file: document.getElementById("file"),
    filePicker: document.getElementById("file-picker"),
    filePickerText: document.getElementById("file-picker-text"),
    fileInfo: document.getElementById("file-info"),
    progressWrap: document.getElementById("progress-wrap"),
    progressBar: document.getElementById("progress-bar"),
    formError: document.getElementById("form-error"),
    submitButton: document.getElementById("submit-button"),
    resultCard: document.getElementById("result-card"),
    receiptCode: document.getElementById("receipt-code"),
    submitAnother: document.getElementById("submit-another"),
  };

  function showBanner(message, kind) {
    els.banner.textContent = message;
    els.banner.className = "banner " + (kind || "warn");
    els.banner.classList.remove("hidden");
  }

  function hideBanner() {
    els.banner.classList.add("hidden");
  }

  function showFormError(message) {
    els.formError.textContent = message;
    els.formError.classList.remove("hidden");
  }

  function clearFormError() {
    els.formError.classList.add("hidden");
    els.formError.textContent = "";
  }

  function formatBytes(bytes) {
    if (bytes < 1024) return bytes + " B";
    if (bytes < 1024 * 1024) return (bytes / 1024).toFixed(1) + " KB";
    return (bytes / (1024 * 1024)).toFixed(2) + " MB";
  }

  function fetchWithTimeout(url, options, timeoutMs) {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), timeoutMs);
    return fetch(url, Object.assign({}, options, { signal: controller.signal })).finally(() =>
      clearTimeout(timer)
    );
  }

  /**
   * Xác định máy chủ đích theo mục 16 của đề bài:
   *  - health check thành công (2xx "ready" hoặc 503 "not_ready" hợp lệ) -> quyết định main/backup
   *  - timeout/lỗi kết nối -> backup
   *  - lỗi dữ liệu/xác thực bất thường khác -> KHÔNG tự động chuyển, báo lỗi rõ ràng
   */
  async function decideTargetServer() {
    try {
      const resp = await fetchWithTimeout(
        CONFIG.MAIN_API_BASE_URL + "/health/ready",
        { method: "GET" },
        CONFIG.HEALTH_CHECK_TIMEOUT_MS
      );
      if (resp.status === 200) return "main";
      if (resp.status === 503) return "backup"; // main tự báo "chưa sẵn sàng"
      return "unknown"; // vd 401/403/422/500 bất thường từ 1 endpoint lẽ ra công khai
    } catch (err) {
      return "backup"; // timeout hoặc lỗi kết nối
    }
  }

  async function loadConfigFor(target) {
    if (target === "main") {
      const resp = await fetch(CONFIG.MAIN_API_BASE_URL + "/submission/config");
      if (!resp.ok) throw new Error("Không tải được danh mục từ máy chủ chính");
      return resp.json();
    }
    const resp = await fetch(CONFIG.RELAY_BASE_URL + "?action=config");
    if (!resp.ok) throw new Error("Không tải được danh mục từ máy chủ dự phòng");
    return resp.json();
  }

  function populateSelect(selectEl, items, placeholder) {
    selectEl.innerHTML = "";
    const emptyOption = document.createElement("option");
    emptyOption.value = "";
    emptyOption.textContent = placeholder;
    selectEl.appendChild(emptyOption);
    items.forEach((item) => {
      const opt = document.createElement("option");
      opt.value = item.id;
      opt.textContent = item.name + (item.code ? " (" + item.code + ")" : "");
      selectEl.appendChild(opt);
    });
  }

  async function init() {
    const target = await decideTargetServer();
    state.target = target;

    if (target === "backup") {
      showBanner(
        "Hệ thống chính hiện chưa hoạt động. Báo cáo sẽ được lưu trên máy chủ dự phòng và tự động chuyển về hệ thống chính.",
        "warn"
      );
    } else if (target === "unknown") {
      showBanner("Không thể xác định trạng thái hệ thống lúc này. Vui lòng thử tải lại trang sau ít phút.", "error");
      els.submitButton.disabled = true;
      return;
    } else {
      hideBanner();
    }

    try {
      const config = await loadConfigFor(target);
      state.config = config;
      populateSelect(els.organization, config.organizations, "-- Chọn đơn vị --");
      populateSelect(els.template, config.templates, "-- Chọn biểu mẫu --");
      populateSelect(els.period, config.reporting_periods, "-- Chọn kỳ báo cáo --");
    } catch (err) {
      showFormError(err.message);
      els.submitButton.disabled = true;
    }
  }

  els.filePicker.addEventListener("click", () => els.file.click());
  els.file.addEventListener("change", () => {
    const f = els.file.files[0];
    if (f) {
      els.filePickerText.textContent = "Đã chọn file khác (nhấn để đổi)";
      els.fileInfo.textContent = f.name + " — " + formatBytes(f.size);
    }
  });

  function idempotencyKeyFor(orgId, templateId, periodId) {
    const storageKey = "tcmr_idem:" + orgId + ":" + templateId + ":" + periodId;
    let key = sessionStorage.getItem(storageKey);
    if (!key) {
      key = (crypto.randomUUID && crypto.randomUUID()) || String(Date.now()) + Math.random();
      sessionStorage.setItem(storageKey, key);
    }
    return key;
  }

  function clearIdempotencyKeyFor(orgId, templateId, periodId) {
    sessionStorage.removeItem("tcmr_idem:" + orgId + ":" + templateId + ":" + periodId);
  }

  function readFileAsBase64(file) {
    return new Promise((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => {
        const result = reader.result; // "data:<mime>;base64,AAAA..."
        resolve(result.substring(result.indexOf(",") + 1));
      };
      reader.onerror = () => reject(new Error("Không đọc được file"));
      reader.readAsDataURL(file);
    });
  }

  function submitToMain(fields, idemKey) {
    return new Promise((resolve, reject) => {
      const formData = new FormData();
      Object.entries(fields).forEach(([key, value]) => {
        if (key !== "file") formData.append(key, value == null ? "" : value);
      });
      formData.append("file", fields.file);

      const xhr = new XMLHttpRequest();
      xhr.open("POST", CONFIG.MAIN_API_BASE_URL + "/submission/upload");
      xhr.setRequestHeader("Idempotency-Key", idemKey);
      wireProgressAndResult(xhr, resolve, reject);
      xhr.send(formData);
    });
  }

  async function submitToBackup(fields, idemKey) {
    const fileBase64 = await readFileAsBase64(fields.file);
    return new Promise((resolve, reject) => {
      const xhr = new XMLHttpRequest();
      xhr.open("POST", CONFIG.RELAY_BASE_URL + "?action=upload");
      // Cố ý dùng text/plain (không phải application/json): Google Apps
      // Script Web App không xử lý CORS preflight (OPTIONS) cho custom
      // content-type, nên phải dùng content-type "đơn giản" để trình duyệt
      // không gửi preflight — GAS vẫn đọc được JSON qua e.postData.contents
      // bất kể content-type khai báo. Xem backup_server_gas/README.md.
      xhr.setRequestHeader("Content-Type", "text/plain;charset=utf-8");
      wireProgressAndResult(xhr, resolve, reject, /* isBackup */ true);
      xhr.send(
        JSON.stringify({
          organization_id: fields.organization_id,
          template_id: fields.template_id,
          reporting_period_id: fields.reporting_period_id,
          submitter_name: fields.submitter_name,
          submitter_phone: fields.submitter_phone,
          submitter_email: fields.submitter_email || null,
          note: fields.note || null,
          idempotency_key: idemKey,
          original_filename: fields.file.name,
          file_base64: fileBase64,
          file_size: fields.file.size,
        })
      );
    });
  }

  function wireProgressAndResult(xhr, resolve, reject, isBackup) {
    xhr.upload.onprogress = (evt) => {
      if (!evt.lengthComputable) return;
      els.progressWrap.style.display = "block";
      els.progressBar.style.width = Math.round((evt.loaded / evt.total) * 100) + "%";
    };
    xhr.onload = () => {
      let body = {};
      try {
        body = JSON.parse(xhr.responseText || "{}");
      } catch (err) {
        // ignore parse error, xử lý ở dưới bằng status code
      }
      const ok = isBackup ? xhr.status < 500 && !body.error : xhr.status >= 200 && xhr.status < 300;
      if (ok) {
        resolve(body);
      } else {
        reject(new Error(body.detail || body.error || "Nộp báo cáo thất bại (mã lỗi " + xhr.status + ")"));
      }
    };
    xhr.onerror = () => reject(new Error("Lỗi kết nối khi gửi báo cáo"));
  }

  els.form.addEventListener("submit", async (event) => {
    event.preventDefault();
    clearFormError();

    const fields = {
      organization_id: els.organization.value,
      template_id: els.template.value,
      reporting_period_id: els.period.value,
      submitter_name: document.getElementById("submitter_name").value.trim(),
      submitter_phone: document.getElementById("submitter_phone").value.trim(),
      submitter_email: document.getElementById("submitter_email").value.trim(),
      note: document.getElementById("note").value.trim(),
      file: els.file.files[0],
    };

    if (!fields.organization_id || !fields.template_id || !fields.reporting_period_id || !fields.file) {
      showFormError("Vui lòng điền đầy đủ thông tin và chọn file trước khi nộp.");
      return;
    }

    const idemKey = idempotencyKeyFor(fields.organization_id, fields.template_id, fields.reporting_period_id);
    els.submitButton.disabled = true;
    els.submitButton.textContent = "Đang nộp...";

    try {
      const result =
        state.target === "main" ? await submitToMain(fields, idemKey) : await submitToBackup(fields, idemKey);

      clearIdempotencyKeyFor(fields.organization_id, fields.template_id, fields.reporting_period_id);
      els.form.classList.add("hidden");
      hideBanner();
      els.resultCard.classList.remove("hidden");
      els.receiptCode.textContent = result.receipt_code;
    } catch (err) {
      showFormError(err.message);
    } finally {
      els.submitButton.disabled = false;
      els.submitButton.textContent = "Nộp báo cáo";
      els.progressWrap.style.display = "none";
      els.progressBar.style.width = "0%";
    }
  });

  els.submitAnother.addEventListener("click", () => {
    els.form.reset();
    els.fileInfo.textContent = "";
    els.filePickerText.textContent = "Nhấn để chọn file từ máy";
    els.resultCard.classList.add("hidden");
    els.form.classList.remove("hidden");
    init();
  });

  init();
})();
