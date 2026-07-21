let cachedIndex = null;

async function fetchJson(url) {
  const response = await fetch(url, { cache: "no-cache" });
  if (!response.ok) throw new Error(`Không tải được cấu hình biểu mẫu (${response.status}).`);
  return response.json();
}

export async function loadTemplateIndex(indexUrl) {
  if (!cachedIndex) cachedIndex = await fetchJson(indexUrl);
  return cachedIndex;
}

export async function loadTemplate(templateId, indexUrl) {
  const index = await loadTemplateIndex(indexUrl);
  const entry = (index.templates || []).find((item) => item.templateId === templateId || item.templateCode === templateId);
  if (!entry) throw new Error("Biểu mẫu này chưa có cấu hình kiểm tra trên GitHub Pages. Vui lòng liên hệ quản trị viên.");
  const url = new URL(entry.file, new URL(indexUrl, document.baseURI)).href;
  const template = await fetchJson(url);
  if (!template.templateId || !template.version) throw new Error("Cấu hình biểu mẫu thiếu templateId hoặc version.");
  return template;
}

export function resetTemplateCache() { cachedIndex = null; }
