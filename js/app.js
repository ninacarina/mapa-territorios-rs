// WebSIG dos Territórios Tradicionais do RS — ponto de entrada.
// Layout: faixa + ferramentas (topo) · árvore de camadas (esq.) · mapa · painel de indicadores (dir.) · status (base).
import { BASES, BBOX_RS, CORES, ETNIAS, GRUPOS, MODOS, RAMPA, SERVICOS, URL_FOCOS, URL_WMS } from "./config.js";
import { INDICADORES, SERIES, TEMAS, porId as INDICADOR } from "./indicadores.js";
import { avisar, buscarJson, debounce, esc, fmtData, fmtMoeda, fmtNum, linhas, semAcento, sinalComTimeout } from "./util.js";
import { ANOS as ANOS_MB, COLECAO as COLECAO_MB, GRUPOS_LEGENDA as LEGENDA_MB, classeNoPonto, esquecerUrl, urlTiles } from "./mapbiomas.js";
import { iniciarMedicao } from "./medir.js";
import { SITUACOES, layoutIcone, legendaIcones, prepararIcones } from "./icones.js";

// ---------------------------------------------------------------- estado e link
const params = new URLSearchParams(location.search);
const MODO_EMBED = params.get("embed") === "1";
if (MODO_EMBED) document.body.classList.add("embed");
const BASE_PADRAO = Object.keys(BASES)[0];
const estado = {
  base: BASES[params.get("base")] ? params.get("base") : BASE_PADRAO,
  modo: MODOS[params.get("modo")] ? params.get("modo") : "n_total",
  etnia: ETNIAS.includes(params.get("etnia")) ? params.get("etnia") : null,
  anoMb: Math.min(ANOS_MB.max, Math.max(ANOS_MB.min, Number(params.get("ano")) || ANOS_MB.max)),
  opac: {},            // id da camada -> 0..1 (1 = como desenhada)
  ligadas: new Set(params.has("camadas")
    ? params.get("camadas").split(",").map((s) => s.trim()).filter(Boolean)
    : GRUPOS.flatMap((g) => g.camadas.filter((c) => c.inicial).map((c) => c.id))),
  municipios: null,
  porCodigo: new Map(),
  series: new Map(),   // cd_mun -> { cr_por_ano: {...} }
  creditoMeta: null,
  selecionado: null,
};

// O mapa abre sem cor nos municípios; um link com ?modo= (e sem ?camadas=) pede a cor.
if (!params.has("camadas") && MODOS[params.get("modo")]) estado.ligadas.add("comunidades");

const protocolo = new pmtiles.Protocol();
maplibregl.addProtocol("pmtiles", protocolo.tile);

const map = new maplibregl.Map({
  container: "mapa",
  style: { version: 8, sources: {}, layers: [], glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf" },
  bounds: BBOX_RS,
  fitBoundsOptions: { padding: 24 },
  maxBounds: [[-62, -37], [-45, -24]],
  attributionControl: { compact: true },
  preserveDrawingBuffer: true, // para o PDF ler o canvas
  locale: { "NavigationControl.ZoomIn": "Aproximar", "NavigationControl.ZoomOut": "Afastar", "NavigationControl.ResetBearing": "Norte para cima" },
});
map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), "top-right");
map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-left");

// ---------------------------------------------------------------- camadas
const IDS = {
  comunidades: ["mun-fill"],
  mosaico: ["pr-mos-fill", "pr-mos-halo", "pr-mos-line", "pr-mos-dash"], // criadas por retomadas.js
  qpontos: ["qpontos", "qpontos-rot"],
  biomas: ["biomas-fill", "biomas-line"],
  tis: ["tis-fill", "tis-line"],
  reservas: ["reservas-fill", "reservas-line"],
  quilombos: ["quilombos-fill", "quilombos-line"],
  assentamentos: ["assent-fill", "assent-line"],
  ucs: ["ucs-fill", "ucs-line"],
  sigef: ["sigef-fill", "sigef-line"],
  car: ["car"],
  prodes: ["prodes"],
  focos: ["focos"],
  mapbiomas: ["mapbiomas"],
  credito: ["credito"],
  limites: ["mun-line", "mun-rotulo"],
};
const CAMADAS = new Map(GRUPOS.flatMap((g) => g.camadas).map((c) => [c.id, c]));
const vis = (id) => (estado.ligadas.has(id) ? "visible" : "none");

function adicionarBase() {
  for (const [nome, b] of Object.entries(BASES)) {
    if (!b.tiles) continue;
    map.addSource(`base-${nome}`, { type: "raster", tiles: b.tiles, tileSize: 256, maxzoom: b.maxzoom, attribution: b.atrib });
    map.addLayer({ id: `base-${nome}`, type: "raster", source: `base-${nome}`, layout: { visibility: nome === estado.base ? "visible" : "none" }, paint: b.paint ?? {} });
  }
}

