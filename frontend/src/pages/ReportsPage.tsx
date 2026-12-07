import { ClipboardList, Funnel, Plus } from "lucide-react";
import { useEffect, useMemo, useState } from "react";
import { Link, useNavigate, useSearchParams } from "react-router-dom";
import PeriodPicker from "../components/PeriodPicker";
import { Button, Empty, Modal, PageHeader, Select, Spinner, StatusBadge } from "../components/ui";
import { useAuth } from "../lib/auth";
import { defaultPeriod, fmtDate, periodLabel, STATUS_LABEL } from "../lib/format";
import type { Report, Template, Unit } from "../lib/types";
import { useApi } from "../lib/useApi";

export default function ReportsPage() {
  const { user } = useAuth();
  const nav = useNavigate();
  const [sp, setSp] = useSearchParams();
  const { data: templates } = useApi<Template[]>("/templates");
  const { data: units } = useApi<Unit[]>("/units");
  const tid = sp.get("template_id") || "";
  const status = sp.get("status") || "";
  const unitId = sp.get("unit_id") || "";
  const period = sp.get("period") || "";
  const q = new URLSearchParams(Object.entries({ template_id: tid, status, unit_id: unitId, period }).filter(([, v]) => v));
  const { data: reports, loading } = useApi<Report[]>(`/reports?${q}`);
  const tmap = useMemo(() => Object.fromEntries((templates ?? []).map((t) => [t.id, t])), [templates]);
  const set = (k: string, v: string) => { const n = new URLSearchParams(sp); v ? n.set(k, v) : n.delete(k); setSp(n); };

  const [open, setOpen] = useState(false);
  const [newT, setNewT] = useState<number>(0);
  const [newP, setNewP] = useState("");
  const [newU, setNewU] = useState<number>(0);
  useEffect(() => { if (templates?.length && !newT) { setNewT(templates[0].id); setNewP(defaultPeriod(templates[0].frequency)); } }, [templates, newT]);
  const stations = units?.filter((u) => u.level === "TRAM" && u.active) ?? [];
  const isTram = user?.role === "tram";

  return (
    <>
      <PageHeader title="Báo cáo" icon={<ClipboardList className="size-6" />}
        subtitle={isTram ? `Báo cáo của ${user?.unit?.name}` : "Báo cáo các Trạm Y tế gửi lên CDC"}
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setOpen(true)}>{isTram ? "Nhập báo cáo" : "Nhập hộ Trạm"}</Button>} />

      <div className="card mb-5 flex flex-wrap items-center gap-3 p-4">
        <Funnel className="ml-1 size-4 text-slate-400" />
        <Select value={tid} onChange={(v) => set("template_id", v)} className="w-auto"><option value="">Tất cả mẫu</option>{templates?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select>
        {!isTram && <Select value={unitId} onChange={(v) => set("unit_id", v)} className="w-auto"><option value="">Tất cả Trạm</option>{stations.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select>}
        <Select value={status} onChange={(v) => set("status", v)} className="w-auto"><option value="">Mọi trạng thái</option>{(["draft", "submitted", "approved", "returned"] as const).map((s) => <option key={s} value={s}>{STATUS_LABEL[s]}</option>)}</Select>
        <input className="input w-auto" placeholder="Kỳ (vd 2026-11)" value={period} onChange={(e) => set("period", e.target.value)} />
      </div>

      <div className="card overflow-hidden">
        {loading ? <Spinner /> : !reports?.length ? <Empty icon={<ClipboardList />} title="Không có báo cáo phù hợp" text="Thử bỏ bớt bộ lọc hoặc nhập báo cáo mới." /> : (
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr><th>Kỳ báo cáo</th>{!isTram && <th>Trạm Y tế</th>}<th>Mẫu</th><th>Trạng thái</th><th>Ngày nộp</th><th>Cập nhật</th><th /></tr></thead>
              <tbody>{reports.map((r) => (
                <tr key={r.id} className="cursor-pointer hover:bg-slate-50/70" onClick={() => nav(`/reports/${r.template_id}/${r.period}${isTram ? "" : `?unit=${r.unit_id}`}`)}>
                  <td className="font-semibold text-slate-900">{periodLabel(r.period)}</td>
                  {!isTram && <td>{r.unit.name}</td>}
                  <td className="text-slate-500">{tmap[r.template_id]?.name}</td>
                  <td><StatusBadge status={r.status} /></td>
                  <td className="text-slate-500">{fmtDate(r.submitted_at)}</td>
                  <td className="text-slate-500">{fmtDate(r.updated_at)}</td>
                  <td className="text-right"><Link onClick={(e) => e.stopPropagation()} to={`/reports/${r.template_id}/${r.period}${isTram ? "" : `?unit=${r.unit_id}`}`} className="text-sm font-semibold text-brand-700 hover:underline">{!isTram && r.status === "submitted" ? "Duyệt" : "Mở"}</Link></td>
                </tr>))}</tbody>
            </table>
          </div>
        )}
      </div>

      <Modal open={open} onClose={() => setOpen(false)} title={isTram ? "Nhập báo cáo" : "Nhập báo cáo hộ Trạm"}
        footer={<><Button variant="secondary" onClick={() => setOpen(false)}>Huỷ</Button>
          <Button disabled={!newT || !newP || (!isTram && !newU)} onClick={() => nav(`/reports/${newT}/${newP}${isTram ? "" : `?unit=${newU}`}`)}>Tiếp tục</Button></>}>
        <div className="space-y-4">
          <div><label className="label">Mẫu báo cáo</label>
            <Select value={newT} onChange={(v) => { setNewT(+v); setNewP(defaultPeriod(tmap[+v].frequency)); }}>{templates?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}</Select></div>
          {newT > 0 && tmap[newT] && <div><label className="label">Kỳ báo cáo</label><PeriodPicker frequency={tmap[newT].frequency} value={newP} onChange={setNewP} /></div>}
          {!isTram && <div><label className="label">Trạm Y tế</label><Select value={newU} onChange={(v) => setNewU(+v)}><option value={0}>Chọn Trạm…</option>{stations.map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</Select></div>}
        </div>
      </Modal>
    </>
  );
}
