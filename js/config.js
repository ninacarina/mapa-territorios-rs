import { INDICADORES } from "./indicadores.js";
// Configuração das camadas: fontes, cores e textos. Mexer aqui não exige mexer no app.

export const BBOX_RS = [[-57.65, -33.76], [-49.69, -27.08]];

export const CORES = {
  ti: "#b5502b",          // terracota: terras indígenas FUNAI
  tiBorda: "#7a2e12",
  reserva: "#d98a3d",     // reservas indígenas
  quilomboPonto: "#29b6f6", // comunidades quilombolas (pontos); longe do roxo das retomadas em imóvel do Estado
  quilombo: "#5b3f8c",    // territórios quilombolas
  assent: "#7d8f2a",      // assentamentos
  uc: "#2f7a55",          // unidades de conservação
  sigef: "#c9a227",
  municipio: "#6b6157",
  ir: "#e0257b",
};

// Classes do coroplético (nº de comunidades ou pessoas). Cores de areia a terra queimada.
export const RAMPA = ["#f6ead2", "#ecc995", "#dc9a5c", "#bd6a35", "#8a3d1c"];
// Modos de cor do mapa: vêm do cadastro de indicadores (js/indicadores.js), os que têm mapa: true.
export const MODOS = Object.fromEntries(INDICADORES.filter((i) => i.mapa).map((i) => [i.id, {
  rotulo: i.rotulo, quebras: i.quebras, unidade: i.formato === "moeda" ? "R$" : "", tema: i.tema }]));

const OSM = {
  tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
  atrib: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
  maxzoom: 19,
};
// O primeiro é o fundo padrão. "claro" é o OSM sem cor, como papel, para os dados aparecerem.
export const BASES = {
  satelite: {
    rotulo: "Satélite (Esri)",
    tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
    atrib: "Imagem: Esri, Maxar, Earthstar Geographics",
    maxzoom: 19,
    escuro: true, // limites municipais em branco por cima
    paint: { "raster-saturation": 0.12 },
  },
  claro: { ...OSM, rotulo: "Claro (papel)", paint: { "raster-saturation": -1, "raster-contrast": -0.25, "raster-brightness-min": 0.22, "raster-opacity": 0.9 } },
  osm: { ...OSM, rotulo: "Ruas (OpenStreetMap)", paint: { "raster-saturation": -0.4 } },
  nenhum: { rotulo: "Sem fundo", tiles: null },
};

// Serviços ao vivo (WMS). Tiles 256 px em EPSG:3857.
const wms = (base, camada, extra = "") =>
  `${base}?service=WMS&version=1.1.1&request=GetMap&layers=${camada}&styles=&format=image/png&transparent=true&width=256&height=256&srs=EPSG:3857&bbox={bbox-epsg-3857}${extra}`;

export const SERVICOS = {
  car: {
    base: "https://geoserver.car.gov.br/geoserver/sicar/wms",
    camada: "sicar:sicar_imoveis_rs",
  },
  credito: {
    base: "https://plataforma.creditorural.mapbiomas.org/geoserver/ows",
    camada: "credito-rural:credit_parcels",
  },
  prodes: {
    base: "https://terrabrasilis.dpi.inpe.br/geoserver/prodes-pampa-nb/ows",
    camada: "prodes-pampa-nb:yearly_deforestation",
  },
};
export const URL_WMS = {
  car: wms(SERVICOS.car.base, SERVICOS.car.camada),
  credito: wms(SERVICOS.credito.base, SERVICOS.credito.camada),
  prodes: wms(SERVICOS.prodes.base, SERVICOS.prodes.camada),
};
export const URL_FOCOS = (aaaammdd) =>
  `https://dataserver-coids.inpe.br/queimadas/queimadas/focos/csv/diario/Brasil/focos_diario_br_${aaaammdd}.csv`;

