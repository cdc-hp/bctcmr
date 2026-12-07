export const API_BASE = (import.meta.env.VITE_API_BASE as string | undefined)?.replace(/\/$/, "") || "";
const TOKEN_KEY = "tcmr_token";

export const tokenStore = {
  get: () => localStorage.getItem(TOKEN_KEY),
  set: (t: string) => localStorage.setItem(TOKEN_KEY, t),
  clear: () => localStorage.removeItem(TOKEN_KEY),
};

export class ApiError extends Error {
  status: number;
  errors?: Record<string, string>;
  constructor(status: number, message: string, errors?: Record<string, string>) {
    super(message);
    this.status = status;
    this.errors = errors;
  }
}

async function request<T>(method: string, path: string, body?: unknown): Promise<T> {
  const headers: Record<string, string> = {};
  const token = tokenStore.get();
  if (token) headers.Authorization = `Bearer ${token}`;
  let payload: BodyInit | undefined;
  if (body instanceof FormData || body instanceof URLSearchParams) payload = body;
  else if (body !== undefined) {
    headers["Content-Type"] = "application/json";
    payload = JSON.stringify(body);
  }
  let res: Response;
  try {
    res = await fetch(`${API_BASE}/api${path}`, { method, headers, body: payload });
  } catch {
    throw new ApiError(0, "Không kết nối được máy chủ");
  }
  if ([502, 503, 504].includes(res.status)) throw new ApiError(0, "Máy chủ đang tạm ngừng");
  if (res.status === 401 && path !== "/auth/login") {
    tokenStore.clear();
    window.location.href = "/login";
  }
  if (!res.ok) {
    let msg = `Lỗi ${res.status}`;
    let errors: Record<string, string> | undefined;
    try {
      const data = await res.json();
      const d = data.detail;
      if (typeof d === "string") msg = d;
      else if (d?.message) { msg = d.message; errors = d.errors; }
      else if (Array.isArray(d)) msg = "Dữ liệu gửi lên chưa hợp lệ";
    } catch { /* ignore */ }
    throw new ApiError(res.status, msg, errors);
  }
  const type = res.headers.get("content-type") || "";
  return (type.includes("application/json") ? res.json() : res.blob()) as Promise<T>;
}

export const api = {
  get: <T>(p: string) => request<T>("GET", p),
  post: <T>(p: string, b?: unknown) => request<T>("POST", p, b),
  put: <T>(p: string, b?: unknown) => request<T>("PUT", p, b),
  del: <T>(p: string) => request<T>("DELETE", p),
  download: async (p: string, filename: string) => {
    const blob = await request<Blob>("GET", p);
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = filename;
    a.click();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  },
};
