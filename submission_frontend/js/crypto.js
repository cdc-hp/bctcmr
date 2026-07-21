export function newUuid() {
  if (globalThis.crypto?.randomUUID) return globalThis.crypto.randomUUID();
  return "xxxxxxxx-xxxx-4xxx-yxxx-xxxxxxxxxxxx".replace(/[xy]/g, (char) => {
    const value = Math.floor(Math.random() * 16);
    return (char === "x" ? value : (value & 0x3) | 0x8).toString(16);
  });
}

export async function sha256File(file) {
  if (!globalThis.crypto?.subtle) throw new Error("Trình duyệt không hỗ trợ Web Crypto SHA-256.");
  const digest = await globalThis.crypto.subtle.digest("SHA-256", await file.arrayBuffer());
  return Array.from(new Uint8Array(digest), (byte) => byte.toString(16).padStart(2, "0")).join("");
}

export function idempotencyKey(report, fileSha256) {
  const key = `tcmr:idempotency:${report.organizationId}:${report.templateId}:${report.reportingPeriodId}:${fileSha256}`;
  let value = sessionStorage.getItem(key);
  if (!value) {
    value = newUuid();
    sessionStorage.setItem(key, value);
  }
  return value;
}
