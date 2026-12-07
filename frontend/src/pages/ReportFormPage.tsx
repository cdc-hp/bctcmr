import clsx from "clsx";
import { ArrowLeft, CircleCheck, CloudUpload, Lock, Save, Send, Sigma, TriangleAlert, Undo2 } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useParams, useSearchParams } from "react-router-dom";
import { Button, Modal, Select, Spinner, StatusBadge, useToast } from "../components/ui";
import { api, ApiError } from "../lib/api";
import { useAuth } from "../lib/auth";
import { evalFormula, toNumber } from "../lib/formula";
import { canSendOffline, offlineSent, sendViaDrive } from "../lib/offline";
import { AGG_LABEL, fmt, fmtDate, groupFields, periodLabel } from "../lib/format";
import type { Report, Template, Unit } from "../lib/types";
import { useApi } from "../lib/useApi";

export default function ReportFormPage() {
  const { templateId, period } = useParams();
  const [sp, setSp] = useSearchParams();
  const { user } = useAuth();
  const toast = useToast();
  const nav = useNavigate();
  const isTram = user?.role === "tram";
  const unitId = isTram ? user?.unit_id : Number(sp.get("unit")) || null;

  const { data: template } = useApi<Template>(`/templates/${templateId}`);
  const { data: units } = useApi<Unit[]>(isTram ? null : "/units");
  const listPath = unitId ? `/reports?template_id=${templateId}&period=${period}${isTram ? "" : `&unit_id=${unitId}`}` : null;
  const { data: found, loading, reload, offline } = useApi<Report[]>(listPath);
  const report = found?.[0] ?? null;
  const [sentTick, setSentTick] = useState(0);
  const pendingDrive = useMemo(() => {
    const s = templateId && period ? offlineSent(+templateId, period, isTram ? null : unitId) : undefined;
    return s && (!report || new Date(report.updated_at) < new Date(s.at)) ? s : undefined;
  }, [templateId, period, unitId, report, sentTick]);

  const [values, setValues] = useState<Record<string, string>>({});
  const [note, setNote] = useState("");
  const [errors, setErrors] = useState<Record<string, string>>({});
  const [busy, setBusy] = useState<"" | "save" | "submit" | "review">("");
  const [returnOpen, setReturnOpen] = useState(false);
  const [returnNote, setReturnNote] = useState("");

  useEffect(() => {
    const v: Record<string, string> = {};
    Object.entries(pendingDrive?.values ?? report?.values ?? {}).forEach(([k, x]) => (v[k] = x == null ? "" : String(x).replace(".", ",")));
    setValues(v);
    setNote(pendingDrive?.note ?? report?.note ?? "");
    setErrors({});
  }, [report]);

  const computed = useMemo(() => {
    const nums: Record<string, unknown> = {};
    template?.fields.forEach((f) => (nums[f.code] = f.data_type === "text" ? values[f.code] : toNumber(values[f.code])));
    template?.fields.filter((f) => f.data_type === "formula").forEach((f) => (nums[f.code] = evalFormula(f.formula || "", nums)));
    return nums;
  }, [values, template]);

  if (!template || (unitId && loading && !found)) return <Spinner />;
  const locked = isTram && !!report && (report.status === "submitted" || report.status === "approved");
  const unitName = isTram ? user?.unit?.name : units?.find((u) => u.id === unitId)?.name;
  const inputFields = template.fields.filter((f) => f.data_type !== "formula");
  const filled = inputFields.filter((f) => (values[f.code] ?? "") !== "").length;
  const pct = Math.round((filled / Math.max(inputFields.length, 1)) * 100);

  const save = async (submit: boolean) => {
    setBusy(submit ? "submit" : "save");
    setErrors({});
    try {
      await api.post<Report>(`/reports${submit ? "?submit=true" : ""}`, { template_id: template.id, period, values, note, unit_id: unitId });
      toast("success", submit ? "Đã nộp báo cáo lên CDC" : "Đã lưu nháp");
      reload();
    } catch (e) {
      const err = e as ApiError;
      if (err.status === 0) return saveOffline(submit);
      if (err.errors) { setErrors(err.errors); toast("error", `${err.message}: ${Object.keys(err.errors).length} ô cần kiểm tra`); }
      else toast("error", err.message);
    } finally { setBusy(""); }
  };

  const saveOffline = async (submit: boolean) => {
    if (!canSendOffline()) { toast("error", "Không kết nối được máy chủ và chưa bật kênh dự phòng Google Drive"); return; }
    setBusy(submit ? "submit" : "save");
    try {
      await sendViaDrive({ template_id: template!.id, template_code: template!.code, unit_id: isTram ? null : unitId, period: period!, values, note, submit });
      setSentTick((x) => x + 1);
      toast("success", "Máy chủ đang offline. Báo cáo đã lưu tạm lên Google Drive, sẽ tự chuyển về khi máy chủ chạy lại.");
    } catch (e) { toast("error", (e as Error).message); } finally { setBusy(""); }
  };

  const review = async (action: "approve" | "return") => {
    if (!report) return;
    setBusy("review");
    try {
      await api.post(`/reports/${report.id}/review`, { action, note: action === "return" ? returnNote : null });
      toast("success", action === "approve" ? "Đã duyệt báo cáo" : "Đã trả lại báo cáo cho Trạm");
      setReturnOpen(false);
      reload();
    } catch (e) { toast("error", (e as Error).message); } finally { setBusy(""); }
  };

  return (
    <div className="pb-28">
      <button onClick={() => nav(-1)} className="mb-4 inline-flex items-center gap-1.5 text-sm font-medium text-slate-500 hover:text-brand-700"><ArrowLeft className="size-4" />Quay lại</button>
      <div className="card mb-6 overflow-hidden">
        <div className="flex flex-wrap items-center justify-between gap-4 bg-gradient-to-r from-brand-50 via-white to-white p-6">
          <div>
            <div className="text-sm font-medium text-brand-700">{template.name}</div>
            <h1 className="mt-1 text-2xl font-bold tracking-tight text-slate-900">{periodLabel(period!)} · {unitName ?? "Chọn Trạm"}</h1>
            <div className="mt-2 flex items-center gap-3 text-sm text-slate-500">
              {report ? <StatusBadge status={report.status} /> : <span className="text-slate-400">Chưa có số liệu</span>}
              {report?.submitted_at && <span>Nộp lúc {fmtDate(report.submitted_at)}</span>}
            </div>
          </div>
          {!isTram && (
            <div className="w-72"><label className="label">Trạm Y tế</label>
              <Select value={unitId ?? 0} onChange={(v) => setSp({ unit: v })}><option value={0}>Chọn Trạm…</option>
                {units?.filter((u) => u.level === "TRAM").map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></div>
          )}
          {unitId && <div className="w-48"><div className="mb-1.5 flex justify-between text-xs font-medium text-slate-500"><span>Đã nhập</span><span className="num">{filled}/{inputFields.length}</span></div>
            <div className="h-2 overflow-hidden rounded-full bg-slate-100"><div className="h-full rounded-full bg-brand-500 transition-all" style={{ width: `${pct}%` }} /></div></div>}
        </div>
        {report?.review_note && (
          <div className={clsx("flex items-start gap-3 border-t px-6 py-3 text-sm", report.status === "returned" ? "border-amber-100 bg-amber-50 text-amber-800" : "border-slate-100 bg-slate-50 text-slate-600")}>
            <TriangleAlert className="mt-0.5 size-4 shrink-0" /><div><b>Ý kiến CDC:</b> {report.review_note}</div>
          </div>
        )}
        {(offline || pendingDrive) && (
          <div className="flex items-start gap-3 border-t border-sky-100 bg-sky-50 px-6 py-3 text-sm text-sky-800">
            <CloudUpload className="mt-0.5 size-4 shrink-0" />
            <div>{pendingDrive ? <>Bản {pendingDrive.submit ? "nộp" : "nháp"} gửi qua <b>Google Drive</b> lúc {fmtDate(pendingDrive.at)} đang chờ máy chủ nhập về.</> : null}
              {offline && <> Máy chủ đang offline, đang hiển thị dữ liệu lưu trên máy. Bấm Lưu/Nộp sẽ gửi tạm lên Google Drive.</>}</div>
          </div>
        )}
        {locked && <div className="flex items-center gap-2 border-t border-slate-100 bg-slate-50 px-6 py-3 text-sm text-slate-600"><Lock className="size-4" />Báo cáo đã nộp nên đang khoá. Liên hệ CDC nếu cần trả lại để sửa.</div>}
      </div>

      {!unitId ? <div className="card p-10 text-center text-slate-500">Chọn Trạm Y tế để xem hoặc nhập số liệu.</div> : (
        <div className="space-y-6">
          {groupFields(template.fields).map((g, gi) => (
            <section key={gi} className="card p-6">
              {g.name && <h2 className="mb-5 flex items-center gap-2 font-semibold text-slate-900"><span className="h-5 w-1 rounded-full bg-brand-500" />{g.name}</h2>}
              <div className="grid gap-x-6 gap-y-5 md:grid-cols-2 xl:grid-cols-3">
                {g.fields.map((f) => {
                  const err = errors[f.code];
                  if (f.data_type === "formula") {
                    const v = computed[f.code];
                    return (
                      <div key={f.code}>
                        <label className="label flex items-center gap-1.5"><Sigma className="size-3.5 text-brand-500" />{f.label}</label>
                        <div className="flex items-center justify-between rounded-xl bg-brand-50 px-3.5 py-2.5 ring-1 ring-brand-100">
                          <span className="num text-lg font-bold text-brand-800">{v == null ? "—" : fmt(v)}{v != null && f.unit_label === "%" ? "%" : ""}</span>
                          <span className="text-xs text-brand-600/70">{f.formula}</span>
                        </div>
                      </div>
                    );
                  }
                  return (
                    <div key={f.code}>
                      <label className="label">{f.label}{f.required && <span className="text-rose-500"> *</span>}</label>
                      {f.data_type === "text" ? (
                        <textarea rows={2} disabled={locked} className={clsx("input", err && "!border-rose-400")} value={values[f.code] ?? ""} onChange={(e) => setValues({ ...values, [f.code]: e.target.value })} />
                      ) : (
                        <div className="relative">
                          <input inputMode={f.data_type === "int" ? "numeric" : "decimal"} disabled={locked}
                            className={clsx("input num pr-16 text-right text-base font-semibold", err && "!border-rose-400 !ring-rose-100")}
                            value={values[f.code] ?? ""} placeholder="0" onChange={(e) => setValues({ ...values, [f.code]: e.target.value })} />
                          {f.unit_label && <span className="pointer-events-none absolute top-1/2 right-3.5 -translate-y-1/2 text-xs text-slate-400">{f.unit_label}</span>}
                        </div>
                      )}
                      <div className="mt-1 flex justify-between text-[11px]">
                        <span className="text-rose-600">{err}</span>
                        <span className="text-slate-400">{f.code} · {AGG_LABEL[f.aggregate]}</span>
                      </div>
                    </div>
                  );
                })}
              </div>
            </section>
          ))}
          <section className="card p-6">
            <label className="label">Ghi chú gửi CDC</label>
            <textarea rows={3} disabled={locked} className="input" value={note} onChange={(e) => setNote(e.target.value)} placeholder="Giải trình số liệu bất thường, khó khăn…" />
          </section>
        </div>
      )}

      {unitId && (
        <div className="fixed right-0 bottom-0 left-0 z-20 border-t border-slate-200 bg-white/85 backdrop-blur lg:left-72">
          <div className="mx-auto flex max-w-[1400px] flex-wrap items-center justify-end gap-2 px-4 py-3 sm:px-8">
            <Link to="/reports" className="mr-auto text-sm text-slate-500 hover:text-slate-700">Danh sách báo cáo</Link>
            {!isTram && report && (report.status === "submitted" || report.status === "approved") && (<>
              <Button variant="secondary" icon={<Undo2 className="size-4" />} onClick={() => setReturnOpen(true)}>Trả lại</Button>
              {report.status === "submitted" && <Button variant="soft" loading={busy === "review"} icon={<CircleCheck className="size-4" />} onClick={() => review("approve")}>Duyệt</Button>}
            </>)}
            {!locked && <>
              <Button variant="secondary" loading={busy === "save"} icon={<Save className="size-4" />} onClick={() => save(false)}>{!isTram && report && ["submitted", "approved"].includes(report.status) ? "Lưu chỉnh sửa" : "Lưu nháp"}</Button>
              {(isTram || !report || !["submitted", "approved"].includes(report.status)) && <Button loading={busy === "submit"} icon={<Send className="size-4" />} onClick={() => save(true)}>Nộp báo cáo</Button>}
            </>}
          </div>
        </div>
      )}

      <Modal open={returnOpen} onClose={() => setReturnOpen(false)} title="Trả lại báo cáo cho Trạm"
        footer={<><Button variant="secondary" onClick={() => setReturnOpen(false)}>Huỷ</Button><Button variant="danger" loading={busy === "review"} disabled={!returnNote.trim()} onClick={() => review("return")}>Trả lại</Button></>}>
        <label className="label">Lý do / nội dung cần sửa</label>
        <textarea rows={4} className="input" value={returnNote} onChange={(e) => setReturnNote(e.target.value)} placeholder="Ví dụ: Số tiêm BCG lớn hơn số trẻ đẻ, đề nghị kiểm tra lại." autoFocus />
      </Modal>
    </div>
  );
}
