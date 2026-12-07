import clsx from "clsx";
import { CircleCheck, FileText, FileUp, History, ScanSearch, TriangleAlert } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import PeriodPicker from "../components/PeriodPicker";
import { Button, Empty, PageHeader, ProgressRing, Select, StatusBadge, useToast } from "../components/ui";
import { api, tokenStore } from "../lib/api";
import { useAuth } from "../lib/auth";
import { defaultPeriod, fmt, fmtDate, periodLabel, REC_LABEL } from "../lib/format";
import type { Reconciliation, RecStatus, Template, Unit } from "../lib/types";
import { useApi } from "../lib/useApi";

export default function ReconcilePage() {
  const { user } = useAuth();
  const toast = useToast();
  const isTram = user?.role === "tram";
  const { data: templates } = useApi<Template[]>("/templates");
  const { data: units } = useApi<Unit[]>(isTram ? null : "/units");
  const { data: history, reload } = useApi<Reconciliation[]>("/reconcile");
  const [tid, setTid] = useState(0);
  const [period, setPeriod] = useState("");
  const [target, setTarget] = useState(0); // 0 = tổng hợp CDC
  const [file, setFile] = useState<File | null>(null);
  const [drag, setDrag] = useState(false);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<Reconciliation | null>(null);
  const [filter, setFilter] = useState<RecStatus | "all">("all");
  const inputRef = useRef<HTMLInputElement>(null);
  useEffect(() => { if (templates?.length && !tid) { setTid(templates[0].id); setPeriod(defaultPeriod(templates[0].frequency)); } }, [templates, tid]);
  const t = templates?.find((x) => x.id === tid);

  const run = async () => {
    if (!file) return;
    setBusy(true);
    const fd = new FormData();
    fd.append("file", file);
    fd.append("template_id", String(tid));
    fd.append("period", period);
    if (target) fd.append("unit_id", String(target));
    try {
      const r = await api.post<Reconciliation>("/reconcile", fd);
      setResult(r);
      setFilter(r.summary.lech ? "lech" : "all");
      reload();
      toast(r.summary.lech ? "info" : "success", r.summary.lech ? `Phát hiện ${r.summary.lech} chỉ tiêu lệch số liệu` : "Đối soát xong");
    } catch (e) { toast("error", (e as Error).message); } finally { setBusy(false); }
  };

  const openPdf = async (id: number) => {
    const res = await fetch(`/api/reconcile/${id}/file`, { headers: { Authorization: `Bearer ${tokenStore.get()}` } });
    if (!res.ok) return toast("error", "Không mở được file");
    window.open(URL.createObjectURL(await res.blob()), "_blank");
  };

  const rows = result?.results.filter((r) => filter === "all" || r.status === filter) ?? [];
  const pick = (f: File | undefined) => {
    if (!f) return;
    if (!f.name.toLowerCase().endsWith(".pdf")) return toast("error", "Chỉ nhận file PDF");
    setFile(f);
  };

  return (
    <>
      <PageHeader title="Đối soát số liệu PDF" icon={<ScanSearch className="size-6" />}
        subtitle="Tải file PDF báo cáo (bản đã ký, bản gửi cấp trên…) để so với số liệu đang có trên hệ thống" />

      <div className="grid gap-6 xl:grid-cols-[380px_1fr]">
        <div className="space-y-6">
          <div className="card space-y-4 p-6">
            <div
              onDragOver={(e) => { e.preventDefault(); setDrag(true); }} onDragLeave={() => setDrag(false)}
              onDrop={(e) => { e.preventDefault(); setDrag(false); pick(e.dataTransfer.files[0]); }}
              onClick={() => inputRef.current?.click()}
              className={clsx("flex cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed px-4 py-8 text-center transition",
                drag ? "border-brand-500 bg-brand-50" : file ? "border-brand-300 bg-brand-50/50" : "border-slate-200 hover:border-brand-300 hover:bg-slate-50")}>
              <input ref={inputRef} type="file" accept="application/pdf" hidden onChange={(e) => pick(e.target.files?.[0])} />
              <div className="mb-3 grid size-12 place-items-center rounded-2xl bg-white text-brand-600 shadow-sm ring-1 ring-slate-200">{file ? <FileText className="size-6" /> : <FileUp className="size-6" />}</div>
              {file ? <><div className="max-w-full truncate font-semibold text-slate-800">{file.name}</div><div className="text-xs text-slate-500">{(file.size / 1024).toFixed(0)} KB · bấm để đổi file</div></>
                : <><div className="font-semibold text-slate-800">Kéo thả file PDF vào đây</div><div className="text-xs text-slate-500">hoặc bấm để chọn · PDF dạng chữ, tối đa 20MB</div></>}
            </div>
            <div><label className="label">Mẫu báo cáo</label>
              <Select value={tid} onChange={(v) => { const n = templates!.find((x) => x.id === +v)!; setTid(n.id); setPeriod(defaultPeriod(n.frequency)); }}>
                {templates?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></div>
            <div><label className="label">Kỳ báo cáo</label>{t && <PeriodPicker frequency={t.frequency} value={period} onChange={setPeriod} />}</div>
            {!isTram && <div><label className="label">So với số liệu của</label>
              <Select value={target} onChange={(v) => setTarget(+v)}>
                <option value={0}>Tổng hợp CDC (tất cả Trạm)</option>
                {units?.filter((u) => u.level === "TRAM").map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}
              </Select></div>}
            <Button className="w-full py-3" loading={busy} disabled={!file || !period} icon={<ScanSearch className="size-4" />} onClick={run}>Đối soát ngay</Button>
          </div>

          <div className="card overflow-hidden">
            <div className="flex items-center gap-2 border-b border-slate-100 px-5 py-3.5 font-semibold text-slate-900"><History className="size-4 text-slate-400" />Lịch sử đối soát</div>
            <ul className="max-h-96 divide-y divide-slate-100 overflow-y-auto">
              {history?.length ? history.map((h) => (
                <li key={h.id}>
                  <button onClick={() => { setResult(h); setFilter("all"); }} className={clsx("w-full px-5 py-3 text-left transition hover:bg-slate-50", result?.id === h.id && "bg-brand-50/60")}>
                    <div className="flex items-center justify-between gap-2"><span className="truncate text-sm font-medium text-slate-800">{h.filename}</span>
                      {h.summary.lech ? <span className="shrink-0 rounded-full bg-rose-50 px-2 py-0.5 text-xs font-semibold text-rose-700">{h.summary.lech} lệch</span> : <span className="shrink-0 rounded-full bg-emerald-50 px-2 py-0.5 text-xs font-semibold text-emerald-700">Khớp</span>}</div>
                    <div className="mt-0.5 text-xs text-slate-500">{periodLabel(h.period)} · {h.unit?.name ?? "Tổng hợp CDC"} · {fmtDate(h.created_at)}</div>
                  </button>
                </li>)) : <li className="px-5 py-6 text-center text-sm text-slate-400">Chưa có lần đối soát nào</li>}
            </ul>
          </div>
        </div>

        <div className="min-w-0">
          {!result ? (
            <div className="card"><Empty icon={<ScanSearch />} title="Chưa có kết quả" text="Chọn file PDF, mẫu và kỳ báo cáo rồi bấm Đối soát. Hệ thống sẽ tìm từng chỉ tiêu trong PDF theo tên hoặc mã và so với số trên hệ thống." /></div>
          ) : (
            <div className="space-y-5 animate-fade-up">
              <div className="card flex flex-wrap items-center gap-6 p-6">
                <ProgressRing value={result.summary.match_rate} label="khớp" />
                <div className="min-w-0 flex-1">
                  <div className="text-sm text-slate-500">{periodLabel(result.period)} · so với {result.unit?.name ?? "Tổng hợp CDC"}</div>
                  <div className="mt-1 flex items-center gap-2 text-xl font-bold text-slate-900">
                    {result.summary.lech ? <><TriangleAlert className="size-5 text-rose-500" />{result.summary.lech} chỉ tiêu lệch số liệu</> : <><CircleCheck className="size-5 text-emerald-500" />Số liệu khớp</>}
                  </div>
                  <div className="mt-1 text-sm text-slate-500">Đọc được {result.summary.rows_extracted} dòng số liệu trong file <button className="font-medium text-brand-700 hover:underline" onClick={() => openPdf(result.id)}>{result.filename}</button></div>
                </div>
                <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
                  {(["khop", "lech", "khong_tim_thay", "khong_co_du_lieu"] as const).map((s) => (
                    <div key={s} className="rounded-xl bg-slate-50 px-4 py-2.5 text-center ring-1 ring-slate-100">
                      <div className={clsx("num text-xl font-bold", s === "khop" ? "text-emerald-600" : s === "lech" ? "text-rose-600" : s === "khong_tim_thay" ? "text-amber-600" : "text-slate-500")}>{result.summary[s]}</div>
                      <div className="text-[11px] text-slate-500">{REC_LABEL[s]}</div>
                    </div>))}
                </div>
              </div>

              <div className="card overflow-hidden">
                <div className="flex flex-wrap gap-1 border-b border-slate-100 p-2">
                  {(["all", "lech", "khop", "khong_tim_thay", "khong_co_du_lieu"] as const).map((f) => (
                    <button key={f} onClick={() => setFilter(f)} className={clsx("rounded-lg px-3 py-1.5 text-sm font-medium transition", filter === f ? "bg-brand-600 text-white" : "text-slate-600 hover:bg-slate-100")}>
                      {f === "all" ? `Tất cả (${result.summary.total})` : `${REC_LABEL[f]} (${result.summary[f]})`}</button>))}
                </div>
                <div className="overflow-x-auto">
                  <table className="table-base">
                    <thead><tr><th>Chỉ tiêu</th><th className="text-right">Trên hệ thống</th><th className="text-right">Trong PDF</th><th className="text-right">Chênh lệch</th><th>Kết quả</th><th>Vị trí trong PDF</th></tr></thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.code} className={clsx(r.status === "lech" && "bg-rose-50/60")}>
                          <td><div className="font-medium text-slate-800">{r.label}</div><div className="text-xs text-slate-400">{r.code}</div></td>
                          <td className="num text-right font-semibold">{fmt(r.expected)}</td>
                          <td className={clsx("num text-right font-semibold", r.status === "lech" && "text-rose-700")}>{fmt(r.found)}</td>
                          <td className={clsx("num text-right font-bold", r.diff ? "text-rose-600" : "text-slate-400")}>{r.diff ? (r.diff > 0 ? "+" : "") + fmt(r.diff) : r.diff === 0 ? "0" : "—"}</td>
                          <td><StatusBadge status={r.status} /></td>
                          <td className="max-w-80 text-xs text-slate-500">{r.pdf_raw ? <><span className="font-medium text-slate-600">Trang {r.page}:</span> <span className="line-clamp-2" title={r.pdf_raw}>{r.pdf_raw}</span></> : "—"}</td>
                        </tr>))}
                    </tbody>
                  </table>
                  {!rows.length && <div className="py-10 text-center text-sm text-slate-400">Không có chỉ tiêu nào ở mục này</div>}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </>
  );
}
