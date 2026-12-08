// Utilitários sem dependência do mapa.

// Todo texto vindo de dados ou de serviços passa por aqui antes de virar HTML.
export const esc = (v) => String(v ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);

export const fmtNum = (v, casas = 0) =>
  v == null || v === "" || !Number.isFinite(Number(v)) ? "—" : Number(v).toLocaleString("pt-BR", { maximumFractionDigits: casas });

// R$ abreviado: "R$ 12,3 mi", "R$ 1,2 bi", "R$ 850 mil".
export const fmtMoeda = (v) => {
  const n = Number(v);
  if (!Number.isFinite(n)) return "—";
  if (n === 0) return "R$ 0";
  const [div, suf] = n >= 1e9 ? [1e9, " bi"] : n >= 1e6 ? [1e6, " mi"] : n >= 1e3 ? [1e3, " mil"] : [1, ""];
  return `R$ ${(n / div).toLocaleString("pt-BR", { maximumFractionDigits: n / div >= 100 ? 0 : 1 })}${suf}`;
};

export const fmtData = (v) => {
  if (!v) return "—";
  const [a, m, d] = String(v).slice(0, 10).split("-");
  return d ? `${d}/${m}/${a}` : esc(v);
};

export const semAcento = (s) => (s ?? "").normalize("NFD").replace(/[̀-ͯ]/g, "").toLowerCase();

export function sinalComTimeout(ms) {
  if (AbortSignal.timeout) return AbortSignal.timeout(ms);
  const c = new AbortController();
  setTimeout(() => c.abort(), ms);
  return c.signal;
}

export async function buscarJson(url, ms = 20000) {
  const r = await fetch(url, { signal: sinalComTimeout(ms) });
  if (!r.ok) throw new Error(`${url}: HTTP ${r.status}`);
  return r.json();
}

export function debounce(fn, ms) {
  let t;
  return (...a) => { clearTimeout(t); t = setTimeout(() => fn(...a), ms); };
}

let timerAviso;
export function avisar(texto, ms = 6000) {
  const el = document.getElementById("aviso");
  el.textContent = texto;
  el.hidden = false;
  clearTimeout(timerAviso);
  timerAviso = setTimeout(() => (el.hidden = true), ms);
}

// Linhas "rótulo: valor" de popup; omite valores vazios.
export const linhas = (pares) =>
  pares.filter(([, v]) => v != null && v !== "" && v !== "—")
    .map(([r, v]) => `<div class="pl"><span>${esc(r)}</span><b>${v}</b></div>`).join("");
