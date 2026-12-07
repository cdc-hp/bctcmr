import { Building2, Hospital, Pencil, Plus } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Modal, PageHeader, Spinner, useToast } from "../components/ui";
import { api } from "../lib/api";
import type { Unit } from "../lib/types";
import { useApi } from "../lib/useApi";

const EMPTY: Partial<Unit> = { code: "", name: "", level: "TRAM", address: "", active: true };

export default function UnitsPage() {
  const toast = useToast();
  const { data, loading, reload } = useApi<Unit[]>("/units");
  const [edit, setEdit] = useState<Partial<Unit> | null>(null);
  const [saving, setSaving] = useState(false);
  const cdc = data?.find((u) => u.level === "CDC");

  const save = async () => {
    setSaving(true);
    try {
      const body = { ...edit, parent_id: edit!.level === "TRAM" ? cdc?.id ?? null : null };
      if (edit!.id) await api.put(`/units/${edit!.id}`, body); else await api.post("/units", body);
      toast("success", "Đã lưu đơn vị");
      setEdit(null); reload();
    } catch (e) { toast("error", (e as Error).message); } finally { setSaving(false); }
  };

  return (
    <>
      <PageHeader title="Đơn vị" icon={<Building2 className="size-6" />} subtitle="CDC và các Trạm Y tế gửi báo cáo" actions={<Button icon={<Plus className="size-4" />} onClick={() => setEdit(EMPTY)}>Thêm đơn vị</Button>} />
      <div className="card overflow-hidden">
        {loading ? <Spinner /> : (
          <table className="table-base">
            <thead><tr><th>Mã</th><th>Tên đơn vị</th><th>Loại</th><th>Địa chỉ</th><th>Trạng thái</th><th /></tr></thead>
            <tbody>{data?.map((u) => (
              <tr key={u.id} className="hover:bg-slate-50/70">
                <td className="font-mono text-xs text-slate-500">{u.code}</td>
                <td><div className="flex items-center gap-3"><div className="grid size-9 place-items-center rounded-xl bg-brand-50 text-brand-600">{u.level === "CDC" ? <Building2 className="size-4" /> : <Hospital className="size-4" />}</div><span className="font-medium text-slate-800">{u.name}</span></div></td>
                <td><Badge className={u.level === "CDC" ? "bg-indigo-50 text-indigo-700" : ""}>{u.level === "CDC" ? "CDC" : "Trạm Y tế"}</Badge></td>
                <td className="text-slate-500">{u.address || "—"}</td>
                <td>{u.active ? <Badge className="bg-emerald-50 text-emerald-700">Hoạt động</Badge> : <Badge className="bg-rose-50 text-rose-600">Ngừng</Badge>}</td>
                <td className="text-right"><button onClick={() => setEdit(u)} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-brand-700"><Pencil className="size-4" /></button></td>
              </tr>))}</tbody>
          </table>
        )}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Sửa đơn vị" : "Thêm đơn vị"}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Huỷ</Button><Button loading={saving} onClick={save}>Lưu</Button></>}>
        {edit && <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label">Mã đơn vị</label><input className="input" value={edit.code} onChange={(e) => setEdit({ ...edit, code: e.target.value.toUpperCase() })} /></div>
          <div><label className="label">Loại</label><select className="input" value={edit.level} onChange={(e) => setEdit({ ...edit, level: e.target.value as Unit["level"] })}><option value="TRAM">Trạm Y tế</option><option value="CDC">CDC</option></select></div>
          <div className="sm:col-span-2"><label className="label">Tên đơn vị</label><input className="input" value={edit.name} onChange={(e) => setEdit({ ...edit, name: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label">Địa chỉ</label><input className="input" value={edit.address ?? ""} onChange={(e) => setEdit({ ...edit, address: e.target.value })} /></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand-600" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />Đang hoạt động</label>
        </div>}
      </Modal>
    </>
  );
}
