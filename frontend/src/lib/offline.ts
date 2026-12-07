import { api, tokenStore } from "./api";

export interface PublicConfig { storage_mode: "postgres" | "drive"; offline_relay_url: string | null; offline_relay_token: string | null }
const CONFIG_KEY = "tcmr_public_config";
const SENT_KEY = "tcmr_offline_sent";

export async function refreshConfig() {
  try {
    const c = await api.get<PublicConfig>("/config");
    localStorage.setItem(CONFIG_KEY, JSON.stringify(c));
  } catch { /* offline: giữ cấu hình cũ */ }
}

export function getConfig(): PublicConfig | null {
  const raw = localStorage.getItem(CONFIG_KEY);
  return raw ? JSON.parse(raw) : null;
}

export const canSendOffline = () => !!getConfig()?.offline_relay_url;

export interface OfflineReport { template_id: number; template_code: string; unit_id: number | null; period: string; values: Record<string, unknown>; note: string; submit: boolean }

/** Gửi báo cáo thẳng lên Google Drive (Apps Script) khi máy chủ không phản hồi. */
export async function sendViaDrive(report: OfflineReport) {
  const c = getConfig();
  if (!c?.offline_relay_url || !c.offline_relay_token) throw new Error("Chưa cấu hình kênh dự phòng Google Drive");
  const payload = { ...report, auth: tokenStore.get(), client_time: new Date().toISOString() };
  // text/plain để không phát sinh preflight CORS với Apps Script
  const res = await fetch(c.offline_relay_url, { method: "POST", headers: { "Content-Type": "text/plain;charset=utf-8" },
    body: JSON.stringify({ token: c.offline_relay_token, action: "pending_put", payload }) });
  const data = await res.json();
  if (!data.ok) throw new Error(data.error || "Google Drive từ chối báo cáo");
  const sent = JSON.parse(localStorage.getItem(SENT_KEY) || "{}");
  sent[`${report.template_id}|${report.period}|${report.unit_id ?? ""}`] = { at: payload.client_time, submit: report.submit, values: report.values, note: report.note };
  localStorage.setItem(SENT_KEY, JSON.stringify(sent));
  return data.id as string;
}

export function offlineSent(templateId: number, period: string, unitId: number | null) {
  const sent = JSON.parse(localStorage.getItem(SENT_KEY) || "{}");
  return sent[`${templateId}|${period}|${unitId ?? ""}`] as { at: string; submit: boolean; values: Record<string, unknown>; note: string } | undefined;
}
