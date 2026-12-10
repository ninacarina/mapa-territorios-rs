// Retomadas indígenas e regularização fundiária: pontos das retomadas + mosaico de polígonos + TIs em estudo (FUNAI),
// com filtros por processo (ACT MPI 01/2024, estudo FUNAI, situação do GT, conflito judicial). Dados: dados/retomadas.geojson,
// dados/mosaico.geojson e dados/tis_em_estudo.geojson, gerados a partir do BDG RS fundiário (scripts 47, 50 e 53).
const D = "dados/";
const COR_COND = [
  ["Imóvel do Estado ocupado — na lista da FUNAI (IT 27/2025) / ACT MPI 01/2024", "#8e24aa"],
  ["Retomada ou área doada com limite próprio", "#2e7d32"],
  ["Dentro de TI em estudo ou com GT/RCID da FUNAI", "#f9a825"],
  ["Terra particular cedida à comunidade", "#00897b"],
  ["Ponto dentro de imóvel particular (CAR/SIGEF)", "#c62828"],
  ["Até 5 km de uma TI em estudo da FUNAI", "#ef6c00"],
  ["Sem informação fundiária no BDG", "#757575"],
];
const COR_TIPO = { ti_oficial: "#b5502b", reserva_indigena: "#d98a3d", territorio_quilombola: "#5b3f8c", retomada_com_limite: "#2e7d32",
  area_doada: "#2e7d32", ti_compilada: "#a1887f", proposta_ti: "#e91e63", limite_aldeia: "#455a64", area_uso_aldeia: "#00838f",
  perimetro_ti_ligado_aldeia: "#9e9e9e", candidato_imovel_estadual_car: "#ff00ff", imovel_car_aldeia: "#ff00ff" };
const GT = ["GT ativo", "GT parado", "RCID concluído", "Em estudo (situação do GT a confirmar)", "Em qualificação (FUNAI)", "Delimitada (aguarda portaria)", "Demanda de estudo", "Sem estudo registrado"];
const esc = (s) => String(s ?? "").replace(/[&<>"]/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;" }[c]));
const linha = (k, v) => (v === null || v === undefined || v === "" || v === false ? "" : `<tr><th>${k}</th><td>${v === true ? "sim" : esc(v)}</td></tr>`);

const TIPO = { ti_oficial: "Terra indígena", reserva_indigena: "Reserva indígena", territorio_quilombola: "Território quilombola", retomada_com_limite: "Retomada com limite",
  area_doada: "Área doada", ti_compilada: "Terra indígena (base compilada)", proposta_ti: "Proposta de terra indígena", limite_aldeia: "Limite de aldeia", area_uso_aldeia: "Área de uso da aldeia",
  perimetro_ti_ligado_aldeia: "Perímetro ligado à aldeia", candidato_imovel_estadual_car: "Imóvel do Estado (CAR), a conferir", imovel_car_aldeia: "Imóvel da aldeia no CAR" };
const STATUS = { oficial: "Oficial", mapeado: "Mapeado", compilado: "Compilado de outras bases", proposta: "Proposta", candidato_a_conferir: "A conferir", limite_provisorio_car: "Provisório, pelo imóvel do CAR" };
const CAMADA_OFICIAL = { ti_oficial: "tis-fill", reserva_indigena: "reservas-fill", territorio_quilombola: "quilombos-fill" };

