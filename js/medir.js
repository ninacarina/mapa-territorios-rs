// Ferramenta de medição (distância e área) desenhada no próprio mapa.
// Clique marca pontos; duplo clique termina; Esc cancela.
const R = 6371008.8; // raio médio da Terra (m)
const rad = (g) => (g * Math.PI) / 180;

function distancia([lo1, la1], [lo2, la2]) {
  const dla = rad(la2 - la1), dlo = rad(lo2 - lo1);
  const a = Math.sin(dla / 2) ** 2 + Math.cos(rad(la1)) * Math.cos(rad(la2)) * Math.sin(dlo / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
// Área de polígono na esfera (fórmula de Chamberlain & Duquette), em m².
function area(pts) {
  if (pts.length < 3) return 0;
  let s = 0;
  for (let i = 0; i < pts.length; i++) {
    const [lo1, la1] = pts[i], [lo2, la2] = pts[(i + 1) % pts.length];
    s += rad(lo2 - lo1) * (2 + Math.sin(rad(la1)) + Math.sin(rad(la2)));
  }
  return Math.abs((s * R * R) / 2);
}
const fmtDist = (m) => (m >= 1000 ? `${(m / 1000).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} km` : `${Math.round(m).toLocaleString("pt-BR")} m`);
const fmtArea = (m2) => (m2 >= 1e6 ? `${(m2 / 1e6).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} km² (${Math.round(m2 / 1e4).toLocaleString("pt-BR")} ha)`
  : `${(m2 / 1e4).toLocaleString("pt-BR", { maximumFractionDigits: 2 })} ha`);

export function iniciarMedicao(map, caixa, aoMudar) {
  let tipo = null;
  let ultimo = null; // tipo da última medição terminada, para continuar desenhada
  let pts = [];
  let cursor = null;
  const vazio = { type: "FeatureCollection", features: [] };

  const garantirCamadas = () => {
    if (map.getSource("medida")) return;
    map.addSource("medida", { type: "geojson", data: vazio });
    map.addLayer({ id: "medida-area", type: "fill", source: "medida", filter: ["==", "$type", "Polygon"], paint: { "fill-color": "#79ac05", "fill-opacity": 0.18 } });
    map.addLayer({ id: "medida-linha", type: "line", source: "medida", filter: ["!=", "$type", "Point"], paint: { "line-color": "#192c27", "line-width": 2.5, "line-dasharray": [2, 1.5] } });
    map.addLayer({ id: "medida-pontos", type: "circle", source: "medida", filter: ["==", "$type", "Point"], paint: { "circle-radius": 4.5, "circle-color": "#fff", "circle-stroke-color": "#192c27", "circle-stroke-width": 2 } });
  };

  const desenhar = () => {
    const todos = cursor && tipo ? [...pts, cursor] : pts;
    const t = tipo ?? ultimo;
    const feats = pts.map((p) => ({ type: "Feature", geometry: { type: "Point", coordinates: p }, properties: {} }));
    if (todos.length >= 2) {
      if (t === "area" && todos.length >= 3) feats.push({ type: "Feature", geometry: { type: "Polygon", coordinates: [[...todos, todos[0]]] }, properties: {} });
      else feats.push({ type: "Feature", geometry: { type: "LineString", coordinates: todos }, properties: {} });
    }
    map.getSource("medida")?.setData({ type: "FeatureCollection", features: feats });
    let txt = "";
    if (t === "area") txt = todos.length >= 3 ? `Área: ${fmtArea(area(todos))}` : "Marque ao menos 3 pontos";
    else if (todos.length >= 2) { let d = 0; for (let i = 1; i < todos.length; i++) d += distancia(todos[i - 1], todos[i]); txt = `Distância: ${fmtDist(d)}`; }
    else txt = tipo ? "Clique no mapa para marcar o primeiro ponto" : "";
    caixa.textContent = txt + (tipo ? " · duplo clique termina, Esc cancela" : "");
    caixa.hidden = !txt;
  };

  const clique = (e) => { pts.push([e.lngLat.lng, e.lngLat.lat]); desenhar(); };
  const mover = (e) => { cursor = [e.lngLat.lng, e.lngLat.lat]; desenhar(); };
  const terminar = (e) => { e?.preventDefault(); parar(false); };
  const tecla = (e) => { if (e.key === "Escape") parar(true); };

  function parar(apagar) {
    if (!tipo) return;
    map.off("click", clique); map.off("mousemove", mover); map.off("dblclick", terminar);
    document.removeEventListener("keydown", tecla);
    map.doubleClickZoom.enable();
    ultimo = apagar ? null : tipo;
    tipo = null; cursor = null;
    if (apagar) { pts = []; caixa.hidden = true; }
    desenhar();
    aoMudar(false);
  }

  return {
    comecar(novo) {
      parar(true);
      garantirCamadas();
      tipo = novo; pts = []; cursor = null;
      map.doubleClickZoom.disable();
      map.on("click", clique); map.on("mousemove", mover); map.on("dblclick", terminar);
      document.addEventListener("keydown", tecla);
      aoMudar(true);
      desenhar();
    },
    limpar() { parar(true); pts = []; map.getSource("medida")?.setData(vazio); caixa.hidden = true; },
  };
}
