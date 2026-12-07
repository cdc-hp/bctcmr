import clsx from "clsx";
import { Download, Sigma, TriangleAlert } from "lucide-react";
import { Fragment, useEffect, useState } from "react";
import { Link } from "react-router-dom";
import PeriodPicker from "../components/PeriodPicker";
import { Button, PageHeader, ProgressRing, Select, Spinner, StatusBadge, useToast } from "../components/ui";
import { api } from "../lib/api";
import { AGG_LABEL, defaultPeriod, fmt, groupFields, periodLabel } from "../lib/format";
import type { Aggregate_, Template } from "../lib/types";
import { useApi } from "../lib/useApi";

export default function AggregatePage() {
  const toast = useToast();
  const { data: templates } = useApi<Template[]>("/templates");
  const [tid, setTid] = useState(0);
  const [period, setPeriod] = useState("");
  const [include, setInclude] = useState<"submitted" | "approved">("submitted");
  const [showUnits, setShowUnits] = useState(true);
  const [exporting, setExporting] = useState(false);
  useEffect(() => { if (templates?.length && !tid) { setTid(templates[0].id); setPeriod(defaultPeriod(templates[0].frequency)); } }, [templates, tid]);
  const t = templates?.find((x) => x.id === tid);
  const { data, loading } = useApi<Aggregate_>(tid && period ? `/aggregate?template_id=${tid}&period=${period}&include=${include}` : null);
  const included = data?.units.filter((u) => u.included) ?? [];
  const notIncluded = data?.units.filter((u) => !u.included) ?? [];

  const doExport = async () => {
    setExporting(true);
    try { await api.download(`/aggregate/export?template_id=${tid}&period=${period}&include=${include}`, `tong_hop_${t?.code}_${period}.xlsx`); }
    catch (e) { toast("error", (e as Error).message); } finally { setExporting(false); }
  };

  return (
    <>
      <PageHeader title="Tổng hợp báo cáo CDC" icon={<Sigma className="size-6" />} subtitle="Gộp số liệu các Trạm Y tế theo cách tổng hợp đã khai báo trong mẫu"
        actions={<Button icon={<Download className="size-4" />} loading={exporting} disabled={!data?.included_units} onClick={doExport}>Xuất Excel báo cáo CDC</Button>} />

      <div className="card mb-6 grid gap-4 p-5 md:grid-cols-[2fr_1.3fr_1.3fr]">
        <div><label className="label">Mẫu báo cáo</label>
          <Select value={tid} onChange={(v) => { const n = templates!.find((x) => x.id === +v)!; setTid(n.id); setPeriod(defaultPeriod(n.frequency)); }}>
            {templates?.map((x) => <option key={x.id} value={x.id}>{x.name}</option>)}</Select></div>
        <div><label className="label">Kỳ báo cáo</label>{t && <PeriodPicker frequency={t.frequency} value={period} onChange={setPeriod} />}</div>
        <div><label className="label">Lấy số liệu từ</label>
          <div className="flex rounded-xl bg-slate-100 p-1">
            {(["submitted", "approved"] as const).map((k) => (
              <button key={k} onClick={() => setInclude(k)} className={clsx("flex-1 rounded-lg px-3 py-1.5 text-sm font-medium transition", include === k ? "bg-white text-brand-700 shadow-sm" : "text-slate-500")}>
                {k === "submitted" ? "Đã nộp" : "Đã duyệt"}</button>))}
          </div></div>
      </div>

      {loading || !data || !t ? <Spinner /> : (<>
        <div className="mb-6 grid gap-5 lg:grid-cols-[auto_1fr]">
          <div className="card flex items-center gap-6 p-6">
            <ProgressRing value={data.completion} label="được tổng hợp" />
            <div className="space-y-1.5 text-sm">
              <div className="text-slate-500">{periodLabel(period)}</div>
              <div className="num text-2xl font-bold text-slate-900">{data.included_units}/{data.total_units} <span className="text-base font-medium text-slate-400">trạm</span></div>
              <div className="flex flex-wrap gap-1.5 pt-1">
                {Object.entries(data.counts).filter(([, n]) => n).map(([s, n]) => <span key={s} className="flex items-center gap-1"><StatusBadge status={s as never} /><span className="num text-xs text-slate-500">{n}</span></span>)}
              </div>
            </div>
          </div>
          <div className="card p-6">
            <div className="mb-3 flex items-center gap-2 font-semibold text-slate-900"><TriangleAlert className="size-4 text-amber-500" />Chưa được đưa vào tổng hợp ({notIncluded.length})</div>
            {notIncluded.length ? (
              <div className="flex flex-wrap gap-2">
                {notIncluded.map((u) => (
                  <Link key={u.unit.id} to={`/reports/${tid}/${period}?unit=${u.unit.id}`} className="flex items-center gap-2 rounded-xl bg-slate-50 py-1.5 pr-2 pl-3 text-sm ring-1 ring-slate-200 hover:ring-brand-300">
                    {u.unit.name}<StatusBadge status={u.status} /></Link>))}
              </div>
            ) : <p className="text-sm text-emerald-700">Tất cả Trạm đã nộp. Có thể xuất báo cáo gửi đi.</p>}
          </div>
        </div>

        <div className="card overflow-hidden">
          <div className="flex items-center justify-between border-b border-slate-100 px-6 py-4">
            <div><h3 className="font-semibold text-slate-900">{t.name}</h3><p className="text-sm text-slate-500">Cột tổng hợp CDC được tính lại tự động từ các Trạm</p></div>
            <label className="flex cursor-pointer items-center gap-2 text-sm text-slate-600"><input type="checkbox" className="accent-brand-600" checked={showUnits} onChange={(e) => setShowUnits(e.target.checked)} />Hiện chi tiết từng Trạm</label>
          </div>
          <div className="overflow-x-auto">
            <table className="table-base">
              <thead><tr>
                <th className="sticky left-0 z-10 min-w-72 bg-slate-50">Chỉ tiêu</th><th>Cách tổng hợp</th>
                <th className="bg-brand-50 text-right !text-brand-700">Tổng hợp CDC</th>
                {showUnits && included.map((u) => <th key={u.unit.id} className="min-w-32 text-right normal-case tracking-normal">{u.unit.name.replace("Trạm Y tế ", "")}</th>)}
              </tr></thead>
              <tbody>
                {groupFields(t.fields).map((g, gi) => (<Fragment key={gi}>
                  {g.name && <tr><td colSpan={3 + (showUnits ? included.length : 0)} className="sticky left-0 bg-slate-50/60 !py-2 text-xs font-bold tracking-wide text-brand-800 uppercase">{g.name}</td></tr>}
                  {g.fields.map((f) => {
                    const v = data.totals[f.code];
                    return (
                      <tr key={f.code} className="hover:bg-slate-50/60">
                        <td className="sticky left-0 bg-white font-medium text-slate-800">{f.label}{f.unit_label && <span className="ml-1 text-xs text-slate-400">({f.unit_label})</span>}</td>
                        <td className="text-xs text-slate-500">{f.data_type === "formula" ? <span title={f.formula ?? ""}>Công thức</span> : AGG_LABEL[f.aggregate]}</td>
                        <td className="num bg-brand-50/50 text-right text-base font-bold text-brand-800">{fmt(v)}{v != null && f.unit_label === "%" ? "%" : ""}</td>
                        {showUnits && included.map((u) => <td key={u.unit.id} className="num text-right text-slate-600">{fmt(u.values[f.code])}</td>)}
                      </tr>
                    );
                  })}
                </Fragment>))}
              </tbody>
            </table>
          </div>
        </div>
      </>)}
    </>
  );
}
