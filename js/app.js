// Mapa dos Territórios Tradicionais do RS — ponto de entrada.
import { BASES, BBOX_RS, CORES, ETNIAS, GRUPOS, MODOS, RAMPA, SERVICOS, URL_FOCOS, URL_WMS } from "./config.js";
import { avisar, buscarJson, debounce, esc, fmtData, fmtMoeda, fmtNum, linhas, semAcento, sinalComTimeout } from "./util.js";
import { ANOS as ANOS_MB, COLECAO as COLECAO_MB, GRUPOS_LEGENDA as LEGENDA_MB, classeNoPonto, esquecerUrl, urlTiles } from "./mapbiomas.js";

// ---------------------------------------------------------------- estado e link
const params = new URLSearchParams(location.search);
// ?embed=1 — dentro do iframe do site da AEPIM: painel começa recolhido e há um link para a tela cheia.
const MODO_EMBED = params.get("embed") === "1";
if (MODO_EMBED) document.body.classList.add("embed");
const estado = {
  base: BASES[params.get("base")] ? params.get("base") : "satelite",
  modo: MODOS[params.get("modo")] ? params.get("modo") : "n_total",
  etnia: ETNIAS.includes(params.get("etnia")) ? params.get("etnia") : null,
  anoMb: Math.min(ANOS_MB.max, Math.max(ANOS_MB.min, Number(params.get("ano")) || ANOS_MB.max)),
  opacMb: 0.8,
  ligadas: new Set(params.has("camadas")
    ? params.get("camadas").split(",").map((s) => s.trim()).filter(Boolean)
    : GRUPOS.flatMap((g) => g.camadas.filter((c) => c.inicial).map((c) => c.id))),
  municipios: null,    // FeatureCollection
  porCodigo: new Map(),
};

const protocolo = new pmtiles.Protocol();
maplibregl.addProtocol("pmtiles", protocolo.tile);

const map = new maplibregl.Map({
  container: "mapa",
  style: { version: 8, sources: {}, layers: [], glyphs: "https://demotiles.maplibre.org/font/{fontstack}/{range}.pbf" },
  bounds: BBOX_RS,
  fitBoundsOptions: { padding: paddingMapa() },
  maxBounds: [[-62, -37], [-45, -24]],
  attributionControl: { compact: true },
  preserveDrawingBuffer: true, // para a impressão ler o canvas
  locale: { "NavigationControl.ZoomIn": "Aproximar", "NavigationControl.ZoomOut": "Afastar", "NavigationControl.ResetBearing": "Norte para cima" },
});
map.addControl(new maplibregl.NavigationControl({ visualizePitch: false }), "top-right");
map.addControl(new maplibregl.ScaleControl({ unit: "metric" }), "bottom-right");

function paddingMapa() {
  const estreito = innerWidth <= 700 || (MODO_EMBED && innerWidth < 1000);
  return estreito ? { top: 20, bottom: 20, left: 20, right: 20 } : { top: 30, bottom: 30, left: 380, right: 60 };
}

