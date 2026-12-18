// Ícones dos pontos: o DESENHO mostra o povo; a COR mostra a situação da terra. Vale para retomadas e quilombos.
// De longe (zoom menor que ZOOM_ICONE) só a cor: círculo = indígena, losango = quilombola; contorno preto = conflito judicial.
// De perto, o conflito judicial é um selo preto sobre qualquer cor. Desenhos em avaliação: devem ser aprovados pelas comunidades.

// Desenho próprio, uma tinta só (T), com vazados na cor do fundo (F). Grade 48×48.
export const ICONES = {
  guarani: { povo: "Guarani", ideia: "Espiga de milho (avaxi)", svg: (T, F) => `
    <ellipse cx="24" cy="18.500" rx="9" ry="15" fill="${T}"/>
    <path stroke="${F}" stroke-width="1.900" fill="none" d="M24 4v26M19.300 6.500v22M28.700 6.500v22M15 12h18M15 17.500h18M15 23h18"/>
    <path fill="${T}" stroke="${F}" stroke-width="2" stroke-linejoin="round" d="M24 45C11 43 5 32 8 17c8 4 14 14 16 28zM24 45c13-2 19-13 16-28-8 4-14 14-16 28z"/>` },
  kaingang: { povo: "Kaingang", ideia: "Cesto trançado, com riscos e círculos", svg: (T, F) => `
    <path fill="none" stroke="${T}" stroke-width="3" d="M14 17c0-12 20-12 20 0"/>
    <path fill="${T}" d="M7 16h34l-4 25H11z"/>
    <path stroke="${F}" stroke-width="2.200" d="M8 20.500h32M10 31h28"/>
    <path stroke="${F}" stroke-width="2.200" stroke-linecap="round" d="M14 23.500v4.500M19 23.500v4.500M24 23.500v4.500M29 23.500v4.500M34 23.500v4.500"/>
    <g fill="${F}"><circle cx="16" cy="36" r="2"/><circle cx="24" cy="36" r="2"/><circle cx="32" cy="36" r="2"/></g>` },
  xokleng: { povo: "Xokleng (Laklãnõ)", ideia: "Sol nascente", svg: (T, F) => `
    <path fill="${T}" d="M12 33a12 12 0 0 1 24 0z"/>
    <path stroke="${T}" stroke-width="3.200" stroke-linecap="round" d="M24 8v7M12 12l3.500 6M36 12l-3.500 6M4.500 21.500l6 3.500M43.500 21.500l-6 3.500"/>
    <path fill="none" stroke="${T}" stroke-width="3.200" stroke-linecap="round" d="M5 37.500h38M12 42.500h24"/>` },
  charrua: { povo: "Charrua", ideia: "Boleadeiras", svg: (T, F) => `
    <path fill="none" stroke="${T}" stroke-width="2.800" stroke-linecap="round" d="M24 21C20 15 15 13 12 13M24 21c4-6 9-8 12-8M24 21c-1 6 0 9 0 14"/>
    <circle cx="11" cy="13" r="6" fill="${T}"/><circle cx="37" cy="13" r="6" fill="${T}"/><circle cx="24" cy="37" r="6" fill="${T}"/>
    <path fill="none" stroke="${F}" stroke-width="1.800" d="M5.500 13h11M31.500 13h11M18.500 37h11"/><circle cx="24" cy="21" r="2.600" fill="${T}"/>` },
  quilombola: { povo: "Quilombola", ideia: "Tambor", svg: (T, F) => `
    <ellipse cx="24" cy="10.500" rx="13" ry="4.500" fill="${T}"/>
    <path fill="${T}" d="M11 14.500c4 4 22 4 26 0l-5 27c-3 2-13 2-16 0z"/>
    <path fill="none" stroke="${F}" stroke-width="2" stroke-linejoin="round" d="M13 20l5.500 11L24 20l5.500 11L35 20M15.500 34.500c4 2 13 2 17 0"/>` },
  sem: { povo: "Povo não informado", ideia: "Casa", svg: (T, F) => `
    <path fill="${T}" d="M24 8 5 25h6v15h26V25h6z"/><path fill="${F}" d="M20 40V30h8v10z"/>` },
};