export async function iniciar(map, { registrarFicha, linhas }) {
  const ok = await fetch(D + "tis_em_estudo.geojson").then((r) => r.ok).catch(() => false);
  if (!ok) return;
  map.addSource("pr-mos", { type: "geojson", data: D + "mosaico.geojson" });
  map.addSource("pr-ret", { type: "geojson", data: D + "retomadas.geojson" });
  map.addSource("pr-est", { type: "geojson", data: D + "tis_em_estudo.geojson" });
  const corTipo = ["match", ["get", "tipo"], ...Object.entries(COR_TIPO).flat(), "#607d8b"];
  map.addLayer({ id: "pr-mos-fill", type: "fill", source: "pr-mos", paint: { "fill-color": corTipo, "fill-opacity": 0.18 } });
  const TRAC = ["in", ["get", "status"], ["literal", ["proposta", "candidato_a_conferir", "limite_provisorio_car"]]];
  // borda branca: o verde some na mata do fundo de satélite
  const COM_LIMITE = ["in", ["get", "tipo"], ["literal", ["retomada_com_limite", "area_doada"]]];
  map.addLayer({ id: "pr-mos-halo", type: "line", source: "pr-mos", filter: COM_LIMITE, paint: { "line-color": "#ffffff", "line-width": 6, "line-opacity": 0.9 } });
  map.addLayer({ id: "pr-mos-line", type: "line", source: "pr-mos", filter: ["!", TRAC], paint: { "line-color": corTipo, "line-width": ["match", ["get", "tipo"], ["retomada_com_limite", "area_doada"], 3, 1.4] } });
  map.addLayer({ id: "pr-mos-dash", type: "line", source: "pr-mos", filter: TRAC, paint: { "line-color": corTipo, "line-width": 1.6, "line-dasharray": [3, 2] } });
  map.addLayer({ id: "pr-est", type: "circle", source: "pr-est", paint: { "circle-radius": 7, "circle-color": "#fff59d", "circle-stroke-color": "#f57f17", "circle-stroke-width": 2.5 } });
  map.addLayer({ id: "pr-ret", type: "circle", source: "pr-ret", paint: {
    "circle-radius": ["interpolate", ["linear"], ["zoom"], 6, 4, 11, 8],
    "circle-color": ["match", ["get", "condicao"], ...COR_COND.flat(), "#757575"],
    "circle-stroke-color": ["case", ["get", "conflito_judicial"], "#000000", "#ffffff"], "circle-stroke-width": ["case", ["get", "conflito_judicial"], 2.5, 1.2] } });
  map.addLayer({ id: "pr-ret-rot", type: "symbol", source: "pr-ret", minzoom: 9, layout: { "text-field": ["get", "nome"], "text-font": ["Open Sans Semibold"],
    "text-size": 11, "text-offset": [0, 1.2], "text-anchor": "top" }, paint: { "text-color": "#222", "text-halo-color": "#fff", "text-halo-width": 1.5 } });

  // painel de filtros
  const p = document.createElement("section");
  p.id = "painel-retomadas";
  p.className = "quadro"; // recolhível: o clique no título é tratado em app.js (montarPaineis)
  p.innerHTML = `<style>
    #painel-retomadas .q-corpo{font-size:12px;line-height:1.35}
    #painel-retomadas label{display:block;margin:2px 0}#painel-retomadas select{width:100%;margin:2px 0 4px}
    #painel-retomadas .leg{display:flex;align-items:center;gap:5px;margin:1px 0}#painel-retomadas .leg i{width:10px;height:10px;border-radius:50%;flex:none}
    #painel-retomadas .n{color:#555;margin-top:4px}#painel-retomadas details{margin-top:4px}
    .pr-pop table{border-collapse:collapse;font-size:12px}.pr-pop th{text-align:left;padding:1px 6px 1px 0;color:#555;vertical-align:top;white-space:nowrap}.pr-pop td{padding:1px 0}
  </style>
  <button type="button" class="q-cab" aria-expanded="false" aria-controls="pr-corpo">Retomadas e regularização fundiária</button>
  <div class="q-corpo" id="pr-corpo" hidden>
  <label><input type="checkbox" id="pr-act"> No ACT MPI 01/2024 (lista FUNAI IT 27/2025)</label>
  <label><input type="checkbox" id="pr-estudo"> Em estudo / processo na FUNAI</label>
  <label>Situação do GT<select id="pr-gt"><option value="">todas</option>${GT.map((g) => `<option>${g}</option>`).join("")}</select></label>
  <label><input type="checkbox" id="pr-conf"> Com conflito judicial</label>
  <label><input type="checkbox" id="pr-rein"> Com reintegração de posse</label>
  <label>Condição fundiária<select id="pr-cond"><option value="">todas</option>${COR_COND.map(([c]) => `<option>${esc(c)}</option>`).join("")}</select></label>
  <label><input type="checkbox" id="pr-pol" checked> Polígonos do mosaico</label>
  <label><input type="checkbox" id="pr-ti" checked> TIs em estudo (ponto FUNAI, amarelo)</label>
  <div class="n" id="pr-n"></div>
  <details><summary>Legenda</summary>${COR_COND.map(([c, k]) => `<div class="leg"><i style="background:${k}"></i>${esc(c)}</div>`).join("")}
    <div class="leg"><i style="background:#fff;border:2.5px solid #000"></i>contorno preto = conflito judicial</div>
    <div class="leg"><i style="background:#fff59d;border:2.5px solid #f57f17"></i>TI em estudo (FUNAI)</div>
    <div style="margin-top:3px">Polígonos: tracejado = proposta, candidato ou limite provisório pelo CAR.</div></details></div>`;
  document.getElementById("quadros").appendChild(p);
  const $ = (id) => p.querySelector("#" + id);
  const aplicar = () => {
    const f = ["all"], fp = ["all"];
    if ($("pr-act").checked) { f.push(["==", ["get", "no_act"], true]); fp.push(["==", ["get", "no_act"], true]); }
    if ($("pr-estudo").checked) { f.push(["==", ["get", "em_estudo_funai"], true]); fp.push(["==", ["get", "em_estudo_funai"], true]); }
    if ($("pr-gt").value) { f.push(["==", ["get", "gt_status"], $("pr-gt").value]); fp.push(["in", $("pr-gt").value, ["coalesce", ["get", "gt_status"], ""]]); }
    if ($("pr-conf").checked) { f.push(["==", ["get", "conflito_judicial"], true]); fp.push(["==", ["get", "conflito_judicial"], true]); }
    if ($("pr-rein").checked) f.push(["==", ["get", "reintegracao"], true]);
    if ($("pr-cond").value) f.push(["==", ["get", "condicao"], $("pr-cond").value]);
    for (const l of ["pr-ret", "pr-ret-rot"]) map.setFilter(l, f.length > 1 ? f : null);
    const base = { "pr-mos-fill": null, "pr-mos-halo": COM_LIMITE, "pr-mos-line": ["!", TRAC], "pr-mos-dash": TRAC };
    for (const l of Object.keys(base)) {
      const fl = [...(fp.length > 1 ? fp.slice(1) : []), ...(base[l] ? [base[l]] : [])];
      map.setFilter(l, fl.length ? ["all", ...fl] : null);
      map.setLayoutProperty(l, "visibility", $("pr-pol").checked ? "visible" : "none");
    }
    map.setLayoutProperty("pr-est", "visibility", $("pr-ti").checked ? "visible" : "none");
    setTimeout(() => {
      const n = map.querySourceFeatures("pr-ret", { filter: f.length > 1 ? f : undefined }).map((x) => x.properties.cod_bdg);
      $("pr-n").textContent = `${new Set(n).size} retomadas com os filtros (de 186)`;
    }, 300);
  };
  p.addEventListener("change", aplicar);
  map.once("idle", aplicar);

  const pop = new maplibregl.Popup({ maxWidth: "380px", className: "pr-pop" });
  map.on("click", "pr-ret", (e) => {
    const r = e.features[0].properties; const b = (v) => v === true || v === "true";
    pop.setLngLat(e.lngLat).setHTML(`<div class="pr-pop"><b>${esc(r.nome)}</b> <small>(${esc(r.cod_bdg)}, ${esc(r.municipio)})</small><table>
      ${linha("Papel", r.papel)}${linha("Condição fundiária", r.condicao)}${linha("Situação", r.situacao_ocupacao)}
      ${linha("Território", r.territorio)}${linha("No ACT", b(r.no_act) ? `sim — IT 27 nº ${r.act_n}: ${r.act_categoria}` : "")}
      ${linha("Estudo FUNAI", r.gt_status)}${linha("TI em estudo mais próxima", r.ti_estudo_proxima ? `${r.ti_estudo_proxima} (${r.ti_estudo_km} km)` : "")}
      ${linha("Estudos", r.estudos)}${linha("Laudo/perícia/RCID", b(r.laudo))}${linha("Conflito judicial", b(r.conflito_judicial))}
      ${linha("Processos", r.processos)}${linha("CAR no ponto", r.car_no_ponto)}${linha("Etnia", r.etnia)}${linha("População ref.", r.pop_ref)}${linha("Gestão territorial (IGATI)", r.igati)}${linha("Entorno", r.entorno)}
      ${linha("Precisão do ponto", r.precisao)}</table></div>`).addTo(map);
  });
  // Ficha do polígono: sai no popup do app, junto com as outras camadas do lugar. Território oficial já tem a ficha da camada dele.
  registrarFicha("pr-mos-fill", (r) => {
    const of = CAMADA_OFICIAL[r.tipo];
    if (of && map.getLayer(of) && map.getLayoutProperty(of, "visibility") === "visible") return "";
    return `<h4>${esc(TIPO[r.tipo] ?? r.tipo)}</h4><h3>${esc(r.nome)}</h3>` + linhas([["Situação do limite", esc(STATUS[r.status] ?? r.status)],
      ["Área", r.area_ha ? `${Number(r.area_ha).toLocaleString("pt-BR")} ha` : null], ["Retomadas", esc(r.retomadas)], ["Situação do GT", esc(r.gt_status)],
      ["Gestão territorial (IGATI)", esc(r.igati)], ["Entorno", esc(r.entorno)], ["Fonte", esc(r.fonte)]]);
  });
  map.on("click", "pr-est", (e) => { const r = e.features[0].properties;
    pop.setLngLat(e.lngLat).setHTML(`<div class="pr-pop"><b>${esc(r.nome)}</b><br>${esc(r.cod)} — TI ${esc(r.fase)}</div>`).addTo(map); });
  for (const l of ["pr-ret", "pr-est"]) {
    map.on("mouseenter", l, () => (map.getCanvas().style.cursor = "pointer"));
    map.on("mouseleave", l, () => (map.getCanvas().style.cursor = ""));
  }
}
