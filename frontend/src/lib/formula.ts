// Tính công thức an toàn ở trình duyệt (chỉ + - * / ngoặc và mã trường), khớp với backend.
export function toNumber(v: unknown): number | null {
  if (v === null || v === undefined || v === "") return null;
  if (typeof v === "number") return v;
  let s = String(v).trim().replace(/\s|%/g, "");
  if (s.includes(",") && s.includes(".")) s = s.lastIndexOf(",") > s.lastIndexOf(".") ? s.replace(/\./g, "").replace(",", ".") : s.replace(/,/g, "");
  else if (s.includes(",")) s = s.replace(",", ".");
  const n = Number(s);
  return Number.isFinite(n) ? n : null;
}

export function evalFormula(expr: string, values: Record<string, unknown>): number | null {
  const tokens = expr.match(/[A-Za-z_][A-Za-z0-9_]*|\d+(?:\.\d+)?|[-+*/()]/g) || [];
  let i = 0;
  const peek = () => tokens[i];
  const next = () => tokens[i++];
  function primary(): number {
    const t = next();
    if (t === "(") { const v = expr_(); next(); return v; }
    if (t === "-") return -primary();
    if (t === "+") return primary();
    if (t && /^\d/.test(t)) return Number(t);
    const v = toNumber(values[t!]);
    if (v === null) throw new Error("missing");
    return v;
  }
  function term(): number {
    let v = primary();
    while (peek() === "*" || peek() === "/") {
      const op = next(); const r = primary();
      if (op === "/" && r === 0) throw new Error("div0");
      v = op === "*" ? v * r : v / r;
    }
    return v;
  }
  function expr_(): number {
    let v = term();
    while (peek() === "+" || peek() === "-") { const op = next(); const r = term(); v = op === "+" ? v + r : v - r; }
    return v;
  }
  try { return Math.round(expr_() * 100) / 100; } catch { return null; }
}
