import clsx from "clsx";
import { Cloud, CloudOff, Database, RefreshCw } from "lucide-react";
import { useEffect, useState } from "react";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { fmtDate } from "../lib/format";
import { useToast } from "./ui";

interface Status { storage_mode: "postgres" | "drive"; relay_enabled: boolean; pending_changes: boolean; last_snapshot: string | null; last_pending_sync: string | null; last_error: string | null }

export default function StorageStatus() {
  const { user, offline: authOffline } = useAuth();
  const toast = useToast();
  const [st, setSt] = useState<Status | null>(null);
  const [offline, setOffline] = useState(authOffline);
  const [busy, setBusy] = useState(false);

  const load = () => api.get<Status>("/system/status").then((s) => { setSt(s); setOffline(false); })
    .catch((e: ApiError) => e.status === 0 && setOffline(true));
  useEffect(() => { load(); const t = setInterval(load, 30000); return () => clearInterval(t); }, []);

  const sync = async () => {
    if (user?.role !== "admin") return;
    setBusy(true);
    try { const r = await api.post<Status & { pending_processed: number }>("/system/sync"); setSt(r); toast("success", `Đã đồng bộ Google Drive, nhập ${r.pending_processed} báo cáo gửi tạm`); }
    catch (e) { toast("error", (e as Error).message); } finally { setBusy(false); }
  };

  let icon = <Database className="size-4" />, title = "PostgreSQL", sub = st?.relay_enabled ? `Sao lưu Drive ${st.last_snapshot ? fmtDate(st.last_snapshot) : "chưa chạy"}` : "Chưa bật sao lưu Drive";
  let tone = "text-brand-200";
  if (offline) { icon = <CloudOff className="size-4" />; title = "Máy chủ offline"; sub = "Báo cáo sẽ gửi tạm lên Google Drive"; tone = "text-amber-300"; }
  else if (st?.storage_mode === "drive") {
    icon = <Cloud className="size-4" />; title = "Google Drive";
    sub = !st.relay_enabled ? "Chưa cấu hình, dữ liệu chỉ ở máy chủ" : st.pending_changes ? "Đang chờ đẩy lên…" : st.last_snapshot ? `Đã lưu ${fmtDate(st.last_snapshot)}` : "Đã đồng bộ";
  }
  if (!offline && st?.last_error) tone = "text-amber-300";

  return (
    <button onClick={sync} disabled={user?.role !== "admin" || busy || offline} title={st?.last_error || (user?.role === "admin" ? "Bấm để đồng bộ Google Drive ngay" : "")}
      className="mx-3 mb-2 flex w-[calc(100%-1.5rem)] items-center gap-3 rounded-xl px-3 py-2 text-left transition enabled:hover:bg-white/5">
      <span className={clsx("grid size-8 place-items-center rounded-lg bg-white/5", tone)}>{busy ? <RefreshCw className="size-4 animate-spin" /> : icon}</span>
      <span className="min-w-0">
        <span className="block text-xs font-semibold text-white">Lưu trữ: {title}</span>
        <span className={clsx("block truncate text-[11px]", st?.last_error && !offline ? "text-amber-200/80" : "text-brand-200/60")}>{st?.last_error && !offline ? st.last_error : sub}</span>
      </span>
    </button>
  );
}