// Escala única de regularização. condicao = campo das retomadas; etapa = campo dos quilombos.
export const SITUACOES = [
  { id: "tit", cor: "#2b8a3e", rotulo: "Titulada ou com área própria", condicao: ["Retomada ou área doada com limite próprio"], etapa: ["Titulado (parcial ou total)"] },
  { id: "rec", cor: "#1971c2", rotulo: "Reconhecimento avançado (RTID, portaria, decreto)", condicao: [], etapa: ["RTID publicado (INCRA)", "Portaria de reconhecimento (INCRA)", "Decreto (INCRA)"] },
  { id: "est", cor: "#e6a100", rotulo: "Em estudo (FUNAI ou INCRA)", condicao: ["Dentro de TI em estudo ou com GT/RCID da FUNAI"], etapa: ["Em estudo / delimitação (INCRA)"] },
  { id: "incra", cor: "#0b8fa3", rotulo: "Processo aberto no INCRA", condicao: [], etapa: ["Processo aberto no INCRA"] },
  { id: "fcp", cor: "#c2479b", rotulo: "Certificada ou em certificação na FCP", condicao: [], etapa: ["Certificada pela FCP", "Processo na FCP (certificação a confirmar)"] },
  { id: "act", cor: "#7b2cbf", rotulo: "Imóvel do Estado, em negociação (ACT MPI 01/2024)", condicao: ["Imóvel do Estado ocupado — na lista da FUNAI (IT 27/2025) / ACT MPI 01/2024"], etapa: [] },
  { id: "perto", cor: "#e8590c", rotulo: "Até 5 km de TI em estudo", condicao: ["Até 5 km de uma TI em estudo da FUNAI"], etapa: [] },
  { id: "part", cor: "#c1121f", rotulo: "Ponto sobre imóvel particular (CAR/SIGEF) ou terra cedida", condicao: ["Ponto dentro de imóvel particular (CAR/SIGEF)", "Terra particular cedida à comunidade"], etapa: [] },
  { id: "sem", cor: "#6c757d", rotulo: "Sem informação fundiária", condicao: ["Sem informação fundiária no BDG"], etapa: ["Sem informação"] },
];

// Área compartilhada por dois povos: os dois desenhos lado a lado.
const DUPLO = { "kaingang,guarani": ["kaingang", "guarani"] };
const povos = [...Object.keys(ICONES), ...Object.keys(DUPLO)];
const desenho = (povo, cor) => (DUPLO[povo]
  ? DUPLO[povo].map((p, i) => `<g transform="translate(${i ? 31.5 : 5.5} 18.5) scale(.56)">${ICONES[p].svg("#fff", cor)}</g>`).join("")
  : `<g transform="translate(10.5 10) scale(.9)">${ICONES[povo].svg("#fff", cor)}</g>`);

export function marcador(povo, cor, { tam = 24, conflito = false } = {}) {
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 68 68" width="${tam}" height="${tam}" aria-hidden="true"><g transform="translate(2 2)">` +
    `<circle cx="32" cy="32" r="29" fill="${cor}" stroke="#fff" stroke-width="4"/>${desenho(povo, cor)}` +
    (conflito ? `<circle cx="53" cy="11" r="11" fill="#111" stroke="#fff" stroke-width="2.5"/><path d="M53 5v7M53 16.200v.3" stroke="#fff" stroke-width="3.400" stroke-linecap="round"/>` : "") + `</g></svg>`;
}

