import { ArrowRight, CircleCheck, Clock, FileSpreadsheet, Inbox, Send, TrendingUp, TriangleAlert } from "lucide-react";
import { useState } from "react";
import { Link } from "react-router-dom";
import { Area, AreaChart, Bar, BarChart, CartesianGrid, LabelList, ResponsiveContainer, Tooltip, XAxis, YAxis } from "recharts";
import { Button, Empty, ProgressRing, Select, Spinner, StatusBadge } from "../components/ui";
import { useAuth } from "../lib/auth";
import { defaultPeriod, fmt, fmtDate, periodLabel } from "../lib/format";
import type { Aggregate_, ReportStatus, Template } from "../lib/types";
import { useApi } from "../lib/useApi";

interface Dash {
  template: { id: number; name: string; frequency: Template["frequency"] } | null;
  periods?: string[]; period?: string | null; aggregate?: Aggregate_;
  trend?: { period: string; label: string; completion: number }[];
  recent?: { id: number; unit: string; period: string; status: ReportStatus; submitted_at: string }[];
  my_reports?: { id: number; period: string; status: ReportStatus; values: Record<string, number> }[];
}

const tooltipStyle = { borderRadius: 12, border: "1px solid #e2e8f0", boxShadow: "0 8px 24px -12px rgba(15,23,42,.2)", fontSize: 13 };