// Opacidade "base" de cada camada desenhada; a transparência do usuário multiplica por ela.
const OPAC_BASE = {};
function areaGeojson(id, arquivo, cor, opac = 0.35, atrib) {
  map.addSource(id, { type: "geojson", data: `dados/${arquivo}`, attribution: atrib });
  map.addLayer({ id: `${id}-fill`, type: "fill", source: id, layout: { visibility: "none" }, paint: { "fill-color": cor, "fill-opacity": opac } });
  map.addLayer({ id: `${id}-line`, type: "line", source: id, layout: { visibility: "none" }, paint: { "line-color": cor, "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.8, 12, 2] } });
  OPAC_BASE[`${id}-fill`] = opac;
}
const opacMun = (f = 1) => ["interpolate", ["linear"], ["zoom"], 6, 0.8 * f, 9, 0.55 * f, 11, 0.25 * f];

// 5 classes: 0 = transparente; depois RAMPA[0..4]. Filtro de povo apaga quem não tem o povo.
function expressaoCor() {
  const q = MODOS[estado.modo].quebras;
  const filtro = estado.etnia ? ["in", estado.etnia, ["get", "etnias"]] : true;
  return ["case", filtro,
    ["step", ["coalesce", ["get", estado.modo], 0], "rgba(0,0,0,0)", q[0], RAMPA[0], q[1], RAMPA[1], q[2], RAMPA[2], q[3], RAMPA[3], q[3] * 2, RAMPA[4]],
    "rgba(0,0,0,0)"];
}

function adicionarCamadas() {
  adicionarBase();

  map.addSource("biomas", { type: "geojson", data: "dados/biomas.geojson", attribution: "IBGE" });
  map.addLayer({ id: "biomas-fill", type: "fill", source: "biomas", layout: { visibility: vis("biomas") },
    paint: { "fill-color": ["match", ["get", "bioma"], "Pampa", "#c8d49a", "#8db58a"], "fill-opacity": 0.35 } });
  map.addLayer({ id: "biomas-line", type: "line", source: "biomas", layout: { visibility: vis("biomas") }, paint: { "line-color": "#4c6b3a", "line-width": 1.5, "line-dasharray": [3, 2] } });
  OPAC_BASE["biomas-fill"] = 0.35;

  map.addSource("municipios", { type: "geojson", data: estado.municipios, promoteId: "cd_mun" });
  // Invisível e sempre presente: é quem responde ao clique no município, com ou sem cor.
  map.addLayer({ id: "mun-clique", type: "fill", source: "municipios", paint: { "fill-color": "#000", "fill-opacity": 0 } });
  map.addLayer({ id: "mun-fill", type: "fill", source: "municipios", layout: { visibility: vis("comunidades") },
    paint: { "fill-color": expressaoCor(), "fill-opacity": opacMun() } });

  adicionarCamadasGenericas();

  areaGeojson("assent", "assentamentos.geojson", CORES.assent, 0.3, "INCRA");
  areaGeojson("ucs", "ucs.geojson", CORES.uc, 0.25, "CNUC/MMA");

  map.addSource("sigef", { type: "vector", url: "pmtiles://dados/sigef.pmtiles", attribution: "INCRA/SIGEF" });
  map.addLayer({ id: "sigef-fill", type: "fill", source: "sigef", "source-layer": "sigef", minzoom: 10, layout: { visibility: "none" }, paint: { "fill-color": CORES.sigef, "fill-opacity": 0.12 } });
  map.addLayer({ id: "sigef-line", type: "line", source: "sigef", "source-layer": "sigef", minzoom: 10, layout: { visibility: "none" }, paint: { "line-color": CORES.sigef, "line-width": 0.8 } });
  OPAC_BASE["sigef-fill"] = 0.12;

  map.addSource("car", { type: "raster", tiles: [URL_WMS.car], tileSize: 256, attribution: "SICAR" });
  map.addLayer({ id: "car", type: "raster", source: "car", minzoom: 10, layout: { visibility: "none" }, paint: { "raster-opacity": 0.85 } });
  map.addSource("credito", { type: "raster", tiles: [URL_WMS.credito], tileSize: 256, attribution: "MapBiomas Crédito Rural" });
  map.addLayer({ id: "credito", type: "raster", source: "credito", minzoom: 9, layout: { visibility: "none" }, paint: { "raster-opacity": 0.85 } });

  areaGeojson("reservas", "reservas_indigenas.geojson", CORES.reserva, 0.45, "FUNAI/DNIT/SDR/CEPI");
  areaGeojson("quilombos", "territorios_quilombolas.geojson", CORES.quilombo, 0.45, "INCRA/IBGE");
  areaGeojson("tis", "tis_funai.geojson", CORES.ti, 0.45, "FUNAI");

  map.addSource("prodes", { type: "raster", tiles: [URL_WMS.prodes], tileSize: 256, attribution: "INPE/PRODES" });
  map.addLayer({ id: "prodes", type: "raster", source: "prodes", layout: { visibility: "none" } });

  map.addSource("qpontos", { type: "geojson", data: "dados/quilombolas.geojson", attribution: "INCRA/FCP" });
  map.addLayer({ id: "qpontos", type: "symbol", source: "qpontos", layout: { visibility: vis("qpontos"), ...layoutIcone("etapa", "quilombola") } });
  map.addLayer({ id: "qpontos-rot", type: "symbol", source: "qpontos", minzoom: 10, layout: { visibility: vis("qpontos"), "text-field": ["get", "nome"],
    "text-font": ["Open Sans Semibold"], "text-size": 11, "text-offset": [0, 1.6], "text-anchor": "top" }, paint: { "text-color": "#0d2b3a", "text-halo-color": "#fff", "text-halo-width": 1.5 } });

  map.addSource("focos", { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "INPE/Queimadas" });
  map.addLayer({ id: "focos", type: "circle", source: "focos", layout: { visibility: "none" },
    paint: { "circle-color": "#ff6a00", "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 3, 12, 7], "circle-stroke-color": "#fff", "circle-stroke-width": 1 } });

  map.addLayer({ id: "mun-line", type: "line", source: "municipios", layout: { visibility: vis("limites") },
    paint: { "line-color": corLimites(),
      "line-width": ["interpolate", ["linear"], ["zoom"],
        5, ["case", ["boolean", ["feature-state", "sel"], false], 3, 0.35],
        10, ["case", ["boolean", ["feature-state", "sel"], false], 3.5, 1]] } });

  map.addSource("centros", { type: "geojson", data: "dados/municipios_centros.geojson" });
  map.addLayer({ id: "mun-rotulo", type: "symbol", source: "centros", minzoom: 8, layout: { visibility: vis("limites"),
    "text-field": ["get", "nm_mun"], "text-font": ["Open Sans Semibold"], "text-size": 12 },
  paint: { "text-color": "#192c27", "text-halo-color": "rgba(255,255,255,0.9)", "text-halo-width": 1.4 } });

  for (const id of estado.ligadas) aplicarVisibilidade(id, true);
}

// Camadas "geojson" do config.js (conservação, paisagem e as que vierem): tudo vem da configuração.
const GENERICAS = GRUPOS.flatMap((g) => g.camadas).filter((c) => c.geojson || c.pmtiles);
function adicionarCamadasGenericas() {
  for (const c of GENERICAS) {
    const atrib = c.atrib ?? c.fonte.split(/[,(;:]/)[0].trim();
    // O GeoJSON só é baixado quando a camada é ligada pela primeira vez (ver aplicarVisibilidade).
    map.addSource(c.id, c.pmtiles ? { type: "vector", url: `pmtiles://dados/${c.pmtiles}`, attribution: atrib }
      : { type: "geojson", data: VAZIO, attribution: atrib });
    const deOnde = c.pmtiles ? { source: c.id, "source-layer": c.pmtiles.replace(".pmtiles", ""), minzoom: c.minzoom ?? 0 } : { source: c.id };
    if (c.geom === "ponto" || c.geom === "linha") {
      const id = `${c.id}-${c.geom}`;
      map.addLayer(c.geom === "ponto"
        ? { id, type: "circle", ...deOnde, layout: { visibility: "none" }, paint: { "circle-color": c.preenchimento ?? c.cor,
          "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, c.raio ?? 3, 12, (c.raio ?? 3) * 2.2], "circle-stroke-color": c.linha ?? "#fff", "circle-stroke-width": c.contorno ?? 0.8 } }
        : { id, type: "line", ...deOnde, layout: { visibility: "none" }, paint: { "line-color": c.cor, "line-width": ["interpolate", ["linear"], ["zoom"], 6, 1, 12, 3] } });
      registrarGenerica(c, [id], id);
      continue;
    }
    // O preenchimento existe mesmo transparente: é ele que responde ao clique.
    map.addLayer({ id: `${c.id}-fill`, type: "fill", ...deOnde, layout: { visibility: "none" },
      paint: { "fill-color": c.preenchimento ?? c.cor, "fill-opacity": c.opac ?? 0.35 } });
    map.addLayer({ id: `${c.id}-line`, type: "line", ...deOnde, layout: { visibility: "none" },
      paint: { "line-color": c.linha ?? c.cor, "line-width": ["interpolate", ["linear"], ["zoom"], 5, 0.8 * (c.largura ?? 1), 11, 2.2 * (c.largura ?? 1)],
        ...(c.tracejado ? { "line-dasharray": c.tracejado } : {}) } });
    const ids = [`${c.id}-fill`, `${c.id}-line`];
    OPAC_BASE[`${c.id}-fill`] = c.opac ?? 0.35;
    if (c.rotuloCampo) {
      map.addLayer({ id: `${c.id}-rotulo`, type: "symbol", source: c.id, minzoom: 6, layout: { visibility: "none",
        "text-field": ["get", c.rotuloCampo], "text-font": ["Open Sans Semibold"], "text-size": 11, "symbol-placement": "point" },
      paint: { "text-color": c.linha ?? c.cor, "text-halo-color": "rgba(255,255,255,0.9)", "text-halo-width": 1.4 } });
      ids.push(`${c.id}-rotulo`);
    }
    registrarGenerica(c, ids, `${c.id}-fill`);
  }
}
const VAZIO = { type: "FeatureCollection", features: [] };
const carregadas = new Set();
function registrarGenerica(c, ids, clicavel) {
  IDS[c.id] = ids;
  registrarFicha(clicavel, (p) => htmlPopupGenerico(c.popup, p));
}
// Também usada por retomadas.js: todas as fichas de área saem juntas, num popup só.
function registrarFicha(id, html) {
  POPUPS[id] = html;
  ORDEM_POPUP.push(id);
  map.on("mouseenter", id, () => { if (!medindo) map.getCanvas().style.cursor = "pointer"; });
  map.on("mouseleave", id, () => { if (!medindo) map.getCanvas().style.cursor = ""; });
}
function htmlPopupGenerico(cfg, p) {
  const fmt = (v, f) => (v == null || v === "" ? null
    : f === "ha" ? `${fmtNum(v)} ha` : f === "km2" ? `${fmtNum(v)} km²` : f === "data" ? fmtData(v) : f === "num" ? fmtNum(v) : esc(v));
  return `<h4>${esc(cfg.tipo)}</h4>${p[cfg.nome] ? `<h3>${esc(p[cfg.nome])}</h3>` : ""}` +
    linhas(cfg.campos.map(([r, k, f]) => [r, fmt(p[k], f)])) + (cfg.nota ? `<p class="nota">${esc(cfg.nota)}</p>` : "");
}

function aplicarVisibilidade(id, ligada) {
  if (ligada) estado.ligadas.add(id); else estado.ligadas.delete(id);
  const gen = ligada && !carregadas.has(id) && GENERICAS.find((c) => c.id === id && c.geojson);
  if (gen && map.getSource(id)) { carregadas.add(id); map.getSource(id).setData(`dados/${gen.geojson}`); }
  (IDS[id] ?? []).forEach((l) => map.getLayer(l) && map.setLayoutProperty(l, "visibility", ligada ? "visible" : "none"));
  if (id === "focos" && ligada) carregarFocos();
  if (id === "mapbiomas" && ligada) ativarMapbiomas();
  atualizarArvore();
  desenharLegendaPdf();
}

function aplicarOpacidade(id, f) {
  estado.opac[id] = f;
  for (const l of IDS[id] ?? []) {
    const camada = map.getLayer(l);
    if (!camada) continue;
    if (l === "mun-fill") map.setPaintProperty(l, "fill-opacity", opacMun(f));
    else if (camada.type === "raster") map.setPaintProperty(l, "raster-opacity", (id === "mapbiomas" ? 0.85 : 0.85) * f);
    else if (camada.type === "fill") map.setPaintProperty(l, "fill-opacity", (OPAC_BASE[l] ?? 0.4) * f);
    else if (camada.type === "line") map.setPaintProperty(l, "line-opacity", f);
    else if (camada.type === "circle") { map.setPaintProperty(l, "circle-opacity", f); map.setPaintProperty(l, "circle-stroke-opacity", f); }
    else if (camada.type === "symbol") { map.setPaintProperty(l, "text-opacity", f); map.setPaintProperty(l, "icon-opacity", f); }
  }
}

// ---------------------------------------------------------------- MapBiomas (ao vivo)
let renovandoMb = false;
async function ativarMapbiomas(forcar = false) {
  const ano = estado.anoMb;
  if (forcar) esquecerUrl(ano);
  let url;
  try { url = await urlTiles(ano); } catch (err) { avisar(`O MapBiomas não respondeu agora (${err.message}). Tente de novo em instantes.`); return; }
  if (ano !== estado.anoMb || !estado.ligadas.has("mapbiomas")) return;
  const src = map.getSource("mapbiomas");
  if (src) src.setTiles([url]);
  else {
    map.addSource("mapbiomas", { type: "raster", tiles: [url], tileSize: 256, maxzoom: 14, attribution: `MapBiomas ${COLECAO_MB}` });
    map.addLayer({ id: "mapbiomas", type: "raster", source: "mapbiomas", paint: { "raster-opacity": 0.85 * (estado.opac.mapbiomas ?? 1), "raster-resampling": "nearest" } }, "assent-fill");
  }
  map.setLayoutProperty("mapbiomas", "visibility", "visible");
}
map.on("error", (e) => {
  // Com um ouvinte de "error", o MapLibre deixa de escrever no console: os outros erros seguem para lá.
  if (e.sourceId !== "mapbiomas") { console.error(e.error ?? e); return; }
  if (renovandoMb) return;
  renovandoMb = true;
  ativarMapbiomas(true).finally(() => setTimeout(() => (renovandoMb = false), 30000));
});

// ---------------------------------------------------------------- focos de calor (CSV diário do INPE)
let focosCarregados = false;
async function carregarFocos() {
  if (focosCarregados) return;
  focosCarregados = true;
  const dia = (d) => d.toISOString().slice(0, 10).replaceAll("-", "");
  const dias = [0, 1, 2].map((n) => dia(new Date(Date.now() - n * 86400000)));
  const feats = [];
  const limite = Date.now() - 48 * 3600 * 1000;
  for (const d of dias) {
    try {
      const r = await fetch(URL_FOCOS(d), { signal: sinalComTimeout(20000) });
      if (!r.ok) continue;
      const [cab, ...rows] = (await r.text()).trim().split("\n");
      const c = Object.fromEntries(cab.split(",").map((n, i) => [n.trim(), i]));
      for (const row of rows) {
        const v = row.split(",");
        if (v[c.estado]?.trim() !== "RIO GRANDE DO SUL") continue;
        const quando = v[c.data_hora_gmt]?.trim();
        if (Date.parse(quando.replace(" ", "T") + "Z") < limite) continue;
        feats.push({ type: "Feature", geometry: { type: "Point", coordinates: [+v[c.lon], +v[c.lat]] },
          properties: { quando, satelite: v[c.satelite]?.trim(), municipio: v[c.municipio]?.trim(), bioma: v[c.bioma]?.trim() } });
      }
    } catch { /* um dia sem arquivo não impede os outros */ }
  }
  map.getSource("focos").setData({ type: "FeatureCollection", features: feats });
  avisar(feats.length ? `${feats.length} focos de calor no RS nas últimas 48 h.` : "Nenhum foco de calor no RS nas últimas 48 h (ou o INPE não respondeu).");
}

// ---------------------------------------------------------------- formatação de indicadores
function fmtInd(ind, v) {
  if (v == null || v === "" || Number.isNaN(Number(v))) return "—";
  if (ind.formato === "moeda") return fmtMoeda(v);
  if (ind.formato === "pct") return `${fmtNum(v, ind.casas ?? 1)}%`;
  if (ind.formato === "ha") return `${fmtNum(v, ind.casas ?? 0)} ha`;
  return `${fmtNum(v, ind.casas ?? 0)}${ind.sufixo ?? ""}`;
}
const fmtValor = (v, modo) => fmtInd(INDICADOR.get(modo) ?? { formato: "num" }, v);

// Posição de cada município em cada indicador (só entre os que têm valor > 0).
const ranking = new Map();
function calcularRankings() {
  for (const ind of INDICADORES) {
    const lista = [...estado.porCodigo.values()].filter((m) => Number(m[ind.id]) > 0).sort((a, b) => b[ind.id] - a[ind.id]);
    ranking.set(ind.id, { pos: new Map(lista.map((m, i) => [m.cd_mun, i + 1])), n: lista.length, max: lista.length ? Number(lista[0][ind.id]) : 0,
      total: ind.total === "soma" ? [...estado.porCodigo.values()].reduce((s, m) => s + (Number(m[ind.id]) || 0), 0) : null });
  }
}

// ---------------------------------------------------------------- popups (territórios e serviços)
const popup = new maplibregl.Popup({ maxWidth: "340px", closeButton: true });
const POPUPS = {
  "tis-fill": (p) => `<h4>Terra indígena (FUNAI)</h4><h3>${esc(p.nome)}</h3>` + linhas([
    ["Fase", esc(p.fase)], ["Modalidade", esc(p.modalidade)], ["Povos", esc(p.etnias_oficial)],
    ["Área oficial", p.area_oficial_ha ? `${fmtNum(p.area_oficial_ha)} ha` : null], ["Gestão territorial (IGATI)", esc(p.igati)], ["Entorno", esc(p.entorno)]]),
  "reservas-fill": (p) => `<h4>Reserva indígena</h4><h3>${esc(p.nome)}</h3>` + linhas([
    ["Povos", esc(p.etnias_oficial)], ["Situação", esc(p.situacao)], ["Área", p.area_ha ? `${fmtNum(p.area_ha)} ha` : null],
    ["Documento", esc(p.documento)], ["Origem do limite", esc(p.origem_limite)], ["Gestão territorial (IGATI)", esc(p.igati)], ["Entorno", esc(p.entorno)]]),
  qpontos: (p) => `<h4>Comunidade quilombola</h4><h3>${esc(p.nome)}</h3>` + linhas([
    ["Município", esc(p.municipio)], ["Etapa", esc(p.etapa)], ["Processo no INCRA", esc(p.processo_incra)], ["Território", esc(p.territorio)],
    ["População de referência", p.pop_ref ? `${fmtNum(p.pop_ref)} (${esc(String(p.pop_fonte ?? "").replaceAll("_", " "))})` : null], ["Fonte do ponto", esc(p.fontes)], ["Localização", esc(p.precisao)], ["Entorno", esc(p.entorno)]]),
  "quilombos-fill": (p) => `<h4>Território quilombola</h4><h3>${esc(p.nome)}</h3>` + linhas([
    ["Fase", esc(p.fase)], ["Órgão", esc(p.orgao)], ["Área", p.area_ha ? `${fmtNum(p.area_ha)} ha` : null], ["Entorno", esc(p.entorno)]]),
  "assent-fill": (p) => `<h4>Assentamento (INCRA)</h4><h3>${esc(p.nome)}</h3>` + linhas([
    ["Município", esc(p.municipio)], ["Famílias", fmtNum(p.familias)], ["Capacidade", fmtNum(p.capacidade)],
    ["Área", p.area_ha ? `${fmtNum(p.area_ha)} ha` : null], ["Fase", esc(p.fase)], ["Criação", fmtData(p.data_criacao)]]),
  "ucs-fill": (p) => `<h4>Unidade de conservação</h4><h3>${esc(p.nome)}</h3>` + linhas([
    ["Categoria", esc(p.categoria)], ["Grupo", esc(p.grupo)], ["Esfera", esc(p.esfera)], ["Criação", esc(p.ano_criacao)]]),
  "sigef-fill": (p) => `<h4>Imóvel certificado (SIGEF)</h4>` + linhas([
    ["Código do imóvel", esc(p.codigo_imo)], ["Situação", esc(p.situacao_i)], ["Status", p.status !== p.situacao_i ? esc(p.status) : null],
    ["Área da parcela", p.area_ha ? `${fmtNum(p.area_ha, 1)} ha` : null], ["Aprovação", fmtData(p.data_aprov)],
    ["Município", esc(estado.porCodigo.get(String(p.municipio_))?.nm_mun ?? p.municipio_)]]),
  focos: (p) => `<h4>Foco de calor (INPE)</h4>` + linhas([
    ["Detectado em", `${fmtData(p.quando)} ${esc(String(p.quando).slice(11, 16))} UTC`], ["Satélite", esc(p.satelite)],
    ["Município", esc(p.municipio)], ["Bioma", esc(p.bioma)]]),
};
const ORDEM_POPUP = ["focos", "qpontos", "tis-fill", "reservas-fill", "quilombos-fill", "ucs-fill", "assent-fill", "sigef-fill"];

async function consultarCar(e) {
  const p = map.project(e.lngLat);
  const b = map.getBounds();
  const c = map.getCanvas();
  const url = `${SERVICOS.car.base}?service=WMS&version=1.1.1&request=GetFeatureInfo&layers=${SERVICOS.car.camada}&query_layers=${SERVICOS.car.camada}` +
    `&styles=&srs=EPSG:4326&bbox=${b.getWest()},${b.getSouth()},${b.getEast()},${b.getNorth()}&width=${c.clientWidth}&height=${c.clientHeight}` +
    `&x=${Math.round(p.x)}&y=${Math.round(p.y)}&info_format=application/json&feature_count=3`;
  const d = await buscarJson(url, 15000);
  return d.features.map(({ properties: q }) => `<h4>Imóvel rural (CAR)</h4>` + linhas([
    ["Código", esc(q.cod_imovel)], ["Área", `${fmtNum(q.area, 1)} ha`], ["Módulos fiscais", fmtNum(q.m_fiscal, 2)],
    ["Situação", { AT: "Ativo", PE: "Pendente", SU: "Suspenso", CA: "Cancelado" }[q.status_imovel] ?? esc(q.status_imovel)],
    ["Condição", esc(q.condicao)], ["Tipo", { IRU: "Imóvel rural", AST: "Assentamento", PCT: "Povos e comunidades tradicionais" }[q.tipo_imovel] ?? esc(q.tipo_imovel)],
    ["Inscrição", fmtData(q.dat_criacao)]])).join("<hr>");
}

let medindo = false;
map.on("click", async (e) => {
  if (medindo) return;
  const camadas = ORDEM_POPUP.filter((id) => map.getLayer(id) && map.getLayoutProperty(id, "visibility") !== "none");
  const vistos = new Set();
  const partes = [];
  // Ponto de retomada ou de TI em estudo: a ficha é a de retomadas.js, senão sairiam duas sobrepostas.
  const pontos = ["pr-ret", "pr-est"].filter((id) => map.getLayer(id));
  const temPonto = pontos.length && map.queryRenderedFeatures(e.point, { layers: pontos }).length;
  for (const f of temPonto ? [] : map.queryRenderedFeatures(e.point, { layers: camadas })) {
    const chave = `${f.layer.id}|${JSON.stringify(f.properties).slice(0, 120)}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    const ficha = POPUPS[f.layer.id](f.properties);
    if (ficha) partes.push(ficha);
  }
  // O município clicado vai para o painel de indicadores.
  const mun = map.getLayer("mun-clique") ? map.queryRenderedFeatures(e.point, { layers: ["mun-clique"] })[0] : null;
  if (mun) selecionarMunicipio(mun.properties.cd_mun, false);

  if (temPonto) { popup.remove(); return; }

  const carLigado = estado.ligadas.has("car") && map.getZoom() >= 10;
  const mbLigado = estado.ligadas.has("mapbiomas") && map.getLayer("mapbiomas");
  if (!partes.length && !carLigado && !mbLigado) { popup.remove(); return; }
  const blocos = [partes.join("<hr>"), mbLigado ? `<div class="pop-mb"><em>Consultando o MapBiomas…</em></div>` : "",
    carLigado ? `<div class="pop-car"><em>Consultando o CAR…</em></div>` : ""].filter(Boolean);
  popup.setLngLat(e.lngLat).setHTML(`<div class="pop">${blocos.join("<hr>")}</div>`).addTo(map);

  if (mbLigado) {
    const ano = estado.anoMb;
    classeNoPonto(ano, e.lngLat, map.getZoom())
      .then((c) => (c
        ? `<h4>MapBiomas ${ano} (${COLECAO_MB})</h4><div class="mb-classe"><i style="background:${c.cor}"></i><b>${esc(c.rotulo)}</b></div>` +
          `<p class="nota">${esc(c.grupo)}. Leitura no pixel de ~${fmtNum(c.metros)} m${c.metros > 40 ? "; aproxime para mais detalhe" : ""}.</p>`
        : `<h4>MapBiomas ${ano}</h4><p class="nota">Sem classe neste ponto.</p>`))
      .catch((err) => `<p class="nota">O MapBiomas não respondeu (${esc(err.message)}).</p>`)
      .then((html) => { const a = popup.getElement()?.querySelector(".pop-mb"); if (a) a.innerHTML = html; });
  }
  if (carLigado) {
    let html;
    try { html = await consultarCar(e); } catch (err) { html = `<p class="nota">O serviço do CAR não respondeu agora (${esc(err.message)}).</p>`; }
    const alvo = popup.getElement()?.querySelector(".pop-car");
    if (alvo) alvo.outerHTML = html || "";
  }
});
for (const id of [...ORDEM_POPUP, "mun-clique"]) {
  map.on("mouseenter", id, () => { if (!medindo) map.getCanvas().style.cursor = "pointer"; });
  map.on("mouseleave", id, () => { if (!medindo) map.getCanvas().style.cursor = ""; });
}

// ---------------------------------------------------------------- seleção de município
function enquadrarMunicipio(cd) {
  const f = estado.porCodigo.get(cd);
  const coords = f.geom.flat(Infinity);
  let [o, s, l, n] = [180, 90, -180, -90];
  for (let i = 0; i < coords.length; i += 2) { o = Math.min(o, coords[i]); l = Math.max(l, coords[i]); s = Math.min(s, coords[i + 1]); n = Math.max(n, coords[i + 1]); }
  map.fitBounds([[o, s], [l, n]], { padding: 40, maxZoom: 11 });
}
function selecionarMunicipio(cd, enquadrar = true) {
  if (estado.selecionado && map.getSource("municipios")) map.setFeatureState({ source: "municipios", id: estado.selecionado }, { sel: false });
  estado.selecionado = cd && estado.porCodigo.has(cd) ? cd : null;
  if (estado.selecionado) {
    map.setFeatureState({ source: "municipios", id: estado.selecionado }, { sel: true });
    if (enquadrar) enquadrarMunicipio(estado.selecionado);
    abrirPainel("p-ind");
  }
  desenharFicha();
}

// ---------------------------------------------------------------- painel de indicadores
function barra(v, max) {
  const pct = max > 0 && v > 0 ? Math.max(2, Math.min(100, (100 * v) / max)) : 0;
  return `<span class="barra" aria-hidden="true"><i style="width:${pct}%"></i></span>`;
}
function graficoSerie(serie, dados) {
  const anos = Object.keys(dados ?? {}).sort();
  if (!anos.length) return "";
  const max = Math.max(...anos.map((a) => dados[a]));
  const parcial = estado.creditoMeta?.ultimo_ano_parcial ? anos[anos.length - 1] : null;
  return `<figure class="serie"><figcaption>${esc(serie.rotulo)}</figcaption><div class="colunas">` +
    anos.map((a) => `<div class="col" title="${a}: ${esc(fmtInd(serie, dados[a]))}"><span class="v">${esc(fmtInd(serie, dados[a]).replace("R$ ", ""))}</span>` +
      `<i style="height:${max ? Math.max(2, (100 * dados[a]) / max) : 0}%"${a === parcial ? ' class="parcial"' : ""}></i><span class="a">${a.slice(2)}${a === parcial ? "*" : ""}</span></div>`).join("") +
    `</div>${parcial ? `<p class="nota">* ${parcial} ainda em andamento.</p>` : ""}</figure>`;
}
function serieRS(id) {
  const soma = {};
  for (const s of estado.series.values()) for (const [a, v] of Object.entries(s[id] ?? {})) soma[a] = (soma[a] ?? 0) + v;
  return soma;
}

const temasAbertos = new Set(["povos", "credito"]);
function secoesTemas(m) {
  return TEMAS.map((t) => {
    const inds = INDICADORES.filter((i) => i.tema === t.id && !i.destaque);
    const linhasInd = inds.map((ind) => {
      const r = ranking.get(ind.id);
      const v = m ? m[ind.id] : r.total;
      if (v == null || (m == null && r.total == null)) return "";
      const pos = m && Number(v) > 0 && r.pos.get(m.cd_mun) ? `<small>${r.pos.get(m.cd_mun)}º de ${r.n}</small>` : "";
      return `<div class="ind"><div class="ind-l"><span>${esc(ind.rotulo)}</span>${pos}</div><b>${esc(fmtInd(ind, v))}</b>` +
        (m ? barra(Number(v) || 0, r.max) : "") + (ind.nota ? `<p class="nota">${esc(ind.nota)}</p>` : "") + `</div>`;
    }).join("");
    const series = SERIES.filter((s) => s.tema === t.id).map((s) => graficoSerie(s, m ? estado.series.get(m.cd_mun)?.[s.id] : serieRS(s.id))).join("");
    if (!linhasInd && !series) return "";
    return `<details class="tema" data-tema="${t.id}"${temasAbertos.has(t.id) ? " open" : ""}><summary>${esc(t.titulo)}</summary>${linhasInd}${series}</details>`;
  }).join("");
}

function destaques(m) {
  const inds = INDICADORES.filter((i) => i.destaque);
  return `<div class="destaques">` + inds.map((ind) => {
    const v = m ? m[ind.id] : ranking.get(ind.id).total;
    return `<div><b>${esc(fmtInd(ind, v))}</b><span>${esc(ind.rotulo.replace("Comunidades ", "comunidades "))}</span></div>`;
  }).join("") + `</div>`;
}

function topMunicipios() {
  const campo = estado.modo;
  const lista = [...estado.porCodigo.values()]
    .filter((f) => (f[campo] ?? 0) > 0 && (!estado.etnia || f.etnias.includes(estado.etnia)))
    .sort((a, b) => (b[campo] ?? 0) - (a[campo] ?? 0));
  return `<details class="tema" data-tema="_top" open><summary>Municípios com mais: ${esc(MODOS[campo].rotulo.toLowerCase())}${estado.etnia ? ` · ${esc(estado.etnia)}` : ""}</summary>` +
    `<ol class="top">` + lista.slice(0, 10).map((f) => `<li><button type="button" data-cd="${esc(f.cd_mun)}"><span>${esc(f.nm_mun)}</span><b>${esc(fmtValor(f[campo], campo))}</b></button></li>`).join("") +
    `</ol><p class="nota">${lista.length} municípios com valor. Clique num nome ou no mapa para ver a ficha.</p></details>`;
}

function desenharFicha() {
  const el = document.getElementById("ficha");
  const m = estado.selecionado ? estado.porCodigo.get(estado.selecionado) : null;
  // guarda quais temas estão abertos
  el.querySelectorAll("details.tema[data-tema]").forEach((d) => (d.open ? temasAbertos.add(d.dataset.tema) : temasAbertos.delete(d.dataset.tema)));
  document.getElementById("ind-titulo").textContent = m ? m.nm_mun : "Rio Grande do Sul";
  if (!m) {
    el.innerHTML = `<p class="nota topo">Totais do estado. Clique num município para ver a ficha dele.</p>` + destaques(null) + topMunicipios() + secoesTemas(null);
    return;
  }
  const semPop = (n, com, rot) => (n > com ? `<p class="nota">${n - com} de ${n} comunidades ${rot} sem população conhecida (fora da soma).</p>` : "");
  el.innerHTML =
    `<div class="ficha-nav"><button type="button" class="sec" id="voltar-rs">← Rio Grande do Sul</button><button type="button" class="sec" id="zoom-mun">Aproximar</button></div>` +
    destaques(m) +
    (m.etnias ? `<div class="povos">${m.etnias.split(", ").map((e) => `<span>${esc(e)}</span>`).join("")}</div>` : "") +
    (m.n_total ? "" : `<p class="nota">Nenhuma comunidade indígena ou quilombola registrada na base para este município.</p>`) +
    semPop(m.n_ind, m.com_pop_ind, "indígenas") + semPop(m.n_qui, m.com_pop_qui, "quilombolas") +
    secoesTemas(m);
}
document.getElementById("ficha").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-cd]");
  if (b) return selecionarMunicipio(b.dataset.cd);
  if (e.target.id === "voltar-rs") { selecionarMunicipio(null); map.fitBounds(BBOX_RS, { padding: 24 }); }
  if (e.target.id === "zoom-mun") enquadrarMunicipio(estado.selecionado);
});

// ---------------------------------------------------------------- árvore de camadas
function legendaCoropletico() {
  const m = MODOS[estado.modo];
  const q = m.quebras;
  const f = (v) => fmtValor(v, estado.modo);
  const faixa = (a, b) => (m.unidade === "R$" ? (a <= 1 ? `até ${f(b + 1)}` : `${f(a)}–${f(b + 1)}`) : b > a ? `${f(a)}–${f(b)}` : f(a));
  const faixas = [faixa(q[0], q[1] - 1), faixa(q[1], q[2] - 1), faixa(q[2], q[3] - 1), faixa(q[3], q[3] * 2 - 1), `${f(q[3] * 2)} ou mais`];
  return `<div class="leg"><div class="leg-t">${esc(m.rotulo)}${estado.etnia ? ` · povo ${esc(estado.etnia)}` : ""}</div>` +
    RAMPA.map((c, i) => `<span><i style="background:${c}"></i>${esc(faixas[i])}</span>`).join("") + `</div>`;
}
function legendaMapbiomas() {
  return `<div class="mb-ctl">` +
    `<label>Ano <b id="mb-ano-txt">${estado.anoMb}</b><input type="range" id="mb-ano" min="${ANOS_MB.min}" max="${ANOS_MB.max}" step="1" value="${estado.anoMb}" aria-label="Ano do MapBiomas"></label>` +
    `<details><summary>Classes</summary>` + LEGENDA_MB.map((g) => `<div class="mb-g">${esc(g.grupo)}</div><ul>` +
      g.classes.map((c) => `<li><i style="background:${c.cor}"></i>${esc(c.rotulo)}</li>`).join("") + `</ul>`).join("") + `</details></div>`;
}

function montarArvore() {
  const el = document.getElementById("arvore");
  el.innerHTML = GRUPOS.map((g, gi) => `<details class="grupo" ${gi < 2 || g.camadas.some((c) => estado.ligadas.has(c.id)) ? "open" : ""}><summary>${esc(g.titulo)}</summary>` +
    g.camadas.map((c) => `<div class="camada" data-id="${c.id}">` +
      `<div class="c-linha"><label><input type="checkbox" data-camada="${c.id}"${estado.ligadas.has(c.id) ? " checked" : ""}>` +
      (c.cor ? `<i class="sw" style="--c:${c.cor}"></i>` : `<i class="sw rampa"></i>`) + `<span>${esc(c.rotulo)}</span></label>` +
      `<button type="button" class="ic mini" data-mais="${c.id}" aria-expanded="false" aria-label="Opções de ${esc(c.rotulo)}" title="Transparência e fonte">⋯</button></div>` +
      (c.minzoom ? `<small class="zoom-aviso" data-minzoom="${c.minzoom}">Visível ao aproximar o mapa</small>` : "") +
      `<div class="c-leg" data-leg="${c.id}"></div>` +
      `<div class="c-mais" data-mais-de="${c.id}" hidden><label>Transparência<input type="range" min="0.1" max="1" step="0.05" value="${estado.opac[c.id] ?? 1}" data-opac="${c.id}"></label>` +
      `<small>Fonte: ${esc(c.fonte)}</small></div></div>`).join("") + `</details>`).join("") +
    `<details class="grupo" open><summary>Mapa de fundo</summary><div class="bases">` + Object.entries(BASES).map(([k, b]) =>
      `<label><input type="radio" name="base" value="${k}"${k === estado.base ? " checked" : ""}><span>${esc(b.rotulo)}</span></label>`).join("") + `</div></details>`;

  el.addEventListener("change", (e) => {
    const t = e.target;
    if (t.dataset.camada) aplicarVisibilidade(t.dataset.camada, t.checked);
    else if (t.name === "base") trocarBase(t.value);
    else if (t.id === "mb-ano") {
      estado.anoMb = +t.value;
      if (!estado.ligadas.has("mapbiomas")) aplicarVisibilidade("mapbiomas", true); else ativarMapbiomas();
      desenharLegendaPdf();
    }
  });
  el.addEventListener("input", (e) => {
    const t = e.target;
    if (t.dataset.opac) aplicarOpacidade(t.dataset.opac, +t.value);
    if (t.id === "mb-ano") document.getElementById("mb-ano-txt").textContent = t.value;
  });
  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-mais]");
    if (!b) return;
    const caixa = el.querySelector(`[data-mais-de="${b.dataset.mais}"]`);
    caixa.hidden = !caixa.hidden;
    b.setAttribute("aria-expanded", !caixa.hidden);
  });
  map.on("zoomend", atualizarAvisosZoom);
  atualizarArvore();
}
// Legendas aparecem embaixo de cada camada ligada.
function atualizarArvore() {
  document.querySelectorAll("[data-camada]").forEach((c) => (c.checked = estado.ligadas.has(c.dataset.camada)));
  document.querySelectorAll("[data-leg]").forEach((el) => {
    const id = el.dataset.leg;
    const on = estado.ligadas.has(id);
    const cfg = CAMADAS.get(id);
    if (cfg?.legenda) el.innerHTML = on ? `<div class="leg">${cfg.legenda.map(([cor, r]) => `<span><i style="background:${cor}"></i>${esc(r)}</span>`).join("")}</div>` : "";
    else if (id === "comunidades") el.innerHTML = on ? legendaCoropletico() : "";
    else if (id === "mapbiomas") { if (on && !el.querySelector("#mb-ano")) el.innerHTML = legendaMapbiomas(); if (!on) el.innerHTML = ""; }
  });
  atualizarAvisosZoom();
}
function atualizarAvisosZoom() {
  const z = map.getZoom();
  document.querySelectorAll(".zoom-aviso").forEach((el) => {
    const id = el.closest("[data-id]").dataset.id;
    el.hidden = !estado.ligadas.has(id) || z >= +el.dataset.minzoom;
  });
}
// Limites municipais: claros sobre o satélite, escuros sobre os fundos claros; rosa no selecionado.
function corLimites() {
  return ["case", ["boolean", ["feature-state", "sel"], false], CORES.ir, BASES[estado.base].escuro ? "rgba(255,255,255,0.6)" : "#6b7b74"];
}
function trocarBase(nome) {
  estado.base = nome;
  if (map.getLayer("mun-line")) map.setPaintProperty("mun-line", "line-color", corLimites());
  Object.keys(BASES).forEach((k) => map.getLayer(`base-${k}`) && map.setLayoutProperty(`base-${k}`, "visibility", k === nome ? "visible" : "none"));
}

// Legenda oculta, usada pelo gerador de PDF. Muda sempre junto com a legenda visível do mapa.
function desenharLegendaPdf() {
  sincronizarModo();
  desenharLegendaMapa();
  const el = document.getElementById("legenda");
  const partes = [];
  if (estado.ligadas.has("comunidades")) partes.push(legendaCoropletico().replace('class="leg-t"', 'class="lg-t"'));
  const outras = GRUPOS.flatMap((g) => g.camadas).filter((c) => c.cor && estado.ligadas.has(c.id) && !["limites", "mapbiomas", "qpontos"].includes(c.id));
  partes.push(SITUACOES.map((s) => `<span><i style="background:${s.cor}"></i>${esc(s.rotulo)}</span>`).join(""));
  partes.push(outras.map((c) => `<span><i style="background:${c.cor}"></i>${esc(c.rotulo)}</span>`).join(""));
  if (estado.ligadas.has("mapbiomas")) partes.push(`<span><i style="background:#d6bc74"></i>MapBiomas ${estado.anoMb} (${COLECAO_MB})</span>`);
  el.innerHTML = partes.join("");
}

// ---------------------------------------------------------------- ferramentas do topo
function montarSeletores() {
  const modo = document.getElementById("modo");
  modo.innerHTML = `<option value="">Nenhum (só limites)</option>` + TEMAS.map((t) => {
    const ops = Object.entries(MODOS).filter(([, m]) => m.tema === t.id);
    return ops.length ? `<optgroup label="${esc(t.titulo)}">${ops.map(([k, m]) => `<option value="${k}">${esc(m.rotulo)}</option>`).join("")}</optgroup>` : "";
  }).join("");
  sincronizarModo();
  modo.addEventListener("change", () => (modo.value ? aplicarModo(modo.value) : aplicarVisibilidade("comunidades", false)));
  const etnia = document.getElementById("etnia");
  etnia.innerHTML = `<option value="">Todos</option>` + ETNIAS.map((n) => `<option${n === estado.etnia ? " selected" : ""}>${esc(n)}</option>`).join("");
  etnia.addEventListener("change", () => aplicarEtnia(etnia.value || null));
}
// O seletor mostra "Nenhum" quando a cor dos municípios está desligada (também pela árvore de camadas).
function sincronizarModo() {
  document.getElementById("modo").value = estado.ligadas.has("comunidades") ? estado.modo : "";
}
function aplicarModo(modo) {
  estado.modo = modo;
  if (map.getLayer("mun-fill")) map.setPaintProperty("mun-fill", "fill-color", expressaoCor());
  if (!estado.ligadas.has("comunidades")) aplicarVisibilidade("comunidades", true);
  atualizarArvore();
  desenharLegendaPdf();
  desenharFicha();
}
function aplicarEtnia(etnia) {
  estado.etnia = etnia;
  // Voltar para "Todos" não liga a cor de quem estava vendo só os limites.
  if (!etnia && !estado.ligadas.has("comunidades")) return desenharFicha();
  if (etnia && ["n_qui", "pop_qui"].includes(estado.modo)) return aplicarModo("n_ind");
  aplicarModo(estado.modo);
}

function montarBusca() {
  const input = document.getElementById("busca");
  const lista = document.getElementById("sugestoes");
  let itens = [];
  let ativo = -1;
  const fechar = () => { lista.hidden = true; input.setAttribute("aria-expanded", "false"); ativo = -1; };
  const escolher = (cd) => { input.value = estado.porCodigo.get(cd).nm_mun; fechar(); selecionarMunicipio(cd); };
  const marcar = () => [...lista.children].forEach((li, i) => li.setAttribute("aria-selected", i === ativo));
  input.addEventListener("input", debounce(() => {
    const q = semAcento(input.value.trim());
    if (q.length < 2) return fechar();
    itens = [...estado.porCodigo.values()].filter((f) => semAcento(f.nm_mun).includes(q))
      .sort((a, b) => semAcento(a.nm_mun).indexOf(q) - semAcento(b.nm_mun).indexOf(q)).slice(0, 8);
    lista.innerHTML = itens.length
      ? itens.map((f, i) => `<li role="option" id="sug-${i}" data-cd="${esc(f.cd_mun)}">${esc(f.nm_mun)}<span>${f.n_total ? `${f.n_total} comunidade${f.n_total > 1 ? "s" : ""}` : ""}</span></li>`).join("")
      : `<li class="vazio" aria-disabled="true">Nenhum município com esse nome</li>`;
    lista.hidden = false;
    input.setAttribute("aria-expanded", "true");
    ativo = -1;
  }, 120));
  lista.addEventListener("mousedown", (e) => { const li = e.target.closest("li[data-cd]"); if (li) { e.preventDefault(); escolher(li.dataset.cd); } });
  input.addEventListener("keydown", (e) => {
    if (lista.hidden || !itens.length) return;
    if (e.key === "ArrowDown") { ativo = (ativo + 1) % itens.length; marcar(); e.preventDefault(); }
    else if (e.key === "ArrowUp") { ativo = (ativo - 1 + itens.length) % itens.length; marcar(); e.preventDefault(); }
    else if (e.key === "Enter") { escolher(itens[Math.max(ativo, 0)].cd_mun); e.preventDefault(); }
    else if (e.key === "Escape") fechar();
  });
  input.addEventListener("blur", () => setTimeout(fechar, 150));
}

function montarMenus() {
  // Menus suspensos genéricos: botão com aria-controls abre/fecha; clique fora ou Esc fecha.
  document.querySelectorAll(".menu-wrap > button[aria-controls]").forEach((b) => {
    const menu = document.getElementById(b.getAttribute("aria-controls"));
    b.addEventListener("click", (e) => { e.stopPropagation(); const abrir = menu.hidden; fecharMenus(); menu.hidden = !abrir; b.setAttribute("aria-expanded", abrir); });
  });
  document.addEventListener("click", (e) => { if (!e.target.closest(".menu")) fecharMenus(); });
  document.addEventListener("keydown", (e) => { if (e.key === "Escape") fecharMenus(); });
}
function fecharMenus() {
  document.querySelectorAll(".menu").forEach((m) => (m.hidden = true));
  document.querySelectorAll(".menu-wrap > button[aria-expanded]").forEach((b) => b.setAttribute("aria-expanded", "false"));
}

// ---------------------------------------------------------------- painéis laterais
const estreito = () => innerWidth < 900;
function abrirPainel(id, abrir = true) {
  const p = document.getElementById(id);
  p.classList.toggle("fechado", !abrir);
  p.inert = !abrir; // recolhido não recebe foco do teclado
  const alca = document.querySelector(`.alca[data-painel="${id}"]`);
  alca.setAttribute("aria-expanded", abrir);
  alca.title = `${abrir ? "Recolher" : "Abrir"} ${alca.textContent.toLowerCase()}`;
  // A legenda do mapa só faz falta quando a árvore de camadas (que já tem legenda) está recolhida.
  if (id === "p-camadas") document.getElementById("q-legenda").hidden = abrir;
  // No celular, só um painel aberto por vez.
  if (abrir && estreito()) for (const outro of ["p-camadas", "p-ind"]) if (outro !== id) abrirPainel(outro, false);
  setTimeout(() => map.resize(), 220);
}
function montarPaineis() {
  document.querySelectorAll("[data-painel]").forEach((b) => b.addEventListener("click", () => {
    const p = document.getElementById(b.dataset.painel);
    abrirPainel(b.dataset.painel, p.classList.contains("fechado"));
  }));
  // O mapa abre livre: painéis e quadros recolhidos.
  abrirPainel("p-camadas", false);
  abrirPainel("p-ind", false);
  // Quadros sobre o mapa: um aberto por vez.
  const quadros = document.getElementById("quadros");
  quadros.addEventListener("click", (e) => {
    const b = e.target.closest(".q-cab");
    if (b) abrirQuadro(b, b.getAttribute("aria-expanded") !== "true");
  });
}
function abrirQuadro(botao, abrir) {
  document.querySelectorAll("#quadros .q-cab").forEach((b) => {
    const on = b === botao && abrir;
    b.setAttribute("aria-expanded", on);
    document.getElementById(b.getAttribute("aria-controls")).hidden = !on;
  });
}
// Legenda compacta do mapa: cor dos municípios e camadas ligadas.
function desenharLegendaMapa() {
  const item = (cor, r) => `<span><i style="background:${cor}"></i>${esc(r)}</span>`;
  const partes = [legendaIcones()];
  if (estado.ligadas.has("comunidades")) partes.push(legendaCoropletico());
  const outras = [...CAMADAS.values()].filter((c) => c.cor && estado.ligadas.has(c.id) && !["limites", "mapbiomas", "qpontos"].includes(c.id));
  const simples = outras.filter((c) => !c.legenda);
  if (simples.length) partes.push(`<div class="leg">${simples.map((c) => item(c.cor, c.rotulo)).join("")}</div>`);
  outras.filter((c) => c.legenda).forEach((c) => partes.push(`<div class="leg"><div class="leg-t">${esc(c.rotulo)}</div>${c.legenda.map(([cor, r]) => item(cor, r)).join("")}</div>`));
  if (estado.ligadas.has("mapbiomas")) partes.push(LEGENDA_MB.map((g) => `<div class="leg"><div class="leg-t">MapBiomas ${estado.anoMb} · ${esc(g.grupo)}</div>${g.classes.map((c) => item(c.cor, c.rotulo)).join("")}</div>`).join(""));
  document.getElementById("q-legenda-corpo").innerHTML = partes.join("") || `<p class="nota">Nenhuma camada ligada.</p>`;
}

// ---------------------------------------------------------------- status, link, PDF, sobre, embed
function montarStatus() {
  const coord = document.getElementById("st-coord");
  const zoom = document.getElementById("st-zoom");
  const g = (v, pos, neg) => `${Math.abs(v).toFixed(5)}° ${v >= 0 ? pos : neg}`;
  map.on("mousemove", (e) => (coord.textContent = `${g(e.lngLat.lat, "N", "S")}  ${g(e.lngLat.lng, "L", "O")}`));
  const z = () => (zoom.textContent = `zoom ${map.getZoom().toFixed(1)}`);
  map.on("zoom", z);
  z();
}

function urlDaVista() {
  const u = new URL(location.href);
  u.search = "";
  u.searchParams.set("camadas", [...estado.ligadas].join(","));
  u.searchParams.set("modo", estado.modo);
  u.searchParams.set("base", estado.base);
  if (estado.etnia) u.searchParams.set("etnia", estado.etnia);
  if (estado.ligadas.has("mapbiomas")) u.searchParams.set("ano", estado.anoMb);
  if (MODO_EMBED) u.searchParams.set("embed", "1");
  if (estado.selecionado) u.searchParams.set("mun", estado.selecionado);
  const c = map.getCenter();
  u.hash = `${map.getZoom().toFixed(2)}/${c.lat.toFixed(4)}/${c.lng.toFixed(4)}`;
  return u.href;
}

function montarAcoes() {
  document.getElementById("btn-link").addEventListener("click", async () => {
    const url = urlDaVista();
    try { await navigator.clipboard.writeText(url); avisar("Link copiado. Quem abrir verá este mesmo recorte do mapa."); }
    catch { prompt("Copie o link:", url); }
  });
  document.getElementById("btn-imprimir").addEventListener("click", async () => {
    desenharLegendaPdf();
    const { imprimir } = await import("./impressao.js");
    imprimir(map, { titulo: estado.selecionado ? `Territórios tradicionais do RS · ${estado.porCodigo.get(estado.selecionado).nm_mun}` : "Territórios tradicionais do RS", estado });
  });
  document.getElementById("f-extensao").addEventListener("click", () => map.fitBounds(BBOX_RS, { padding: 24 }));
  const sobre = document.getElementById("sobre");
  document.getElementById("btn-sobre").addEventListener("click", () => sobre.showModal());
  document.getElementById("fechar-sobre").addEventListener("click", () => sobre.close());
  sobre.addEventListener("click", (e) => { if (e.target === sobre) sobre.close(); });

  const medir = iniciarMedicao(map, document.getElementById("medida"), (ativo) => {
    medindo = ativo;
    map.getCanvas().style.cursor = ativo ? "crosshair" : "";
    if (ativo) popup.remove();
  });
  document.getElementById("menu-medir").addEventListener("click", (e) => {
    const b = e.target.closest("[data-medir]");
    if (!b) return;
    if (b.dataset.medir === "limpar") medir.limpar(); else medir.comecar(b.dataset.medir);
    fecharMenus();
  });

  if (MODO_EMBED) {
    const a = document.getElementById("tela-cheia");
    a.hidden = false;
    a.href = location.href.replace(/([?&])embed=1&?/, "$1");
    a.addEventListener("click", () => { const u = new URL(urlDaVista()); u.searchParams.delete("embed"); a.href = u.href; });
  }
}

function montarFontes(r) {
  document.getElementById("fontes").innerHTML = GRUPOS.flatMap((g) => g.camadas)
    .map((c) => `<li><b>${esc(c.rotulo)}:</b> ${esc(c.fonte)}</li>`).join("") +
    `<li><b>Fundos:</b> OpenStreetMap; Esri World Imagery.</li><li>Base de comunidades: ${esc(r.fonte_bdg)}.</li>` +
    (estado.creditoMeta ? `<li>Crédito rural consultado em ${esc(fmtData(estado.creditoMeta.consultado_em))}.</li>` : "");
}

// ---------------------------------------------------------------- início
async function iniciar() {
  montarPaineis();
  let resumo;
  try {
    [estado.municipios, resumo] = await Promise.all([buscarJson("dados/municipios.geojson"), buscarJson("dados/resumo.json")]);
  } catch (err) {
    avisar("Não foi possível carregar os dados do mapa. Recarregue a página.", 20000);
    throw err;
  }
  // Arquivos opcionais de indicadores, juntados aos municípios pelo código IBGE.
  const [credito, extra] = await Promise.all([
    buscarJson("dados/credito_rural.json").catch(() => null),
    buscarJson("dados/indicadores_extra.json").catch(() => null),
  ]);
  if (credito) estado.creditoMeta = credito._meta;
  for (const f of estado.municipios.features) {
    const cd = f.properties.cd_mun;
    const c = credito?.[cd];
    if (c) {
      const { cr_por_ano, ...resto } = c;
      Object.assign(f.properties, resto, { cr_tiq_volume: (c.cr_ti_volume || 0) + (c.cr_quilombo_volume || 0) });
      estado.series.set(cd, { cr_por_ano });
    }
    if (extra?.[cd]) Object.assign(f.properties, extra[cd]);
  }
  // Indicador sem dado nenhum não aparece (ex.: crédito se o arquivo faltar).
  for (const ind of [...INDICADORES]) {
    if (!estado.municipios.features.some((f) => f.properties[ind.id] != null)) {
      INDICADORES.splice(INDICADORES.indexOf(ind), 1);
      delete MODOS[ind.id];
    }
  }
  if (!MODOS[estado.modo]) estado.modo = "n_total";

  const centros = await buscarJson("dados/municipios_centros.geojson").catch(() => ({ features: [] }));
  const centroPor = new Map(centros.features.map((f) => [f.properties.cd_mun, f.geometry.coordinates]));
  for (const f of estado.municipios.features) {
    estado.porCodigo.set(f.properties.cd_mun, { ...f.properties, geom: f.geometry.coordinates, centro: centroPor.get(f.properties.cd_mun) });
  }
  calcularRankings();
  montarFontes(resumo);
  montarSeletores();
  montarArvore();
  montarBusca();
  montarMenus();
  montarAcoes();
  montarStatus();
  desenharFicha();

  const icones = prepararIcones();
  const iniciarMapa = async () => {
    (await icones)(map);
    adicionarCamadas();
    desenharLegendaPdf();
    // Retomadas e regularização fundiária (pontos, mosaico e filtros por processo)
    import("./retomadas.js").then((m) => m.iniciar(map, { registrarFicha, linhas, ligada: (id) => estado.ligadas.has(id) })).catch(() => {});
    const cd = params.get("mun");
    if (cd && estado.porCodigo.has(cd)) selecionarMunicipio(cd, !location.hash);
    if (location.hash) {
      const [z, lat, lng] = location.hash.slice(1).split("/").map(Number);
      if ([z, lat, lng].every(Number.isFinite)) map.jumpTo({ zoom: z, center: [lng, lat] });
    }
  };
  if (map.loaded()) iniciarMapa(); else map.once("load", iniciarMapa);
}
iniciar();

if (params.get("debug") === "1") window.__mapa = map;
