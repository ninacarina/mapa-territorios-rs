// Tela de senha. Pede a senha, confere com cofre/chave.json e guarda a chave neste navegador
// (IndexedDB, sem poder ser exportada). Depois carrega o mapa (js/app.js) já sabendo decifrar:
//  - fetch("dados/<nome>.geojson|json") passa a buscar cofre/<nome>, decifrar e descomprimir;
//  - fontes geojson do MapLibre com "dados/<nome>" viram "cofre://<nome>", decifradas aqui mesmo.
// O cofre/ é gerado por pipeline/cifrar.py. "?sair" no endereço, ou o botão Sair, esquece a chave.

const porta = document.getElementById("porta");
const form = document.getElementById("porta-form");
const campo = document.getElementById("porta-senha");
const aviso = document.getElementById("porta-aviso");

// versões anteriores usavam um service worker; tira, se ainda estiver registrado
navigator.serviceWorker?.getRegistrations?.().then((rs) => rs.forEach((r) => r.unregister())).catch(() => {});

function banco() {
  return new Promise((ok, erro) => {
    const req = indexedDB.open("mapa-cofre", 1);
    req.onupgradeneeded = () => req.result.createObjectStore("k");
    req.onsuccess = () => ok(req.result);
    req.onerror = () => erro(req.error);
  });
}
async function guardar(valor) {
  try {
    const db = await banco();
    await new Promise((ok, erro) => {
      const t = db.transaction("k", "readwrite");
      valor ? t.objectStore("k").put(valor, "chave") : t.objectStore("k").delete("chave");
      t.oncomplete = ok; t.onerror = () => erro(t.error);
    });
  } catch { /* navegação privada sem IndexedDB: a senha vale só nesta aba */ }
}
async function lerChave() {
  try {
    const db = await banco();
    return await new Promise((ok) => {
      const g = db.transaction("k").objectStore("k").get("chave");
      g.onsuccess = () => ok(g.result ?? null); g.onerror = () => ok(null);
    });
  } catch { return null; }
}

const b64 = (s) => Uint8Array.from(atob(s), (c) => c.charCodeAt(0));
let meta;
async function chaveJson() {
  meta ??= await fetch("cofre/chave.json", { cache: "no-cache" }).then((r) => r.json());
  return meta;
}
async function confere(chave) {
  const { teste } = await chaveJson();
  const b = b64(teste);
  try { await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, chave, b.slice(12)); return true; }
  catch { return false; }
}
async function derivar(senha) {
  const { sal, iter } = await chaveJson();
  const base = await crypto.subtle.importKey("raw", new TextEncoder().encode(senha), "PBKDF2", false, ["deriveKey"]);
  return crypto.subtle.deriveKey({ name: "PBKDF2", hash: "SHA-256", salt: b64(sal), iterations: iter },
    base, { name: "AES-GCM", length: 256 }, false, ["decrypt"]);
}

// ---- decifrar os dados ----
let CHAVE;
const fetchOriginal = window.fetch.bind(window);
const RE_DADOS = /\/dados\/([\w.-]+\.(?:geojson|json))$/;

async function decifrar(nome, sinal) {
  const r = await fetchOriginal(`cofre/${nome}`, { signal: sinal });
  if (!r.ok) throw new Error(`${nome}: ${r.status}`);
  const b = new Uint8Array(await r.arrayBuffer());
  const claro = await crypto.subtle.decrypt({ name: "AES-GCM", iv: b.slice(0, 12) }, CHAVE, b.slice(12));
  return new Response(new Blob([claro]).stream().pipeThrough(new DecompressionStream("gzip"))).arrayBuffer();
}
const nomeDados = (url) => {
  try { return RE_DADOS.exec(new URL(url, location.href).pathname)?.[1] ?? null; } catch { return null; }
};

function instalarDecifrador() {
  window.fetch = async (entrada, opcoes) => {
    const url = typeof entrada === "string" || entrada instanceof URL ? String(entrada) : entrada?.url;
    const nome = (!opcoes?.method || opcoes.method === "GET") && nomeDados(url);
    if (!nome) return fetchOriginal(entrada, opcoes);
    const corpo = await decifrar(nome, opcoes?.signal);
    return new Response(corpo, { status: 200, headers: { "Content-Type": "application/json" } });
  };
  maplibregl.addProtocol("cofre", async (params, ctl) => {
    const corpo = await decifrar(params.url.replace("cofre://", ""), ctl?.signal);
    return { data: JSON.parse(new TextDecoder().decode(corpo)) };
  });
  const trocar = (d) => (typeof d === "string" && nomeDados(d) ? `cofre://${nomeDados(d)}` : d);
  const addSource = maplibregl.Map.prototype.addSource;
  maplibregl.Map.prototype.addSource = function (id, spec) {
    if (spec?.type === "geojson") spec = { ...spec, data: trocar(spec.data) };
    return addSource.call(this, id, spec);
  };
  const setData = maplibregl.GeoJSONSource.prototype.setData;
  maplibregl.GeoJSONSource.prototype.setData = function (d, ...resto) { return setData.call(this, trocar(d), ...resto); };
}

function abrir(chave) {
  CHAVE = chave;
  instalarDecifrador();
  porta.hidden = true;
  document.getElementById("app").hidden = false;
  document.getElementById("btn-sair")?.addEventListener("click", async () => { await guardar(null); location.reload(); });
  import("./app.js");
}

async function iniciar() {
  const params = new URLSearchParams(location.search);
  if (params.has("sair")) {
    await guardar(null);
    params.delete("sair");
    history.replaceState(null, "", location.pathname + (params.size ? "?" + params : "") + location.hash);
  }
  if (!crypto?.subtle || typeof DecompressionStream === "undefined") {
    porta.hidden = false; form.hidden = true;
    aviso.textContent = "Este navegador é antigo demais para abrir o mapa protegido. Use Chrome, Firefox, Edge ou Safari atualizados.";
    return;
  }
  const salva = await lerChave();
  if (salva && await confere(salva).catch(() => false)) { abrir(salva); return; }
  if (salva) await guardar(null);
  porta.hidden = false;
  campo.focus();
  form.addEventListener("submit", async (ev) => {
    ev.preventDefault();
    aviso.textContent = "Conferindo...";
    form.querySelector("button").disabled = true;
    try {
      const chave = await derivar(campo.value);
      if (!await confere(chave)) { aviso.textContent = "Senha errada. Tente de novo."; campo.select(); return; }
      await guardar(chave);
      aviso.textContent = "";
      abrir(chave);
    } catch {
      aviso.textContent = "Não foi possível conferir a senha. Verifique a internet e tente de novo.";
    } finally {
      form.querySelector("button").disabled = false;
    }
  });
}
iniciar();