// ---------------------------------------------------------------- camadas
// Ordem de desenho: base → biomas → coroplético → fundiário → territórios → pressões → limites → rótulos
const IDS = {
  comunidades: ["mun-fill"],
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
const vis = (id) => (estado.ligadas.has(id) ? "visible" : "none");

function adicionarBase() {
  for (const [nome, b] of Object.entries(BASES)) {
    if (!b.tiles) continue;
    map.addSource(`base-${nome}`, { type: "raster", tiles: b.tiles, tileSize: 256, maxzoom: b.maxzoom, attribution: b.atrib });
    map.addLayer({ id: `base-${nome}`, type: "raster", source: `base-${nome}`, layout: { visibility: nome === estado.base ? "visible" : "none" },
      paint: nome === "satelite" ? { "raster-saturation": -0.25, "raster-brightness-max": 0.92 } : { "raster-saturation": -0.6 } });
  }
}

function areaGeojson(id, arquivo, cor, opac = 0.35, atrib) {
  map.addSource(id, { type: "geojson", data: `dados/${arquivo}`, attribution: atrib });
  map.addLayer({ id: `${id}-fill`, type: "fill", source: id, layout: { visibility: "none" }, paint: { "fill-color": cor, "fill-opacity": opac } });
  map.addLayer({ id: `${id}-line`, type: "line", source: id, layout: { visibility: "none" }, paint: { "line-color": cor, "line-width": ["interpolate", ["linear"], ["zoom"], 6, 0.8, 12, 2] } });
}

// Expressão "step" com 5 classes: 0 = transparente; depois RAMPA[0..4].
function expressaoCor() {
  const q = MODOS[estado.modo].quebras;
  const filtro = estado.etnia ? ["in", estado.etnia, ["get", "etnias"]] : true;
  return ["case", filtro,
    ["step", ["coalesce", ["get", estado.modo], 0], "rgba(0,0,0,0)", q[0], RAMPA[0], q[1], RAMPA[1], q[2], RAMPA[2], q[3], RAMPA[3] , q[3] * 2, RAMPA[4]],
    "rgba(0,0,0,0)"];
}

function adicionarCamadas() {
  adicionarBase();

  map.addSource("biomas", { type: "geojson", data: "dados/biomas.geojson", attribution: "IBGE" });
  map.addLayer({ id: "biomas-fill", type: "fill", source: "biomas", layout: { visibility: vis("biomas") },
    paint: { "fill-color": ["match", ["get", "bioma"], "Pampa", "#c8d49a", "#8db58a"], "fill-opacity": 0.35 } });
  map.addLayer({ id: "biomas-line", type: "line", source: "biomas", layout: { visibility: vis("biomas") }, paint: { "line-color": "#4c6b3a", "line-width": 1.5, "line-dasharray": [3, 2] } });

  map.addSource("municipios", { type: "geojson", data: estado.municipios, promoteId: "cd_mun" });
  map.addLayer({ id: "mun-fill", type: "fill", source: "municipios", layout: { visibility: vis("comunidades") },
    // De perto, o coroplético fica claro para deixar ver o terreno e os imóveis.
    paint: { "fill-color": expressaoCor(), "fill-opacity": ["interpolate", ["linear"], ["zoom"], 6, 0.78, 9, 0.55, 11, 0.25] } });

  areaGeojson("assent", "assentamentos.geojson", CORES.assent, 0.3, "INCRA");
  areaGeojson("ucs", "ucs.geojson", CORES.uc, 0.25, "CNUC/MMA");

  map.addSource("sigef", { type: "vector", url: "pmtiles://dados/sigef.pmtiles", attribution: "INCRA/SIGEF" });
  map.addLayer({ id: "sigef-fill", type: "fill", source: "sigef", "source-layer": "sigef", minzoom: 10, layout: { visibility: "none" }, paint: { "fill-color": CORES.sigef, "fill-opacity": 0.12 } });
  map.addLayer({ id: "sigef-line", type: "line", source: "sigef", "source-layer": "sigef", minzoom: 10, layout: { visibility: "none" }, paint: { "line-color": CORES.sigef, "line-width": 0.8 } });

  map.addSource("car", { type: "raster", tiles: [URL_WMS.car], tileSize: 256, attribution: "SICAR" });
  map.addLayer({ id: "car", type: "raster", source: "car", minzoom: 10, layout: { visibility: "none" }, paint: { "raster-opacity": 0.85 } });

  map.addSource("credito", { type: "raster", tiles: [URL_WMS.credito], tileSize: 256, attribution: "MapBiomas Crédito Rural" });
  map.addLayer({ id: "credito", type: "raster", source: "credito", minzoom: 9, layout: { visibility: "none" }, paint: { "raster-opacity": 0.85 } });

  areaGeojson("reservas", "reservas_sema.geojson", CORES.reserva, 0.45, "SEMA-RS");
  areaGeojson("quilombos", "territorios_quilombolas.geojson", CORES.quilombo, 0.45, "INCRA/IBGE");
  areaGeojson("tis", "tis_funai.geojson", CORES.ti, 0.45, "FUNAI");

  map.addSource("prodes", { type: "raster", tiles: [URL_WMS.prodes], tileSize: 256, attribution: "INPE/PRODES" });
  map.addLayer({ id: "prodes", type: "raster", source: "prodes", layout: { visibility: "none" } });

  map.addSource("focos", { type: "geojson", data: { type: "FeatureCollection", features: [] }, attribution: "INPE/Queimadas" });
  map.addLayer({ id: "focos", type: "circle", source: "focos", layout: { visibility: "none" },
    paint: { "circle-color": "#ff6a00", "circle-radius": ["interpolate", ["linear"], ["zoom"], 5, 3, 12, 7], "circle-stroke-color": "#fff", "circle-stroke-width": 1 } });

  map.addLayer({ id: "mun-line", type: "line", source: "municipios", layout: { visibility: vis("limites") },
    paint: { "line-color": ["case", ["boolean", ["feature-state", "sel"], false], CORES.ir, "#5e5246"],
      "line-width": ["interpolate", ["linear"], ["zoom"],
        5, ["case", ["boolean", ["feature-state", "sel"], false], 3, 0.3],
        10, ["case", ["boolean", ["feature-state", "sel"], false], 3.5, 1]] } });

  map.addSource("centros", { type: "geojson", data: "dados/municipios_centros.geojson" });
  map.addLayer({ id: "mun-rotulo", type: "symbol", source: "centros", minzoom: 8, layout: { visibility: vis("limites"),
    "text-field": ["get", "nm_mun"], "text-font": ["Open Sans Semibold"], "text-size": 12 },
  paint: { "text-color": "#2b2118", "text-halo-color": "rgba(255,255,255,0.85)", "text-halo-width": 1.4 } });

  for (const id of estado.ligadas) aplicarVisibilidade(id, true);
}

function aplicarVisibilidade(id, ligada) {
  if (ligada) estado.ligadas.add(id); else estado.ligadas.delete(id);
  (IDS[id] ?? []).forEach((l) => map.getLayer(l) && map.setLayoutProperty(l, "visibility", ligada ? "visible" : "none"));
  if (id === "focos" && ligada) carregarFocos();
  if (id === "mapbiomas" && ligada) ativarMapbiomas();
  desenharLegenda();
}

// ---------------------------------------------------------------- MapBiomas (ao vivo)
// A fonte só é criada quando a camada é ligada: a URL dos tiles vem da API na hora.
let renovandoMb = false;
async function ativarMapbiomas(forcar = false) {
  const ano = estado.anoMb;
  if (forcar) esquecerUrl(ano);
  let url;
  try {
    url = await urlTiles(ano);
  } catch (err) {
    avisar(`O MapBiomas não respondeu agora (${err.message}). Tente de novo em instantes.`);
    return;
  }
  if (ano !== estado.anoMb || !estado.ligadas.has("mapbiomas")) return; // trocou no meio do caminho
  const src = map.getSource("mapbiomas");
  if (src) src.setTiles([url]);
  else {
    map.addSource("mapbiomas", { type: "raster", tiles: [url], tileSize: 256, maxzoom: 14,
      attribution: `MapBiomas ${COLECAO_MB}` });
    map.addLayer({ id: "mapbiomas", type: "raster", source: "mapbiomas", paint: { "raster-opacity": estado.opacMb, "raster-resampling": "nearest" } }, "assent-fill");
  }
  map.setLayoutProperty("mapbiomas", "visibility", "visible");
}
// URL expirada do Earth Engine → pede outra uma vez.
map.on("error", (e) => {
  if (e.sourceId !== "mapbiomas" || renovandoMb) return;
  renovandoMb = true;
  ativarMapbiomas(true).finally(() => setTimeout(() => (renovandoMb = false), 30000));
});

// ---------------------------------------------------------------- focos de calor (CSV diário do INPE)
let focosCarregados = false;
async function carregarFocos() {
  if (focosCarregados) return;
  focosCarregados = true;
  const dia = (d) => d.toISOString().slice(0, 10).replaceAll("-", "");
  const hoje = new Date();
  const dias = [0, 1, 2].map((n) => dia(new Date(hoje - n * 86400000)));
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

// ---------------------------------------------------------------- popups
const popup = new maplibregl.Popup({ maxWidth: "340px", closeButton: true });

function htmlMunicipio(p) {
  const semPop = (n, com) => (n > com ? `<p class="nota">${n - com} de ${n} sem população conhecida (fora da soma).</p>` : "");
  return `<h3>${esc(p.nm_mun)}</h3>` +
    (p.n_total ? linhas([
      ["Comunidades indígenas", fmtNum(p.n_ind)],
      ["População indígena (ref.)", p.n_ind ? fmtNum(p.pop_ind) : null],
      ["Comunidades quilombolas", fmtNum(p.n_qui)],
      ["População quilombola (ref.)", p.n_qui ? fmtNum(p.pop_qui) : null],
      ["Povos indígenas", p.etnias ? esc(p.etnias) : null],
      ["Retomadas", p.n_li ? `${fmtNum(p.n_retomadas)} de ${fmtNum(p.n_li)} localidades IBGE` : null],
    ]) + semPop(p.n_ind, p.com_pop_ind) + semPop(p.n_qui, p.com_pop_qui)
      : `<p class="nota">Nenhuma comunidade indígena ou quilombola registrada na base.</p>`) +
    htmlCredito(p);
}

function htmlCredito(p) {
  if (p.cr_volume == null) return "";
  const m = estado.creditoMeta ?? {};
  const pct = (v) => (p.cr_volume ? ` (${fmtNum((100 * v) / p.cr_volume, 1)}%)` : "");
  return `<div class="pop-cr"><h4>Crédito rural ${esc(m.periodo ?? "")} · MapBiomas</h4>` + linhas([
    ["Total contratado", fmtMoeda(p.cr_volume)],
    ["Operações", fmtNum(p.cr_operacoes)],
    ["Em área com alerta de desmatamento", p.cr_alerta_volume ? `${fmtMoeda(p.cr_alerta_volume)}${pct(p.cr_alerta_volume)}` : "nenhum"],
    ["Sobre terra indígena", p.cr_ti_volume ? `${fmtMoeda(p.cr_ti_volume)} · ${fmtNum(p.cr_ti_area_ha)} ha` : null],
    ["Sobre território quilombola", p.cr_quilombo_volume ? `${fmtMoeda(p.cr_quilombo_volume)} · ${fmtNum(p.cr_quilombo_area_ha)} ha` : null],
    ["Sobre unidade de conservação", p.cr_uc_volume ? fmtMoeda(p.cr_uc_volume) : null],
    ["Sobre área embargada", p.cr_embargo_volume ? fmtMoeda(p.cr_embargo_volume) : null],
    ["PRONAF (agricultura familiar)", p.cr_pronaf_pct != null ? `${fmtNum(p.cr_pronaf_pct, 1)}% do valor` : null],
    ["Principal produto", p.cr_produto ? esc(p.cr_produto.toLowerCase()) : null],
  ]) + (m.ultimo_ano_parcial ? `<p class="nota">O último ano ainda está em andamento.</p>` : "") + `</div>`;
}

const POPUPS = {
  "tis-fill": (p) => `<h4>Terra indígena (FUNAI)</h4><h3>${esc(p.nome)}</h3>` + linhas([
    ["Fase", esc(p.fase)], ["Modalidade", esc(p.modalidade)], ["Povos", esc(p.etnias_oficial)],
    ["Área oficial", p.area_oficial_ha ? `${fmtNum(p.area_oficial_ha)} ha` : null]]),
  "reservas-fill": (p) => `<h4>Reserva indígena (SEMA-RS)</h4><h3>${esc(p.nome)}</h3>` + linhas([
    ["Povos", esc(p.etnias_oficial)], ["Área", p.area_ha ? `${fmtNum(p.area_ha)} ha` : null]]),
  "quilombos-fill": (p) => `<h4>Território quilombola</h4><h3>${esc(p.nome)}</h3>` + linhas([
    ["Fase", esc(p.fase)], ["Órgão", esc(p.orgao)], ["Área", p.area_ha ? `${fmtNum(p.area_ha)} ha` : null]]),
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
const ORDEM_POPUP = ["focos", "tis-fill", "reservas-fill", "quilombos-fill", "ucs-fill", "assent-fill", "sigef-fill"];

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

map.on("click", async (e) => {
  const camadas = ORDEM_POPUP.filter((id) => map.getLayer(id) && map.getLayoutProperty(id, "visibility") === "visible");
  const achadas = map.queryRenderedFeatures(e.point, { layers: camadas });
  const vistos = new Set();
  const partes = [];
  for (const f of achadas) {
    const chave = `${f.layer.id}|${JSON.stringify(f.properties).slice(0, 120)}`;
    if (vistos.has(chave)) continue;
    vistos.add(chave);
    partes.push(POPUPS[f.layer.id](f.properties));
  }
  const mun = estado.ligadas.has("comunidades") || estado.ligadas.has("limites")
    ? map.queryRenderedFeatures(e.point, { layers: ["mun-fill", "mun-line"].filter((l) => map.getLayoutProperty(l, "visibility") === "visible") })[0]
    : null;
  const carLigado = estado.ligadas.has("car") && map.getZoom() >= 10;
  const mbLigado = estado.ligadas.has("mapbiomas") && map.getLayer("mapbiomas");
  if (!partes.length && !mun && !carLigado && !mbLigado) return;

  const munHtml = mun ? `<div class="pop-mun">${htmlMunicipio(estado.porCodigo.get(mun.properties.cd_mun) ?? mun.properties)}</div>` : "";
  const carHtml = carLigado ? `<div class="pop-car"><em>Consultando o CAR…</em></div>` : "";
  const mbHtml = mbLigado ? `<div class="pop-mb"><em>Consultando o MapBiomas…</em></div>` : "";
  const blocos = [partes.join("<hr>"), mbHtml, carHtml, munHtml].filter(Boolean);
  popup.setLngLat(e.lngLat).setHTML(`<div class="pop">${blocos.join("<hr>")}</div>`).addTo(map);
  if (mun) selecionarMunicipio(mun.properties.cd_mun, false);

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
popup.on("close", () => selecionarMunicipio(null, false));

for (const id of [...ORDEM_POPUP, "mun-fill"]) {
  map.on("mouseenter", id, () => (map.getCanvas().style.cursor = "pointer"));
  map.on("mouseleave", id, () => (map.getCanvas().style.cursor = ""));
}

// ---------------------------------------------------------------- seleção de município, busca, filtro
let selecionado = null;
function selecionarMunicipio(cd, enquadrar = true) {
  if (selecionado) map.setFeatureState({ source: "municipios", id: selecionado }, { sel: false });
  selecionado = cd;
  if (!cd) return;
  map.setFeatureState({ source: "municipios", id: cd }, { sel: true });
  if (enquadrar) {
    const f = estado.porCodigo.get(cd);
    const coords = f.geom.flat(Infinity);
    let [o, s, l, n] = [180, 90, -180, -90];
    for (let i = 0; i < coords.length; i += 2) { o = Math.min(o, coords[i]); l = Math.max(l, coords[i]); s = Math.min(s, coords[i + 1]); n = Math.max(n, coords[i + 1]); }
    map.fitBounds([[o, s], [l, n]], { padding: paddingMapa(), maxZoom: 11 });
    popup.setLngLat(f.centro).setHTML(`<div class="pop"><div class="pop-mun">${htmlMunicipio(f)}</div></div>`).addTo(map);
  }
}

function montarBusca() {
  const input = document.getElementById("busca");
  const lista = document.getElementById("sugestoes");
  let itens = [];
  let ativo = -1;
  const fechar = () => { lista.hidden = true; input.setAttribute("aria-expanded", "false"); ativo = -1; };
  const escolher = (cd) => { const f = estado.porCodigo.get(cd); input.value = f.nm_mun; fechar(); selecionarMunicipio(cd); fecharPainelNoCelular(); };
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

function montarFiltroEtnia() {
  const el = document.getElementById("filtro-etnia");
  el.innerHTML = ETNIAS.map((n) => `<button type="button" class="chip" aria-pressed="${n === estado.etnia}" data-etnia="${esc(n)}">${esc(n)}</button>`).join("");
  el.addEventListener("click", (e) => {
    const b = e.target.closest("[data-etnia]");
    if (!b) return;
    aplicarEtnia(estado.etnia === b.dataset.etnia ? null : b.dataset.etnia);
  });
  document.getElementById("limpar-filtro").addEventListener("click", () => aplicarEtnia(null));
}

function aplicarEtnia(etnia) {
  estado.etnia = etnia;
  document.querySelectorAll("[data-etnia]").forEach((b) => b.setAttribute("aria-pressed", b.dataset.etnia === etnia));
  if (etnia && ["n_qui", "pop_qui"].includes(estado.modo)) aplicarModo("n_ind");
  else map.setPaintProperty("mun-fill", "fill-color", expressaoCor());
  if (!estado.ligadas.has("comunidades")) { aplicarVisibilidade("comunidades", true); sincronizarCheckboxes(); }
  montarRanking();
  desenharLegenda();
}

const fmtValor = (v, modo) => (MODOS[modo]?.unidade === "R$" ? fmtMoeda(v) : fmtNum(v));

function montarRanking() {
  const campo = estado.modo;
  const lista = [...estado.porCodigo.values()]
    .filter((f) => (f[campo] ?? 0) > 0 && (!estado.etnia || f.etnias.includes(estado.etnia)))
    .sort((a, b) => (b[campo] ?? 0) - (a[campo] ?? 0));
  const el = document.getElementById("ranking");
  const titulo = `${MODOS[campo].rotulo}${estado.etnia ? ` · povo ${estado.etnia}` : ""}`;
  el.innerHTML = `<li class="rk-tit">${esc(titulo)} <span>${lista.length} municípios</span></li>` +
    lista.slice(0, 40).map((f) => `<li><button type="button" data-cd="${esc(f.cd_mun)}"><span>${esc(f.nm_mun)}</span><b>${fmtValor(f[campo], campo)}</b></button></li>`).join("") +
    (lista.length > 40 ? `<li class="nota">e mais ${lista.length - 40}. Use a busca para os demais.</li>` : "");
}
document.getElementById("ranking").addEventListener("click", (e) => {
  const b = e.target.closest("button[data-cd]");
  if (b) { selecionarMunicipio(b.dataset.cd); fecharPainelNoCelular(); }
});

// ---------------------------------------------------------------- painel de camadas
function montarPainel() {
  const sec = document.getElementById("sec-camadas");
  const opcaoModo = Object.entries(MODOS).map(([k, m]) => `<option value="${k}"${k === estado.modo ? " selected" : ""}>${esc(m.rotulo)}</option>`).join("");
  sec.innerHTML = GRUPOS.map((g) => `<fieldset class="grupo"><legend>${esc(g.titulo)}</legend>` + g.camadas.map((c) =>
    `<label class="op"><input type="checkbox" data-camada="${c.id}"${estado.ligadas.has(c.id) ? " checked" : ""}>` +
    (c.cor ? `<i class="sw" style="--c:${c.cor}"></i>` : `<i class="sw rampa"></i>`) +
    `<span>${esc(c.rotulo)}${c.minzoom ? `<small class="zoom-aviso" data-minzoom="${c.minzoom}">aproxime o mapa para ver</small>` : ""}` +
    `<small class="fonte">${esc(c.fonte)}</small></span></label>` +
    (c.tipo === "coropletico" ? `<label class="modo">Colorir por <select id="modo">${opcaoModo}</select></label>` : "") +
    (c.tipo === "mapbiomas" ? controlesMapbiomas() : "")).join("") + `</fieldset>`).join("") +
    `<fieldset class="grupo"><legend>Mapa de fundo</legend>` + Object.entries(BASES).map(([k, b]) =>
      `<label class="op"><input type="radio" name="base" value="${k}"${k === estado.base ? " checked" : ""}><span>${esc(b.rotulo)}</span></label>`).join("") + `</fieldset>`;

  // Ano: aplica ao soltar o controle (cada ano é uma chamada à API).
  const anoEl = sec.querySelector("#mb-ano");
  const anoTxt = sec.querySelector("#mb-ano-txt");
  anoEl.addEventListener("input", () => (anoTxt.textContent = anoEl.value));
  sec.querySelector("#mb-opac").addEventListener("input", (e) => {
    estado.opacMb = +e.target.value;
    if (map.getLayer("mapbiomas")) map.setPaintProperty("mapbiomas", "raster-opacity", estado.opacMb);
  });

  sec.addEventListener("change", (e) => {
    const t = e.target;
    if (t.id === "mb-ano") {
      estado.anoMb = +t.value;
      if (!estado.ligadas.has("mapbiomas")) { aplicarVisibilidade("mapbiomas", true); sincronizarCheckboxes(); }
      else ativarMapbiomas();
      desenharLegenda();
      return;
    }
    if (t.dataset.camada) aplicarVisibilidade(t.dataset.camada, t.checked);
    else if (t.name === "base") trocarBase(t.value);
    else if (t.id === "modo") aplicarModo(t.value);
  });
  map.on("zoomend", atualizarAvisosZoom);
  atualizarAvisosZoom();
}
function controlesMapbiomas() {
  return `<div class="mb-ctl">` +
    `<label>Ano <b id="mb-ano-txt">${estado.anoMb}</b><input type="range" id="mb-ano" min="${ANOS_MB.min}" max="${ANOS_MB.max}" step="1" value="${estado.anoMb}" aria-label="Ano do MapBiomas"></label>` +
    `<label>Opacidade<input type="range" id="mb-opac" min="0.2" max="1" step="0.05" value="${estado.opacMb}"></label>` +
    `<details><summary>Classes</summary>` + LEGENDA_MB.map((g) => `<div class="mb-g">${esc(g.grupo)}</div><ul>` +
      g.classes.map((c) => `<li><i style="background:${c.cor}"></i>${esc(c.rotulo)}</li>`).join("") + `</ul>`).join("") + `</details></div>`;
}
function sincronizarCheckboxes() {
  document.querySelectorAll("[data-camada]").forEach((c) => (c.checked = estado.ligadas.has(c.dataset.camada)));
}
function atualizarAvisosZoom() {
  const z = map.getZoom();
  document.querySelectorAll(".zoom-aviso").forEach((el) => (el.hidden = z >= +el.dataset.minzoom));
}
function trocarBase(nome) {
  estado.base = nome;
  Object.keys(BASES).forEach((k) => map.getLayer(`base-${k}`) && map.setLayoutProperty(`base-${k}`, "visibility", k === nome ? "visible" : "none"));
}
function aplicarModo(modo) {
  estado.modo = modo;
  const sel = document.getElementById("modo");
  if (sel) sel.value = modo;
  map.setPaintProperty("mun-fill", "fill-color", expressaoCor());
  montarRanking();
  desenharLegenda();
}

// ---------------------------------------------------------------- legenda
function desenharLegenda() {
  const el = document.getElementById("legenda");
  const partes = [];
  if (estado.ligadas.has("comunidades")) {
    const m = MODOS[estado.modo];
    const q = m.quebras;
    const f = (v) => fmtValor(v, estado.modo);
    // Em R$ a faixa mostra as quebras redondas ("R$ 100 mil–R$ 1 mi"), não o valor −1.
    const faixa = (a, b) => (m.unidade === "R$" ? (a <= 1 ? `até ${f(b + 1)}` : `${f(a)}–${f(b + 1)}`) : b > a ? `${f(a)}–${f(b)}` : f(a));
    const faixas = [faixa(q[0], q[1] - 1), faixa(q[1], q[2] - 1), faixa(q[2], q[3] - 1), faixa(q[3], q[3] * 2 - 1), `${f(q[3] * 2)} ou mais`];
    partes.push(`<div class="lg-t">${esc(m.rotulo)}${estado.etnia ? ` · ${esc(estado.etnia)}` : ""}</div><div class="lg-rampa">` +
      RAMPA.map((c, i) => `<span><i style="background:${c}"></i>${faixas[i]}</span>`).join("") + `</div>`);
  }
  if (estado.ligadas.has("mapbiomas")) {
    const principais = ["Formação Florestal", "Formação Campestre", "Campo Alagado e Área Pantanosa", "Pastagem", "Soja", "Arroz", "Silvicultura", "Mosaico de Usos", "Área Urbanizada", "Rio, Lago e Oceano"];
    const itens = LEGENDA_MB.flatMap((g) => g.classes).filter((c) => principais.includes(c.rotulo));
    partes.push(`<div class="lg-t">MapBiomas ${estado.anoMb}</div><div class="lg-itens lg-mb">` +
      itens.map((c) => `<span><i style="--c:${c.cor};background:${c.cor}"></i>${esc(c.rotulo)}</span>`).join("") + `</div>`);
  }
  const outras = GRUPOS.flatMap((g) => g.camadas).filter((c) => c.cor && estado.ligadas.has(c.id) && !["limites", "mapbiomas"].includes(c.id));
  if (outras.length) partes.push(`<div class="lg-itens">${outras.map((c) => `<span><i style="--c:${c.cor}"></i>${esc(c.rotulo)}</span>`).join("")}</div>`);
  el.innerHTML = partes.join("");
  el.hidden = !partes.length;
}

// ---------------------------------------------------------------- link compartilhável
function urlDaVista() {
  const u = new URL(location.href);
  u.search = "";
  u.searchParams.set("camadas", [...estado.ligadas].join(","));
  u.searchParams.set("modo", estado.modo);
  u.searchParams.set("base", estado.base);
  if (estado.etnia) u.searchParams.set("etnia", estado.etnia);
  if (estado.ligadas.has("mapbiomas")) u.searchParams.set("ano", estado.anoMb);
  if (MODO_EMBED) u.searchParams.set("embed", "1");
  if (selecionado) u.searchParams.set("mun", selecionado);
  const c = map.getCenter();
  u.hash = `${map.getZoom().toFixed(2)}/${c.lat.toFixed(4)}/${c.lng.toFixed(4)}`;
  return u.href;
}
document.getElementById("btn-link").addEventListener("click", async () => {
  const url = urlDaVista();
  try { await navigator.clipboard.writeText(url); avisar("Link copiado. Quem abrir verá este mesmo recorte do mapa."); }
  catch { prompt("Copie o link:", url); }
});

// ---------------------------------------------------------------- painel: abas, recolher, números, fontes
function montarAbas() {
  const abas = [...document.querySelectorAll("[role=tab]")];
  abas.forEach((a) => a.addEventListener("click", () => {
    abas.forEach((b) => { const sel = b === a; b.setAttribute("aria-selected", sel); document.getElementById(b.getAttribute("aria-controls")).hidden = !sel; });
  }));
  const btn = document.getElementById("recolher");
  btn.addEventListener("click", () => {
    const aberto = btn.getAttribute("aria-expanded") === "true";
    btn.setAttribute("aria-expanded", !aberto);
    btn.textContent = aberto ? "+" : "−";
    btn.title = aberto ? "Abrir o painel" : "Recolher o painel";
    document.getElementById("painel").classList.toggle("recolhido", aberto);
  });
  if (innerWidth <= 700 || (MODO_EMBED && innerWidth < 1000)) btn.click();
  if (MODO_EMBED) {
    const a = document.createElement("a");
    a.id = "tela-cheia";
    a.target = "_blank";
    a.rel = "noopener";
    a.textContent = "Abrir em tela cheia ↗";
    // A URL é montada no clique, com a vista atual e sem o embed.
    a.href = location.href.replace(/([?&])embed=1&?/, "$1");
    a.addEventListener("click", () => {
      const u = new URL(urlDaVista());
      u.searchParams.delete("embed");
      a.href = u.href;
    });
    document.body.append(a);
  }
}
function fecharPainelNoCelular() {
  const btn = document.getElementById("recolher");
  if (innerWidth <= 700 && btn.getAttribute("aria-expanded") === "true") btn.click();
}

function montarNumeros(r) {
  document.getElementById("numeros").innerHTML = [
    [fmtNum(r.comunidades_indigenas), "comunidades indígenas"],
    [fmtNum(r.comunidades_quilombolas), "comunidades quilombolas"],
    [fmtNum(r.retomadas), "retomadas indígenas"],
  ].map(([n, t]) => `<div><dt>${n}</dt><dd>${t}</dd></div>`).join("");
  document.getElementById("fontes").innerHTML = GRUPOS.flatMap((g) => g.camadas)
    .map((c) => `<li><b>${esc(c.rotulo)}:</b> ${esc(c.fonte)}</li>`).join("") +
    `<li><b>Fundos:</b> OpenStreetMap; Esri World Imagery.</li><li class="nota">Base de comunidades: ${esc(r.fonte_bdg)}.</li>`;
}

// ---------------------------------------------------------------- impressão (carrega o jsPDF só quando usada)
document.getElementById("btn-imprimir").addEventListener("click", async () => {
  const { imprimir } = await import("./impressao.js");
  imprimir(map, { titulo: "Territórios Tradicionais do RS", legenda: document.getElementById("legenda"), estado });
});

// ---------------------------------------------------------------- início
async function iniciar() {
  montarAbas();
  let resumo;
  try {
    [estado.municipios, resumo] = await Promise.all([buscarJson("dados/municipios.geojson"), buscarJson("dados/resumo.json")]);
  } catch (err) {
    avisar("Não foi possível carregar os dados do mapa. Recarregue a página.", 20000);
    throw err;
  }
  // Crédito rural: arquivo à parte (pipeline 03), juntado aqui aos municípios. Sem ele o mapa segue.
  const credito = await buscarJson("dados/credito_rural.json").catch(() => null);
  if (credito) {
    estado.creditoMeta = credito._meta;
    for (const f of estado.municipios.features) {
      const c = credito[f.properties.cd_mun];
      if (c) Object.assign(f.properties, c, { cr_tiq_volume: (c.cr_ti_volume || 0) + (c.cr_quilombo_volume || 0), cr_por_ano: undefined });
    }
  } else {
    Object.keys(MODOS).filter((k) => k.startsWith("cr_")).forEach((k) => delete MODOS[k]);
  }
  const centros = await buscarJson("dados/municipios_centros.geojson").catch(() => ({ features: [] }));
  const centroPor = new Map(centros.features.map((f) => [f.properties.cd_mun, f.geometry.coordinates]));
  for (const f of estado.municipios.features) {
    estado.porCodigo.set(f.properties.cd_mun, { ...f.properties, geom: f.geometry.coordinates, centro: centroPor.get(f.properties.cd_mun) });
  }
  montarNumeros(resumo);
  montarPainel();
  montarFiltroEtnia();
  montarBusca();
  montarRanking();

  const iniciarMapa = () => {
    adicionarCamadas();
    desenharLegenda();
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

if (new URLSearchParams(location.search).get("debug") === "1") window.__mapa = map;
