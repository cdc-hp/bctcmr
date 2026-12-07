import clsx from "clsx";
import { Download, FileSpreadsheet, FileUp, Pencil, Plus, Sigma, Trash, TriangleAlert } from "lucide-react";
import { useRef, useState } from "react";
import { Badge, Button, Empty, Modal, PageHeader, Spinner, useToast } from "../components/ui";
import { api } from "../lib/api";
import { AGG_LABEL, fmtDate, FREQ_LABEL, TYPE_LABEL } from "../lib/format";
import type { Aggregate, DataType, Field, Template, TemplatePreview } from "../lib/types";
import { useApi } from "../lib/useApi";

type Draft = TemplatePreview & { id?: number; active?: boolean };

export default function TemplatesPage() {
  const toast = useToast();
  const { data: templates, loading, reload } = useApi<Template[]>("/templates");
  const [draft, setDraft] = useState<Draft | null>(null);
  const [uploadOpen, setUploadOpen] = useState(false);
  const [parsing, setParsing] = useState(false);
  const [saving, setSaving] = useState(false);
  const fileRef = useRef<HTMLInputElement>(null);

  const upload = async (f?: File) => {
    if (!f) return;
    setParsing(true);
    const fd = new FormData();
    fd.append("file", f);
    try {
      const p = await api.post<TemplatePreview>("/templates/preview", fd);
      setDraft(p);
      setUploadOpen(false);
    } catch (e) { toast("error", (e as Error).message); } finally { setParsing(false); if (fileRef.current) fileRef.current.value = ""; }
  };

  const save = async () => {
    if (!draft) return;
    setSaving(true);
    try {
      const body = { ...draft, active: draft.active ?? true };
      if (draft.id) await api.put(`/templates/${draft.id}`, body);
      else await api.post("/templates", body);
      toast("success", "Đã lưu mẫu báo cáo");
      setDraft(null);
      reload();
    } catch (e) { toast("error", (e as Error).message); } finally { setSaving(false); }
  };

  const remove = async (t: Template) => {
    if (!window.confirm(`Xoá mẫu "${t.name}"? Nếu đã có báo cáo, mẫu sẽ chỉ bị ngừng sử dụng.`)) return;
    const r = await api.del<{ deactivated: boolean }>(`/templates/${t.id}`);
    toast("info", r.deactivated ? "Mẫu đã có báo cáo nên được chuyển sang ngừng sử dụng" : "Đã xoá mẫu");
    reload();
  };

  const updateField = (i: number, patch: Partial<Field>) => setDraft((d) => d && { ...d, fields: d.fields.map((f, j) => (j === i ? { ...f, ...patch } : f)) });

  return (
    <>
      <PageHeader title="Mẫu báo cáo" icon={<FileSpreadsheet className="size-6" />} subtitle="Tạo mẫu từ file Excel: hệ thống tự sinh trường dữ liệu và cách tổng hợp"
        actions={<>
          <Button variant="secondary" icon={<Download className="size-4" />} onClick={() => api.download("/templates/sample", "mau_bao_cao_TCMR.xlsx")}>Tải file Excel mẫu</Button>
          <Button icon={<Plus className="size-4" />} onClick={() => setUploadOpen(true)}>Tạo mẫu từ Excel</Button>
        </>} />

      {loading ? <Spinner /> : !templates?.length ? (
        <div className="card"><Empty icon={<FileSpreadsheet />} title="Chưa có mẫu nào" text="Tải file Excel mẫu, chỉnh lại danh sách chỉ tiêu rồi tải lên để tạo mẫu báo cáo." action={<Button onClick={() => setUploadOpen(true)}>Tạo mẫu từ Excel</Button>} /></div>
      ) : (
        <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-3">
          {templates.map((t) => {
            const sums = t.fields.filter((f) => f.aggregate !== "none").length;
            const formulas = t.fields.filter((f) => f.data_type === "formula").length;
            return (
              <div key={t.id} className={clsx("card group flex flex-col p-6 transition hover:-translate-y-0.5 hover:shadow-lg", !t.active && "opacity-60")}>
                <div className="flex items-start justify-between gap-3">
                  <div className="grid size-12 place-items-center rounded-2xl bg-gradient-to-br from-emerald-50 to-brand-100 text-brand-700 ring-1 ring-brand-200/60"><FileSpreadsheet className="size-6" /></div>
                  <div className="flex gap-1 opacity-0 transition group-hover:opacity-100">
                    <button onClick={() => setDraft({ ...t, warnings: [] })} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-brand-700"><Pencil className="size-4" /></button>
                    <button onClick={() => remove(t)} className="rounded-lg p-2 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash className="size-4" /></button>
                  </div>
                </div>
                <h3 className="mt-4 font-semibold text-slate-900">{t.name}</h3>
                <div className="mt-1 flex flex-wrap gap-1.5"><Badge>{t.code}</Badge><Badge className="bg-brand-50 text-brand-700">{FREQ_LABEL[t.frequency]}</Badge>{!t.active && <Badge className="bg-rose-50 text-rose-600">Ngừng dùng</Badge>}</div>
                {t.description && <p className="mt-3 line-clamp-2 text-sm text-slate-500">{t.description}</p>}
                <div className="mt-auto grid grid-cols-3 gap-2 pt-5 text-center">
                  {[["Trường", t.fields.length], ["Tổng hợp", sums], ["Công thức", formulas]].map(([l, n]) => (
                    <div key={l} className="rounded-xl bg-slate-50 py-2"><div className="num text-lg font-bold text-slate-900">{n}</div><div className="text-[11px] text-slate-500">{l}</div></div>))}
                </div>
                <div className="mt-4 text-xs text-slate-400">{t.source_filename ? `Từ ${t.source_filename} · ` : ""}{fmtDate(t.created_at)}</div>
              </div>
            );
          })}
        </div>
      )}

      <Modal open={uploadOpen} onClose={() => setUploadOpen(false)} title="Tạo mẫu báo cáo từ Excel">
        <div onClick={() => fileRef.current?.click()} onDragOver={(e) => e.preventDefault()} onDrop={(e) => { e.preventDefault(); upload(e.dataTransfer.files[0]); }}
          className="flex cursor-pointer flex-col items-center rounded-2xl border-2 border-dashed border-slate-200 px-6 py-10 text-center transition hover:border-brand-400 hover:bg-brand-50/40">
          <input ref={fileRef} type="file" accept=".xlsx,.xlsm" hidden onChange={(e) => upload(e.target.files?.[0])} />
          <div className="mb-3 grid size-14 place-items-center rounded-2xl bg-brand-50 text-brand-600">{parsing ? <Spinner className="!py-0" /> : <FileUp className="size-7" />}</div>
          <div className="font-semibold text-slate-800">{parsing ? "Đang đọc file…" : "Kéo thả file Excel vào đây"}</div>
          <div className="mt-1 text-sm text-slate-500">hoặc bấm để chọn file .xlsx</div>
        </div>
        <div className="mt-5 rounded-xl bg-slate-50 p-4 text-sm text-slate-600">
          <b className="text-slate-800">File Excel cần có:</b> một sheet với cột <i>Tên chỉ tiêu</i> và tuỳ chọn <i>Mã trường, Nhóm, Đơn vị tính, Kiểu dữ liệu, Tổng hợp, Bắt buộc, Công thức</i>. Nếu file chỉ là biểu mẫu thường, hệ thống lấy dòng tiêu đề làm danh sách trường.
          <button className="mt-2 block font-semibold text-brand-700 hover:underline" onClick={() => api.download("/templates/sample", "mau_bao_cao_TCMR.xlsx")}>Tải file Excel mẫu để xem cấu trúc</button>
        </div>
      </Modal>

      <Modal size="xl" open={!!draft} onClose={() => setDraft(null)} title={draft?.id ? "Chỉnh sửa mẫu báo cáo" : "Xem trước & xác nhận mẫu"}
        footer={<><Button variant="secondary" onClick={() => setDraft(null)}>Huỷ</Button><Button loading={saving} onClick={save}>Lưu mẫu báo cáo</Button></>}>
        {draft && (
          <div className="space-y-5">
            {draft.warnings.length > 0 && (
              <div className="rounded-xl bg-amber-50 p-4 text-sm text-amber-800 ring-1 ring-amber-200">
                {draft.warnings.map((w, i) => <div key={i} className="flex gap-2"><TriangleAlert className="mt-0.5 size-4 shrink-0" />{w}</div>)}
              </div>)}
            <div className="grid gap-4 md:grid-cols-4">
              <div className="md:col-span-2"><label className="label">Tên mẫu</label><input className="input" value={draft.name} onChange={(e) => setDraft({ ...draft, name: e.target.value })} /></div>
              <div><label className="label">Mã mẫu</label><input className="input" value={draft.code} onChange={(e) => setDraft({ ...draft, code: e.target.value.toUpperCase() })} /></div>
              <div><label className="label">Kỳ báo cáo</label>
                <select className="input" value={draft.frequency} onChange={(e) => setDraft({ ...draft, frequency: e.target.value as Draft["frequency"] })}>
                  {Object.entries(FREQ_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
            </div>
            <div className="overflow-hidden rounded-xl ring-1 ring-slate-200">
              <div className="max-h-[52vh] overflow-auto">
                <table className="table-base">
                  <thead className="sticky top-0 z-10"><tr><th>#</th><th>Mã trường</th><th>Tên chỉ tiêu</th><th>Nhóm</th><th>ĐVT</th><th>Kiểu dữ liệu</th><th>Tổng hợp</th><th>Bắt buộc</th><th /></tr></thead>
                  <tbody>
                    {draft.fields.map((f, i) => (
                      <tr key={i} className="align-top">
                        <td className="pt-5 text-xs text-slate-400">{i + 1}</td>
                        <td className="min-w-44"><input className="input !py-1.5 font-mono text-xs" value={f.code} onChange={(e) => updateField(i, { code: e.target.value.toUpperCase() })} /></td>
                        <td className="min-w-80"><input className="input !py-1.5" value={f.label} onChange={(e) => updateField(i, { label: e.target.value })} />
                          {f.data_type === "formula" && <div className="mt-1.5 flex items-center gap-1.5"><Sigma className="size-3.5 text-brand-600" /><input className="input !py-1 font-mono text-xs" placeholder="VD: TCDD / DT_DUOI1 * 100" value={f.formula ?? ""} onChange={(e) => updateField(i, { formula: e.target.value })} /></div>}</td>
                        <td className="min-w-44"><input className="input !py-1.5" value={f.group ?? ""} onChange={(e) => updateField(i, { group: e.target.value || null })} /></td>
                        <td className="min-w-28"><input className="input !py-1.5" value={f.unit_label ?? ""} onChange={(e) => updateField(i, { unit_label: e.target.value || null })} /></td>
                        <td className="min-w-40"><select className="input !py-1.5" value={f.data_type} onChange={(e) => { const dt = e.target.value as DataType; updateField(i, { data_type: dt, aggregate: dt === "text" || dt === "formula" ? "none" : f.aggregate === "none" ? "sum" : f.aggregate }); }}>
                          {Object.entries(TYPE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
                        <td className="min-w-44"><select className="input !py-1.5" disabled={f.data_type === "text" || f.data_type === "formula"} value={f.aggregate} onChange={(e) => updateField(i, { aggregate: e.target.value as Aggregate })}>
                          {Object.entries(AGG_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></td>
                        <td className="pt-5 text-center"><input type="checkbox" className="size-4 accent-brand-600" checked={f.required} onChange={(e) => updateField(i, { required: e.target.checked })} /></td>
                        <td className="pt-3.5"><button onClick={() => setDraft({ ...draft, fields: draft.fields.filter((_, j) => j !== i) })} className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"><Trash className="size-4" /></button></td>
                      </tr>))}
                  </tbody>
                </table>
              </div>
            </div>
            <Button variant="soft" icon={<Plus className="size-4" />} onClick={() => setDraft({ ...draft, fields: [...draft.fields, { code: "", label: "", group: draft.fields.at(-1)?.group ?? null, unit_label: null, data_type: "int", aggregate: "sum", required: false, formula: null }] })}>Thêm trường</Button>
          </div>
        )}
      </Modal>
    </>
  );
}
