import { createContext, useContext, useEffect, useState, type ReactNode } from "react";
import { api, ApiError, tokenStore } from "./api";
import { refreshConfig } from "./offline";
import type { User } from "./types";

interface AuthState { user: User | null; loading: boolean; offline: boolean; login: (u: string, p: string) => Promise<void>; logout: () => void }
const Ctx = createContext<AuthState>(null!);
export const useAuth = () => useContext(Ctx);
const USER_KEY = "tcmr_user";

export function AuthProvider({ children }: { children: ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [loading, setLoading] = useState(!!tokenStore.get());
  const [offline, setOffline] = useState(false);

  useEffect(() => {
    if (!tokenStore.get()) return;
    api.get<User>("/auth/me")
      .then((u) => { setUser(u); localStorage.setItem(USER_KEY, JSON.stringify(u)); refreshConfig(); })
      .catch((e: ApiError) => {
        const cached = localStorage.getItem(USER_KEY);
        // Máy chủ offline: vẫn cho dùng phiên cũ để gửi báo cáo qua Google Drive
        if (e.status === 0 && cached) { setUser(JSON.parse(cached)); setOffline(true); }
        else tokenStore.clear();
      })
      .finally(() => setLoading(false));
  }, []);

  const login = async (username: string, password: string) => {
    const body = new URLSearchParams({ username, password });
    const res = await api.post<{ access_token: string; user: User }>("/auth/login", body);
    tokenStore.set(res.access_token);
    localStorage.setItem(USER_KEY, JSON.stringify(res.user));
    setUser(res.user);
    setOffline(false);
    refreshConfig();
  };
  const logout = () => { tokenStore.clear(); localStorage.removeItem(USER_KEY); setUser(null); };
  return <Ctx.Provider value={{ user, loading, offline, login, logout }}>{children}</Ctx.Provider>;
}