// Vista geral: só forma e cor.
export const ZOOM_ICONE = 7.5;
export function ponto(quilombola, cor, { tam = 16, conflito = false } = {}) {
  const traco = `fill="${cor}" stroke="${conflito ? "#000" : "#fff"}" stroke-width="${conflito ? 12 : 8}" stroke-linejoin="round"`;
  return `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 68 68" width="${tam}" height="${tam}" aria-hidden="true">` +
    (quilombola ? `<path ${traco} d="M34 6 62 34 34 62 6 34z"/>` : `<circle ${traco} cx="34" cy="34" r="25"/>`) + `</svg>`;
}

// Desenha todas as combinações uma vez e devolve uma função que as registra no mapa.
export async function prepararIcones() {
  const PX = 96; // 48 px na tela a 100%; o mapa reduz conforme o zoom
  const lista = povos.flatMap((p) => SITUACOES.flatMap((s) => [false, true].map((c) => [`ic|${p}|${s.id}|${c}`, marcador(p, s.cor, { tam: PX, conflito: c })])))
    .concat([false, true].flatMap((q) => SITUACOES.flatMap((s) => [false, true].map((c) => [`pt|${q ? "q" : "i"}|${s.id}|${c}`, ponto(q, s.cor, { tam: PX, conflito: c })]))));
  const prontas = await Promise.all(lista.map(async ([nome, svg]) => {
    const img = new Image();
    img.src = `data:image/svg+xml;charset=utf-8,${encodeURIComponent(svg)}`;
    await img.decode();
    const cv = document.createElement("canvas");
    cv.width = cv.height = PX;
    const g = cv.getContext("2d");
    g.drawImage(img, 0, 0, PX, PX);
    return [nome, g.getImageData(0, 0, PX, PX)];
  }));
  return (map) => prontas.forEach(([nome, dados]) => map.hasImage(nome) || map.addImage(nome, dados, { pixelRatio: 2 }));
}

// Expressões do MapLibre: campo ("condicao" ou "etapa") → situação → nome da imagem.
const situacao = (campo) => ["match", ["get", campo], ...SITUACOES.filter((s) => s[campo].length).flatMap((s) => [s[campo], s.id]), "sem"];
const conflito = ["to-string", ["coalesce", ["get", "conflito_judicial"], false]];
export const layoutIcone = (campo, povo) => ({
  "icon-image": ["step", ["zoom"], ["concat", povo === "quilombola" ? "pt|q|" : "pt|i|", situacao(campo), "|", conflito],
    ZOOM_ICONE, ["concat", "ic|", povo ?? ["match", ["coalesce", ["get", "etnia"], ""], povos.filter((p) => p !== "quilombola"), ["get", "etnia"], "sem"], "|", situacao(campo), "|", conflito]],
  "icon-size": ["interpolate", ["linear"], ["zoom"], 5, 0.2, ZOOM_ICONE - 0.01, 0.32, ZOOM_ICONE, 0.5, 9, 0.62, 12, 0.85],
  "icon-allow-overlap": true,
  "icon-ignore-placement": true,
  // quem tem conflito fica por cima
  "symbol-sort-key": ["case", ["==", ["get", "conflito_judicial"], true], 1, 0],
});

// Legenda dos ícones (texto fixo do código, sem dados de fora).
export function legendaIcones() {
  const linha = (svg, t) => `<span class="lic">${svg}${t}</span>`;
  return `<div class="leg"><div class="leg-t">Desenho: o povo (aproxime o mapa)</div>` +
    Object.entries(ICONES).map(([id, i]) => linha(marcador(id, "#365951"), i.povo)).join("") +
    `</div><div class="leg"><div class="leg-t">De longe</div>` + linha(ponto(false, "#365951"), "Retomada indígena") + linha(ponto(true, "#365951"), "Comunidade quilombola") +
    `</div><div class="leg"><div class="leg-t">Cor: a situação da terra</div>` +
    SITUACOES.map((s) => `<span><i style="background:${s.cor}"></i>${s.rotulo}</span>`).join("") +
    linha(marcador("sem", "#6c757d", { conflito: true }), "Selo ou contorno preto: conflito judicial") + `</div>`;
}
