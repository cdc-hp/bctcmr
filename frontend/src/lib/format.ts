import type { Aggregate, DataType, Frequency, RecStatus, ReportStatus, Role } from "./types";

export const ROLE_LABEL: Record<Role, string> = { admin: "Quản trị", cdc: "CDC", tram: "Trạm Y tế" };
export const TYPE_LABEL: Record<DataType, string> = { int: "Số nguyên", number: "Số thập phân", text: "Văn bản", formula: "Công thức" };
export const AGG_LABEL: Record<Aggregate, string> = { sum: "Tổng", avg: "Trung bình", max: "Lớn nhất", min: "Nhỏ nhất", none: "Không tổng hợp" };
export const FREQ_LABEL: Record<Frequency, string> = { month: "Hàng tháng", quarter: "Hàng quý", year: "Hàng năm" };
export const STATUS_LABEL: Record<ReportStatus | "missing", string> = { draft: "Nháp", submitted: "Đã nộp", approved: "Đã duyệt", returned: "Trả lại", missing: "Chưa nộp" };
export const REC_LABEL: Record<RecStatus, string> = { khop: "Khớp", lech: "Lệch", khong_tim_thay: "Không thấy trong PDF", khong_co_du_lieu: "Hệ thống chưa có số" };

const nf = new Intl.NumberFormat("vi-VN", { maximumFractionDigits: 2 });
export const fmt = (v: unknown) => (v === null || v === undefined || v === "" ? "—" : typeof v === "number" ? nf.format(v) : String(v));
export const fmtDate = (s: string | null) => (s ? new Date(s).toLocaleString("vi-VN", { hour: "2-digit", minute: "2-digit", day: "2-digit", month: "2-digit", year: "numeric" }) : "—");

export function periodLabel(p: string) {
  if (/^\d{4}-\d{2}$/.test(p)) { const [y, m] = p.split("-"); return `Tháng ${+m}/${y}`; }
  if (/^\d{4}-Q\d$/.test(p)) { const [y, q] = p.split("-Q"); return `Quý ${q}/${y}`; }
  return `Năm ${p}`;
}

export function defaultPeriod(freq: Frequency) {
  const d = new Date();
  d.setMonth(d.getMonth() - 1);
  const y = d.getFullYear();
  if (freq === "month") return `${y}-${String(d.getMonth() + 1).padStart(2, "0")}`;
  if (freq === "quarter") return `${y}-Q${Math.floor(d.getMonth() / 3) + 1}`;
  return String(y);
}

export function recentPeriods(freq: Frequency, n = 12) {
  const out: string[] = [];
  const d = new Date();
  for (let i = 0; i < n; i++) {
    if (freq === "month") out.push(`${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}`), d.setMonth(d.getMonth() - 1);
    else if (freq === "quarter") out.push(`${d.getFullYear()}-Q${Math.floor(d.getMonth() / 3) + 1}`), d.setMonth(d.getMonth() - 3);
    else out.push(String(d.getFullYear())), d.setFullYear(d.getFullYear() - 1);
  }
  return out;
}

export function groupFields<T extends { group: string | null }>(fields: T[]) {
  const groups: { name: string | null; fields: T[] }[] = [];
  for (const f of fields) {
    const last = groups[groups.length - 1];
    if (last && last.name === f.group) last.fields.push(f);
    else groups.push({ name: f.group, fields: [f] });
  }
  return groups;
}