export default function DashboardPage() {
  const { user } = useAuth();
  const [tid, setTid] = useState<number | "">("");
  const [period, setPeriod] = useState("");
  const q = new URLSearchParams();
  if (tid) q.set("template_id", String(tid));
  if (period) q.set("period", period);
  const { data, loading } = useApi<Dash>(`/dashboard?${q}`);
  const { data: templates } = useApi<Template[]>("/templates");
  const greeting = new Date().getHours() < 12 ? "Chào buổi sáng" : new Date().getHours() < 18 ? "Chào buổi chiều" : "Chào buổi tối";

  if (loading && !data) return <Spinner />;
  if (!data?.template) return (
    <div className="card"><Empty icon={<FileSpreadsheet />} title="Chưa có mẫu báo cáo" text="Quản trị viên cần tải lên file Excel mẫu để bắt đầu."
      action={user?.role === "admin" && <Link to="/templates"><Button>Tạo mẫu báo cáo</Button></Link>} /></div>
  );
  const template = templates?.find((t) => t.id === data.template!.id);

  const header = (
    <div className="mb-8 flex flex-wrap items-end justify-between gap-4">
      <div>
        <p className="text-sm font-medium text-brand-700">{greeting}, {user?.full_name}</p>
        <h1 className="mt-1 text-3xl font-bold tracking-tight text-slate-900">Tổng quan</h1>
      </div>
      <div className="flex flex-wrap gap-2">
        <Select value={data.template.id} onChange={(v) => { setTid(+v); setPeriod(""); }} className="w-auto min-w-64">
          {templates?.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
        </Select>
        {user?.role !== "tram" && !!data.periods?.length && (
          <Select value={data.period ?? ""} onChange={setPeriod} className="w-auto">
            {data.periods.map((p) => <option key={p} value={p}>{periodLabel(p)}</option>)}
          </Select>
        )}
      </div>
    </div>
  );

  if (user?.role === "tram") {
    const next = defaultPeriod(data.template.frequency);
    const current = data.my_reports?.find((r) => r.period === next);
    const returned = data.my_reports?.filter((r) => r.status === "returned") ?? [];
    return (
      <>
        {header}
        <div className="relative mb-6 overflow-hidden rounded-3xl bg-gradient-to-br from-brand-700 via-brand-600 to-emerald-500 p-8 text-white shadow-xl shadow-brand-700/20">
          <div className="pointer-events-none absolute -top-20 -right-10 size-72 rounded-full bg-white/10 blur-2xl" />
          <p className="text-sm font-medium text-brand-100">{user.unit?.name}</p>
          <h2 className="mt-2 text-2xl font-bold">Báo cáo {periodLabel(next).toLowerCase()}</h2>
          <p className="mt-1 text-brand-50/90">{current ? <>Trạng thái hiện tại: <b>{({ draft: "đang soạn nháp", submitted: "đã nộp, chờ CDC duyệt", approved: "đã được CDC duyệt", returned: "bị trả lại, cần sửa" } as const)[current.status]}</b></> : "Bạn chưa nhập báo cáo cho kỳ này."}</p>
          <Link to={`/reports/${data.template.id}/${next}`}>
            <Button variant="secondary" className="mt-6 !text-brand-700" icon={<Send className="size-4" />}>{current ? "Mở báo cáo" : "Nhập báo cáo ngay"}</Button>
          </Link>
        </div>
        {returned.length > 0 && (
          <div className="mb-6 flex items-start gap-3 rounded-2xl bg-amber-50 p-4 text-sm text-amber-800 ring-1 ring-amber-200">
            <TriangleAlert className="mt-0.5 size-5 shrink-0" />
            <div>CDC đã trả lại {returned.length} báo cáo: {returned.map((r) => <Link key={r.id} className="font-semibold underline" to={`/reports/${data.template!.id}/${r.period}`}>{periodLabel(r.period)} </Link>)}</div>
          </div>
        )}
        <div className="card overflow-hidden">
          <div className="border-b border-slate-100 px-6 py-4 font-semibold">Các kỳ đã báo cáo</div>
          {data.my_reports?.length ? (
            <table className="table-base">
              <thead><tr><th>Kỳ</th><th>Trạng thái</th>{template?.fields.filter((f) => f.data_type === "formula").slice(0, 2).map((f) => <th key={f.code} className="text-right">{f.label}</th>)}<th /></tr></thead>
              <tbody>{data.my_reports.map((r) => (
                <tr key={r.id} className="hover:bg-slate-50/70">
                  <td className="font-medium">{periodLabel(r.period)}</td>
                  <td><StatusBadge status={r.status} /></td>
                  {template?.fields.filter((f) => f.data_type === "formula").slice(0, 2).map((f) => <td key={f.code} className="num text-right">{fmt(r.values[f.code])}{f.unit_label === "%" && r.values[f.code] != null ? "%" : ""}</td>)}
                  <td className="text-right"><Link className="text-sm font-semibold text-brand-700 hover:underline" to={`/reports/${data.template!.id}/${r.period}`}>Xem</Link></td>
                </tr>))}</tbody>
            </table>
          ) : <Empty icon={<Inbox />} title="Chưa có báo cáo nào" />}
        </div>
      </>
    );
  }

  const agg = data.aggregate!;
  const pending = agg.counts.submitted;
  const notDone = agg.counts.missing + agg.counts.draft + agg.counts.returned;
  const sumFields = template?.fields.filter((f) => f.aggregate === "sum" && f.data_type !== "text") ?? [];
  const rateFields = template?.fields.filter((f) => f.data_type === "formula" && f.unit_label === "%") ?? [];
  const barData = sumFields.slice(0, 12).map((f) => ({ name: f.label, value: agg.totals[f.code] ?? 0 }));

  return (
    <>
      {header}
      <div className="grid gap-5 md:grid-cols-2 xl:grid-cols-4">
        <div className="card flex items-center gap-5 p-6 xl:col-span-1">
          <ProgressRing value={agg.completion} size={104} stroke={10} label="đã nộp" />
          <div><div className="text-sm text-slate-500">Tiến độ {periodLabel(agg.period).toLowerCase()}</div>
            <div className="num mt-1 text-2xl font-bold text-slate-900">{agg.included_units}<span className="text-base font-medium text-slate-400">/{agg.total_units} trạm</span></div></div>
        </div>
        {[
          { icon: CircleCheck, label: "Đã duyệt", value: agg.counts.approved, tone: "from-emerald-500 to-teal-500" },
          { icon: Clock, label: "Chờ CDC duyệt", value: pending, tone: "from-sky-500 to-indigo-500", link: "/reports?status=submitted" },
          { icon: TriangleAlert, label: "Chưa nộp / nháp / trả lại", value: notDone, tone: "from-amber-500 to-orange-500", link: "/aggregate" },
        ].map((k) => (
          <div key={k.label} className="card group relative overflow-hidden p-6">
            <div className={`grid size-11 place-items-center rounded-xl bg-gradient-to-br ${k.tone} text-white shadow-md`}><k.icon className="size-5" /></div>
            <div className="num mt-4 text-3xl font-bold text-slate-900">{k.value}</div>
            <div className="mt-0.5 text-sm text-slate-500">{k.label}</div>
            {k.link && <Link to={k.link} className="absolute top-6 right-6 text-slate-300 transition group-hover:text-brand-600"><ArrowRight className="size-5" /></Link>}
          </div>
        ))}
      </div>

      {rateFields.length > 0 && (
        <div className="mt-5 grid gap-5 md:grid-cols-2">
          {rateFields.map((f) => {
            const v = Number(agg.totals[f.code] ?? 0);
            return (
              <div key={f.code} className="relative overflow-hidden rounded-2xl bg-gradient-to-br from-brand-800 to-brand-600 p-6 text-white shadow-lg shadow-brand-700/20">
                <div className="flex items-center justify-between"><span className="text-sm text-brand-100">{f.label} · toàn CDC</span><TrendingUp className="size-5 text-brand-200" /></div>
                <div className="num mt-2 text-4xl font-bold">{agg.totals[f.code] == null ? "—" : `${fmt(v)}%`}</div>
                <div className="mt-4 h-2 overflow-hidden rounded-full bg-white/15"><div className="h-full rounded-full bg-gradient-to-r from-brand-200 to-white transition-all duration-700" style={{ width: `${Math.min(v, 100)}%` }} /></div>
                <div className="mt-2 text-xs text-brand-100/80">Công thức: {f.formula}</div>
              </div>
            );
          })}
        </div>
      )}

      <div className="mt-5 grid gap-5 xl:grid-cols-5">
        <div className="card p-6 xl:col-span-3">
          <h3 className="font-semibold text-slate-900">Số liệu tổng hợp theo chỉ tiêu</h3>
          <p className="text-sm text-slate-500">{periodLabel(agg.period)} · cộng từ {agg.included_units} trạm đã nộp</p>
          <div className="mt-4" style={{ height: Math.max(260, barData.length * 34) }}>
            <ResponsiveContainer>
              <BarChart data={barData} layout="vertical" margin={{ left: 8, right: 48 }} barCategoryGap={6}>
                <CartesianGrid horizontal={false} stroke="#f1f5f9" />
                <XAxis type="number" tick={{ fill: "#94a3b8", fontSize: 12 }} axisLine={false} tickLine={false} />
                <YAxis type="category" dataKey="name" width={210} tick={{ fill: "#475569", fontSize: 12 }} axisLine={false} tickLine={false} />
                <Tooltip cursor={{ fill: "#f0fdfa" }} contentStyle={tooltipStyle} formatter={(v) => [fmt(v), "Tổng"]} />
                <Bar dataKey="value" fill="#14b8a6" radius={[0, 4, 4, 0]} maxBarSize={18}>
                  <LabelList dataKey="value" position="right" formatter={(v: unknown) => fmt(v)} style={{ fill: "#334155", fontSize: 12, fontWeight: 600 }} />
                </Bar>
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
        <div className="space-y-5 xl:col-span-2">
          <div className="card p-6">
            <h3 className="font-semibold text-slate-900">Tỷ lệ Trạm nộp đúng hạn</h3>
            <p className="text-sm text-slate-500">Các kỳ gần đây</p>
            <div className="mt-4 h-44">
              <ResponsiveContainer>
                <AreaChart data={data.trend} margin={{ left: -20, right: 8, top: 8 }}>
                  <defs><linearGradient id="ga" x1="0" x2="0" y1="0" y2="1"><stop offset="0%" stopColor="#14b8a6" stopOpacity={0.3} /><stop offset="100%" stopColor="#14b8a6" stopOpacity={0} /></linearGradient></defs>
                  <CartesianGrid vertical={false} stroke="#f1f5f9" />
                  <XAxis dataKey="label" tick={{ fill: "#94a3b8", fontSize: 11 }} axisLine={false} tickLine={false} />
                  <YAxis domain={[0, 100]} tick={{ fill: "#94a3b8", fontSize: 11 }} axisLine={false} tickLine={false} unit="%" />
                  <Tooltip contentStyle={tooltipStyle} formatter={(v) => [`${v}%`, "Đã nộp"]} />
                  <Area type="monotone" dataKey="completion" stroke="#0d9488" strokeWidth={2} fill="url(#ga)" dot={{ r: 4, fill: "#0d9488", stroke: "#fff", strokeWidth: 2 }} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>
          <div className="card overflow-hidden">
            <div className="flex items-center justify-between px-6 pt-5 pb-3"><h3 className="font-semibold text-slate-900">Tình trạng các Trạm</h3><Link to="/aggregate" className="text-sm font-semibold text-brand-700 hover:underline">Tổng hợp</Link></div>
            <ul className="max-h-80 divide-y divide-slate-100 overflow-y-auto">
              {agg.units.map((u) => (
                <li key={u.unit.id} className="flex items-center justify-between gap-3 px-6 py-3">
                  <div className="min-w-0"><div className="truncate text-sm font-medium text-slate-800">{u.unit.name}</div>
                    <div className="text-xs text-slate-400">{u.submitted_at ? `Nộp ${fmtDate(u.submitted_at)}` : "—"}</div></div>
                  <StatusBadge status={u.status} />
                </li>
              ))}
            </ul>
          </div>
        </div>
      </div>
    </>
  );
}
