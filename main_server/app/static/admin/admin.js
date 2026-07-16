const TOKEN_KEY = "tcmr_admin_access_token";

function getToken() {
  return localStorage.getItem(TOKEN_KEY);
}

function setToken(token) {
  localStorage.setItem(TOKEN_KEY, token);
}

function clearToken() {
  localStorage.removeItem(TOKEN_KEY);
}

function requireAuth() {
  if (!getToken()) {
    window.location.href = "/admin";
  }
}

async function apiFetch(apiPrefix, path, options = {}) {
  const token = getToken();
  const headers = Object.assign({}, options.headers, {
    Authorization: token ? `Bearer ${token}` : "",
  });
  if (options.body && !(options.body instanceof FormData)) {
    headers["Content-Type"] = "application/json";
  }
  const resp = await fetch(apiPrefix + path, { ...options, headers });
  if (resp.status === 401) {
    clearToken();
    window.location.href = "/admin";
    throw new Error("Phiên đăng nhập đã hết hạn");
  }
  if (!resp.ok) {
    const body = await resp.json().catch(() => ({}));
    throw new Error(body.detail || `Lỗi ${resp.status}`);
  }
  if (resp.status === 204) return null;
  return resp.json();
}

async function login(apiPrefix, username, password) {
  const resp = await fetch(apiPrefix + "/auth/login", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ username, password }),
  });
  if (!resp.ok) {
    const body = await resp.json().catch(() => ({}));
    throw new Error(body.detail || "Đăng nhập thất bại");
  }
  const data = await resp.json();
  setToken(data.access_token);
  return data;
}

function logout(apiPrefix) {
  clearToken();
  window.location.href = "/admin";
}
