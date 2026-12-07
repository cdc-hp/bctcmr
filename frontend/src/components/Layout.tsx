import clsx from "clsx";
import { Building2, ClipboardList, FileSpreadsheet, LayoutDashboard, LogOut, Menu, ScanSearch, Sigma, Syringe, Users, X } from "lucide-react";
import { useState } from "react";
import { NavLink, Outlet } from "react-router-dom";
import { useAuth } from "../lib/auth";
import StorageStatus from "./StorageStatus";
import { ROLE_LABEL } from "../lib/format";
import type { Role } from "../lib/types";

const NAV: { to: string; label: string; icon: typeof Syringe; roles: Role[]; section?: string }[] = [
  { to: "/", label: "Tổng quan", icon: LayoutDashboard, roles: ["admin", "cdc", "tram"] },
  { to: "/reports", label: "Báo cáo", icon: ClipboardList, roles: ["admin", "cdc", "tram"] },
  { to: "/aggregate", label: "Tổng hợp CDC", icon: Sigma, roles: ["admin", "cdc"] },
  { to: "/reconcile", label: "Đối soát PDF", icon: ScanSearch, roles: ["admin", "cdc", "tram"] },
  { to: "/templates", label: "Mẫu báo cáo", icon: FileSpreadsheet, roles: ["admin"], section: "Quản trị" },
  { to: "/units", label: "Đơn vị", icon: Building2, roles: ["admin"] },
  { to: "/users", label: "Người dùng", icon: Users, roles: ["admin"] },
];

export default function Layout() {
  const { user, logout } = useAuth();
  const [open, setOpen] = useState(false);
  if (!user) return null;
  const items = NAV.filter((n) => n.roles.includes(user.role));
  const initials = user.full_name.split(" ").filter((w) => /^\p{L}/u.test(w)).slice(-2).map((w) => w[0]).join("").toUpperCase();

  const sidebar = (
    <div className="flex h-full flex-col bg-gradient-to-b from-brand-950 via-brand-900 to-slate-900 text-brand-50">
      <div className="flex items-center gap-3 px-6 pt-7 pb-8">
        <div className="grid size-11 place-items-center rounded-2xl bg-gradient-to-br from-brand-300 to-emerald-400 text-brand-950 shadow-lg shadow-brand-500/30">
          <Syringe className="size-6" />
        </div>
        <div>
          <div className="text-lg leading-tight font-bold tracking-tight text-white">TCMR</div>
          <div className="text-xs text-brand-200/70">Báo cáo tiêm chủng mở rộng</div>
        </div>
      </div>
      <nav className="flex-1 space-y-1 px-3">
        {items.map((n) => (
          <div key={n.to}>
            {n.section && <div className="px-3 pt-6 pb-2 text-[11px] font-semibold tracking-wider text-brand-300/50 uppercase">{n.section}</div>}
            <NavLink to={n.to} end={n.to === "/"} onClick={() => setOpen(false)}
              className={({ isActive }) => clsx("group flex items-center gap-3 rounded-xl px-3 py-2.5 text-sm font-medium transition",
                isActive ? "bg-white/10 text-white shadow-inner ring-1 ring-white/10" : "text-brand-100/70 hover:bg-white/5 hover:text-white")}>
              {({ isActive }) => (<>
                <n.icon className={clsx("size-[18px]", isActive ? "text-brand-300" : "text-brand-300/60 group-hover:text-brand-300")} />
                {n.label}
                {isActive && <span className="ml-auto size-1.5 rounded-full bg-brand-300" />}
              </>)}
            </NavLink>
          </div>
        ))}
      </nav>
      <StorageStatus />
      <div className="m-3 mt-0 rounded-2xl bg-white/5 p-3 ring-1 ring-white/10">
        <div className="flex items-center gap-3">
          <div className="grid size-10 shrink-0 place-items-center rounded-xl bg-gradient-to-br from-amber-300 to-orange-400 text-sm font-bold text-orange-950">{initials}</div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-sm font-semibold text-white">{user.full_name}</div>
            <div className="truncate text-xs text-brand-200/60">{ROLE_LABEL[user.role]}{user.unit ? ` · ${user.unit.name}` : ""}</div>
          </div>
          <button onClick={logout} title="Đăng xuất" className="rounded-lg p-2 text-brand-200/70 hover:bg-white/10 hover:text-white"><LogOut className="size-4" /></button>
        </div>
      </div>
    </div>
  );

  return (
    <div className="flex h-full">
      <aside className="hidden w-72 shrink-0 lg:block">{sidebar}</aside>
      {open && (
        <div className="fixed inset-0 z-40 lg:hidden">
          <div className="absolute inset-0 bg-slate-900/50" onClick={() => setOpen(false)} />
          <div className="absolute inset-y-0 left-0 w-72">{sidebar}</div>
          <button className="absolute top-4 left-[300px] rounded-lg bg-white p-2" onClick={() => setOpen(false)}><X className="size-5" /></button>
        </div>
      )}
      <main className="min-w-0 flex-1 overflow-y-auto">
        <div className="sticky top-0 z-30 flex items-center gap-3 border-b border-slate-200 bg-white/80 px-4 py-3 backdrop-blur lg:hidden">
          <button onClick={() => setOpen(true)} className="rounded-lg p-2 hover:bg-slate-100"><Menu className="size-5" /></button>
          <span className="font-bold text-brand-800">TCMR</span>
        </div>
        <div className="mx-auto max-w-[1400px] px-4 py-8 sm:px-8 animate-fade-up"><Outlet /></div>
      </main>
    </div>
  );
}