// Grupos e camadas do painel. "id" é o nome usado no link (?camadas=).
export const GRUPOS = [
  {
    titulo: "Comunidades",
    camadas: [
      { id: "comunidades", rotulo: "Comunidades por município (cor)", tipo: "coropletico",
        fonte: "BDG RS fundiário (cópia de 10/12/2026): SESAI, IBGE, INCRA, FCP, mapeamentos AEPIM/CTI" },
      { id: "qpontos", rotulo: "Comunidades quilombolas (pontos)", cor: CORES.quilomboPonto, inicial: true,
        fonte: "BDG RS fundiário (cópia de 10/12/2026): INCRA, FCP, IBGE e mapeamentos AEPIM. Localização aproximada" },
    ],
  },
  {
    titulo: "Territórios oficiais",
    camadas: [
      { id: "tis", rotulo: "Terras indígenas (FUNAI)", cor: CORES.ti, inicial: true, fonte: "FUNAI, GeoServer" },
      { id: "reservas", rotulo: "Reservas indígenas", cor: CORES.reserva, inicial: true, fonte: "FUNAI, DNIT, SDR, CEPI, IECAM, CTI e ISA (cada ficha indica a origem)" },
      { id: "quilombos", rotulo: "Territórios quilombolas (INCRA)", cor: CORES.quilombo, inicial: true, fonte: "INCRA, via IBGE Censo 2022" },
    ],
  },
  {
    titulo: "Uso da terra",
    camadas: [
      { id: "mapbiomas", rotulo: "Cobertura e uso da terra (MapBiomas)", tipo: "mapbiomas", cor: "#d6bc74",
        fonte: "MapBiomas Brasil, Coleção 11 (30 m), ao vivo", aoVivo: true },
    ],
  },
  {
    // Camadas "geojson" genéricas: o app desenha, faz o popup e a legenda só com esta configuração.
    titulo: "Conservação e paisagem",
    camadas: [
      { id: "apcb", rotulo: "Áreas prioritárias para a biodiversidade (MMA 2018)", geojson: "areas_prioritarias.geojson", cor: "#3f8f4f",
        preenchimento: ["match", ["get", "importancia"], "Extremamente Alta", "#1b7837", "Muito Alta", "#5aae61", "#a6dba0"], opac: 0.4, linha: "#1b5e20",
        legenda: [["#1b7837", "Importância extremamente alta"], ["#5aae61", "Muito alta"], ["#a6dba0", "Alta"]],
        popup: { tipo: "Área prioritária para conservação (MMA 2018)", nome: "codigo",
          campos: [["Nome", "nome"], ["Bioma", "bioma"], ["Importância biológica", "importancia"], ["Prioridade de ação", "prioridade"], ["Ação principal", "acao"], ["Área no RS", "area_ha", "ha"]] },
        fonte: "MMA, 2ª atualização das Áreas Prioritárias (Portaria 463/2018): Pampa, Mata Atlântica e Zona Costeira e Marinha" },
      { id: "corredor", rotulo: "Corredor Ecológico da Quarta Colônia", geojson: "corredor_quarta_colonia.geojson", cor: "#2e7d32",
        preenchimento: ["match", ["get", "ordem"], 1, "#2e7d32", 2, "#81c784", "#d7ecc9"], opac: 0.45, linha: "#1b5e20",
        legenda: [["#2e7d32", "Corredor (zona núcleo)"], ["#81c784", "Zona de amortecimento"], ["#d7ecc9", "Zona de transição"]],
        popup: { tipo: "Corredor Ecológico da Quarta Colônia", nome: "zona", campos: [["Segmento", "segmento"], ["Área", "area_ha", "ha"]] },
        fonte: "SEMA-RS, Corredor Ecológico da Quarta Colônia (shapes de 2017)", atrib: "SEMA-RS" },
      { id: "geoparques", rotulo: "Geoparques Mundiais da UNESCO", geojson: "geoparques.geojson", cor: "#b07a12", opac: 0.18, linha: "#8a5a00", tracejado: [3, 2],
        popup: { tipo: "Geoparque Mundial da UNESCO", nome: "nome", campos: [["Reconhecido pela UNESCO em", "ano_unesco"], ["Municípios (RS)", "municipios"], ["Área no RS", "area_km2", "km2"], ["Observação", "nota"]] },
        fonte: "UNESCO; limites pelos municípios que compõem cada geoparque (malha IBGE)" },
      { id: "ramsar", rotulo: "Sítios Ramsar (zonas úmidas)", geojson: "ramsar.geojson", cor: "#1f78b4", opac: 0.3, linha: "#0d4f80",
        popup: { tipo: "Sítio Ramsar", nome: "nome", campos: [["Número Ramsar", "n_ramsar"], ["Designação", "designacao", "data"], ["Unidade de conservação", "uc"]],
          nota: "Limite desenhado pela UC correspondente; a área oficial do sítio Ramsar pode ser diferente." },
        fonte: "Convenção de Ramsar (rsis.ramsar.org); limite pela UC (CNUC)" },
      { id: "upn", rotulo: "Unidades de Paisagem Natural", geojson: "unidades_paisagem.geojson", cor: "#8d6e63", opac: 0, linha: "#8d6e63", rotuloCampo: "sigla",
        popup: { tipo: "Unidade de Paisagem Natural", nome: "sigla", campos: [["Área", "hectares", "ha"]] },
        fonte: "SEMA-RS, Unidades de Paisagem Natural (via BDG RS)" },
      { id: "bacias", rotulo: "Bacias hidrográficas", geojson: "bacias.geojson", cor: "#3a7ca5", opac: 0, linha: "#3a7ca5", rotuloCampo: "nome_bacia",
        popup: { tipo: "Bacia hidrográfica", nome: "nome_bacia", campos: [["Código", "cod_bacia"], ["Região hidrográfica", "regiao_hidro"]] },
        fonte: "SEMA-RS, bacias hidrográficas (via BDG RS)" },
    ],
  },
  {
    titulo: "Crédito rural",
    camadas: [
      { id: "credito", rotulo: "Glebas com crédito rural (MapBiomas)", cor: "#d9b200", minzoom: 9,
        fonte: "MapBiomas, Monitor do Crédito Rural (SICOR/Banco Central), ao vivo", aoVivo: true },
    ],
  },
  {
    titulo: "Fundiário",
    camadas: [
      { id: "assentamentos", rotulo: "Assentamentos da reforma agrária", cor: CORES.assent, fonte: "INCRA, acervo fundiário" },
      { id: "ucs", rotulo: "Unidades de conservação", cor: CORES.uc, fonte: "CNUC / MMA" },
      { id: "sigef", rotulo: "Imóveis certificados (SIGEF)", cor: CORES.sigef, minzoom: 10, fonte: "INCRA, SIGEF (cópia local)" },
      { id: "car", rotulo: "Imóveis rurais (CAR)", cor: "#e2b300", minzoom: 10, fonte: "SICAR, ao vivo", aoVivo: true },
    ],
  },
  {
    titulo: "Pressões",
    camadas: [
      { id: "prodes", rotulo: "Desmatamento anual no Pampa (PRODES)", cor: "#d7191c", fonte: "INPE, TerraBrasilis, ao vivo", aoVivo: true },
      { id: "focos", rotulo: "Focos de calor, últimas 48 h", cor: "#ff6a00", fonte: "INPE, Programa Queimadas, ao vivo", aoVivo: true },
    ],
  },
  {
    titulo: "Contexto",
    camadas: [
      { id: "biomas", rotulo: "Biomas (Pampa e Mata Atlântica)", cor: "#8aa66b", fonte: "IBGE, Biomas 1:250.000" },
      { id: "limites", rotulo: "Limites municipais", cor: CORES.municipio, inicial: true, fonte: "IBGE, malha municipal" },
    ],
  },
];

export const ETNIAS = ["Guarani", "Kaingang", "Charrua", "Xokleng (Laklãnõ)"];
