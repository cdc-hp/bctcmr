import { Pencil, Plus, Users } from "lucide-react";
import { useState } from "react";
import { Badge, Button, Modal, PageHeader, Spinner, useToast } from "../components/ui";
import { api } from "../lib/api";
import { ROLE_LABEL } from "../lib/format";
import type { Role, Unit, User } from "../lib/types";
import { useApi } from "../lib/useApi";

type Form = Partial<User> & { password?: string };
const ROLE_STYLE: Record<Role, string> = { admin: "bg-violet-50 text-violet-700", cdc: "bg-indigo-50 text-indigo-700", tram: "bg-brand-50 text-brand-700" };

export default function UsersPage() {
  const toast = useToast();
  const { data, loading, reload } = useApi<User[]>("/users");
  const { data: units } = useApi<Unit[]>("/units");
  const [edit, setEdit] = useState<Form | null>(null);
  const [saving, setSaving] = useState(false);

  const save = async () => {
    setSaving(true);
    try {
      const body = { ...edit, password: edit!.password || null };
      if (edit!.id) await api.put(`/users/${edit!.id}`, body); else await api.post("/users", body);
      toast("success", "Đã lưu tài khoản");
      setEdit(null); reload();
    } catch (e) { toast("error", (e as Error).message); } finally { setSaving(false); }
  };

  return (
    <>
      <PageHeader title="Người dùng" icon={<Users className="size-6" />} subtitle="Tài khoản Quản trị, CDC và cán bộ Trạm Y tế"
        actions={<Button icon={<Plus className="size-4" />} onClick={() => setEdit({ username: "", full_name: "", role: "tram", unit_id: null, active: true, password: "" })}>Thêm tài khoản</Button>} />
      <div className="card overflow-hidden">
        {loading ? <Spinner /> : (
          <table className="table-base">
            <thead><tr><th>Người dùng</th><th>Tên đăng nhập</th><th>Vai trò</th><th>Đơn vị</th><th>Trạng thái</th><th /></tr></thead>
            <tbody>{data?.map((u) => (
              <tr key={u.id} className="hover:bg-slate-50/70">
                <td><div className="flex items-center gap-3"><div className="grid size-9 place-items-center rounded-full bg-gradient-to-br from-slate-100 to-slate-200 text-xs font-bold text-slate-600">{u.full_name.split(" ").slice(-1)[0]?.[0]}</div><span className="font-medium text-slate-800">{u.full_name}</span></div></td>
                <td className="font-mono text-xs text-slate-500">{u.username}</td>
                <td><Badge className={ROLE_STYLE[u.role]}>{ROLE_LABEL[u.role]}</Badge></td>
                <td className="text-slate-600">{u.unit?.name ?? "—"}</td>
                <td>{u.active ? <Badge className="bg-emerald-50 text-emerald-700">Hoạt động</Badge> : <Badge className="bg-rose-50 text-rose-600">Đã khoá</Badge>}</td>
                <td className="text-right"><button onClick={() => setEdit({ ...u, password: "" })} className="rounded-lg p-2 text-slate-400 hover:bg-slate-100 hover:text-brand-700"><Pencil className="size-4" /></button></td>
              </tr>))}</tbody>
          </table>
        )}
      </div>
      <Modal open={!!edit} onClose={() => setEdit(null)} title={edit?.id ? "Sửa tài khoản" : "Thêm tài khoản"}
        footer={<><Button variant="secondary" onClick={() => setEdit(null)}>Huỷ</Button><Button loading={saving} onClick={save}>Lưu</Button></>}>
        {edit && <div className="grid gap-4 sm:grid-cols-2">
          <div><label className="label">Tên đăng nhập</label><input className="input" disabled={!!edit.id} value={edit.username} onChange={(e) => setEdit({ ...edit, username: e.target.value })} /></div>
          <div><label className="label">{edit.id ? "Mật khẩu mới (bỏ trống nếu giữ)" : "Mật khẩu"}</label><input type="password" className="input" value={edit.password} onChange={(e) => setEdit({ ...edit, password: e.target.value })} /></div>
          <div className="sm:col-span-2"><label className="label">Họ tên</label><input className="input" value={edit.full_name} onChange={(e) => setEdit({ ...edit, full_name: e.target.value })} /></div>
          <div><label className="label">Vai trò</label><select className="input" value={edit.role} onChange={(e) => setEdit({ ...edit, role: e.target.value as Role })}>{Object.entries(ROLE_LABEL).map(([k, v]) => <option key={k} value={k}>{v}</option>)}</select></div>
          <div><label className="label">Đơn vị</label><select className="input" value={edit.unit_id ?? ""} onChange={(e) => setEdit({ ...edit, unit_id: e.target.value ? +e.target.value : null })}>
            <option value="">—</option>{units?.filter((u) => edit.role === "tram" ? u.level === "TRAM" : true).map((u) => <option key={u.id} value={u.id}>{u.name}</option>)}</select></div>
          <label className="flex items-center gap-2 text-sm"><input type="checkbox" className="accent-brand-600" checked={edit.active} onChange={(e) => setEdit({ ...edit, active: e.target.checked })} />Đang hoạt động</label>
        </div>}
      </Modal>
    </>
  );
}
