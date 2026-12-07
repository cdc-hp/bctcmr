import { useCallback, useEffect, useState } from "react";
import { api, ApiError } from "./api";

const CACHE = "tcmr_cache:";

/** GET có bộ nhớ đệm: máy chủ offline thì dùng lại dữ liệu lần trước (offline = true). */
export function useApi<T>(path: string | null) {
  const [data, setData] = useState<T | null>(null);
  const [loading, setLoading] = useState(!!path);
  const [error, setError] = useState<string | null>(null);
  const [offline, setOffline] = useState(false);
  const load = useCallback(() => {
    if (!path) { setData(null); setLoading(false); return; }
    setLoading(true);
    api.get<T>(path)
      .then((d) => {
        setData(d); setError(null); setOffline(false);
        try { localStorage.setItem(CACHE + path, JSON.stringify(d)); } catch { /* đầy bộ nhớ thì bỏ qua */ }
      })
      .catch((e: ApiError) => {
        const cached = localStorage.getItem(CACHE + path);
        if (e.status === 0 && cached) { setData(JSON.parse(cached)); setOffline(true); setError(null); }
        else { setError(e.message); setOffline(e.status === 0); }
      })
      .finally(() => setLoading(false));
  }, [path]);
  useEffect(load, [load]);
  return { data, loading, error, offline, reload: load, setData };
}
