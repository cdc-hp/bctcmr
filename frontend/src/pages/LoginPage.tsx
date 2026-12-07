import { Lock, ScanSearch, ShieldCheck, Sigma, Syringe, User } from "lucide-react";
import { useState, type FormEvent } from "react";
import { Navigate, useNavigate } from "react-router-dom";
import { Button } from "../components/ui";
import { useAuth } from "../lib/auth";

const DEMO = [
  { u: "admin", p: "admin123", label: "Quản trị" },
  { u: "cdc", p: "cdc123", label: "CDC" },
  { u: "tram01", p: "tram123", label: "Trạm Y tế" },
];

export default function LoginPage() {
  const { user, login } = useAuth();
  const nav = useNavigate();
  const [username, setUsername] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);
  if (user) return <Navigate to="/" replace />;

  const submit = async (e: FormEvent) => {
    e.preventDefault();
    setError("");
    setLoading(true);
    try { await login(username, password); nav("/"); }
    catch (err) { setError((err as Error).message); }
    finally { setLoading(false); }
  };

  return (
    <div className="grid min-h-full lg:grid-cols-[1.1fr_1fr]">
      <div className="relative hidden overflow-hidden bg-gradient-to-br from-brand-950 via-brand-800 to-emerald-700 p-12 text-white lg:flex lg:flex-col">
        <div className="pointer-events-none absolute -top-32 -right-32 size-[480px] rounded-full bg-brand-400/20 blur-3xl" />
        <div className="pointer-events-none absolute -bottom-40 -left-20 size-[420px] rounded-full bg-emerald-300/20 blur-3xl" />
        <svg className="pointer-events-none absolute inset-0 h-full w-full opacity-[0.07]"><defs><pattern id="g" width="32" height="32" patternUnits="userSpaceOnUse"><path d="M32 0H0V32" fill="none" stroke="white" /></pattern></defs><rect width="100%" height="100%" fill="url(#g)" /></svg>
        <div className="relative flex items-center gap-3">
          <div className="grid size-12 place-items-center rounded-2xl bg-white/15 ring-1 ring-white/25 backdrop-blur"><Syringe className="size-6" /></div>
          <span className="text-xl font-bold tracking-tight">TCMR</span>
        </div>
        <div className="relative mt-auto max-w-lg">
          <h1 className="text-4xl leading-tight font-bold tracking-tight">Báo cáo tiêm chủng mở rộng,<br /><span className="text-brand-200">gọn trong một nơi.</span></h1>
          <p className="mt-4 text-brand-100/80">Trạm Y tế nộp số liệu theo mẫu, CDC tổng hợp tức thì và đối soát với file PDF chỉ trong vài giây.</p>
          <div className="mt-10 grid grid-cols-3 gap-3">
            {[{ i: ShieldCheck, t: "Mẫu từ Excel" }, { i: Sigma, t: "Tổng hợp tự động" }, { i: ScanSearch, t: "Đối soát PDF" }].map(({ i: I, t }) => (
              <div key={t} className="rounded-2xl bg-white/10 p-4 ring-1 ring-white/15 backdrop-blur">
                <I className="mb-3 size-5 text-brand-200" /><div className="text-sm font-semibold">{t}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      <div className="flex items-center justify-center p-6 sm:p-12">
        <form onSubmit={submit} className="w-full max-w-sm animate-fade-up">
          <div className="mb-8 lg:hidden flex items-center gap-3">
            <div className="grid size-11 place-items-center rounded-2xl bg-brand-600 text-white"><Syringe className="size-6" /></div>
            <span className="text-xl font-bold text-brand-900">TCMR</span>
          </div>
          <h2 className="text-2xl font-bold tracking-tight text-slate-900">Đăng nhập</h2>
          <p className="mt-1 text-sm text-slate-500">Dùng tài khoản được CDC cấp cho đơn vị của bạn.</p>
          <div className="mt-8 space-y-4">
            <div>
              <label className="label">Tên đăng nhập</label>
              <div className="relative"><User className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
                <input className="input pl-10" value={username} onChange={(e) => setUsername(e.target.value)} autoFocus required /></div>
            </div>
            <div>
              <label className="label">Mật khẩu</label>
              <div className="relative"><Lock className="absolute top-1/2 left-3.5 size-4 -translate-y-1/2 text-slate-400" />
                <input className="input pl-10" type="password" value={password} onChange={(e) => setPassword(e.target.value)} required /></div>
            </div>
            {error && <div className="rounded-xl bg-rose-50 px-4 py-2.5 text-sm text-rose-700 ring-1 ring-rose-200">{error}</div>}
            <Button type="submit" loading={loading} className="w-full py-3">Đăng nhập</Button>
          </div>
          <div className="mt-10 rounded-2xl border border-dashed border-slate-200 p-4">
            <div className="mb-3 text-xs font-semibold tracking-wide text-slate-400 uppercase">Tài khoản dùng thử</div>
            <div className="flex flex-wrap gap-2">
              {DEMO.map((d) => (
                <button type="button" key={d.u} onClick={() => { setUsername(d.u); setPassword(d.p); }}
                  className="rounded-lg bg-slate-100 px-3 py-1.5 text-xs font-medium text-slate-600 hover:bg-brand-50 hover:text-brand-700">
                  {d.label} <span className="text-slate-400">({d.u})</span>
                </button>
              ))}
            </div>
          </div>
        </form>
      </div>
    </div>
  );
}
