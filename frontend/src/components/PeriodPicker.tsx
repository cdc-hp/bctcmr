import type { Frequency } from "../lib/types";

export default function PeriodPicker({ frequency, value, onChange }: { frequency: Frequency; value: string; onChange: (v: string) => void }) {
  if (frequency === "month") return <input type="month" className="input" value={value} onChange={(e) => onChange(e.target.value)} />;
  const year = value.slice(0, 4) || String(new Date().getFullYear());
  const years = Array.from({ length: 6 }, (_, i) => String(new Date().getFullYear() - i));
  if (frequency === "year") return <select className="input" value={year} onChange={(e) => onChange(e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select>;
  const q = value.split("-Q")[1] || "1";
  return (
    <div className="flex gap-2">
      <select className="input" value={q} onChange={(e) => onChange(`${year}-Q${e.target.value}`)}>{["1", "2", "3", "4"].map((x) => <option key={x} value={x}>Quý {x}</option>)}</select>
      <select className="input" value={year} onChange={(e) => onChange(`${e.target.value}-Q${q}`)}>{years.map((y) => <option key={y}>{y}</option>)}</select>
    </div>
  );
}
