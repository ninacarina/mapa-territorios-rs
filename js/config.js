// Configuração das camadas: fontes, cores e textos. Mexer aqui não exige mexer no app.

export const BBOX_RS = [[-57.65, -33.76], [-49.69, -27.08]];

export const CORES = {
  ti: "#b5502b",          // terracota: terras indígenas FUNAI
  tiBorda: "#7a2e12",
  reserva: "#d98a3d",     // reservas indígenas SEMA-RS
  quilombo: "#5b3f8c",    // territórios quilombolas
  assent: "#7d8f2a",      // assentamentos
  uc: "#2f7a55",          // unidades de conservação
  sigef: "#c9a227",
  municipio: "#6b6157",
  ir: "#e0257b",
};

// Classes do coroplético (nº de comunidades ou pessoas). Cores de areia a terra queimada.
export const RAMPA = ["#f6ead2", "#ecc995", "#dc9a5c", "#bd6a35", "#8a3d1c"];
export const MODOS = {
  n_total: { rotulo: "Comunidades (todas)", quebras: [1, 2, 4, 8], unidade: "comunidades" },
  n_ind: { rotulo: "Comunidades indígenas", quebras: [1, 2, 4, 8], unidade: "comunidades" },
  n_qui: { rotulo: "Comunidades quilombolas", quebras: [1, 2, 4, 8], unidade: "comunidades" },
  n_retomadas: { rotulo: "Retomadas indígenas", quebras: [1, 2, 3, 5], unidade: "retomadas" },
  pop_ind: { rotulo: "População indígena de referência", quebras: [1, 100, 500, 1500], unidade: "pessoas" },
  pop_qui: { rotulo: "População quilombola de referência", quebras: [1, 100, 300, 600], unidade: "pessoas" },
  // Monitor do Crédito Rural (MapBiomas), soma desde 2019.
  cr_volume: { rotulo: "Crédito rural (R$, desde 2019)", quebras: [1, 5e7, 2e8, 5e8], unidade: "R$" },
  cr_alerta_volume: { rotulo: "Crédito rural em área com alerta de desmatamento", quebras: [1, 1e5, 1e6, 5e6], unidade: "R$" },
  cr_tiq_volume: { rotulo: "Crédito rural sobre TIs e quilombos", quebras: [1, 1e5, 1e6, 5e6], unidade: "R$" },
};

export const BASES = {
  osm: {
    rotulo: "Mapa de ruas (OpenStreetMap)",
    tiles: ["https://tile.openstreetmap.org/{z}/{x}/{y}.png"],
    atrib: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    maxzoom: 19,
  },
  satelite: {
    rotulo: "Imagem de satélite (Esri)",
    tiles: ["https://server.arcgisonline.com/ArcGIS/rest/services/World_Imagery/MapServer/tile/{z}/{y}/{x}"],
    atrib: "Imagem: Esri, Maxar, Earthstar Geographics",
    maxzoom: 19,
  },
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
    titulo: "Comunidades por município",
    camadas: [
      { id: "comunidades", rotulo: "Comunidades indígenas e quilombolas", inicial: true, tipo: "coropletico",
        fonte: "BDG RS fundiário (cópia de 10/11/2026): SESAI, IBGE, INCRA, FCP, mapeamentos AEPIM/CTI" },
    ],
  },
  {
    titulo: "Territórios oficiais",
    camadas: [
      { id: "tis", rotulo: "Terras indígenas (FUNAI)", cor: CORES.ti, inicial: true, fonte: "FUNAI, GeoServer" },
      { id: "reservas", rotulo: "Reservas indígenas (SEMA-RS)", cor: CORES.reserva, inicial: true, fonte: "SEMA-RS" },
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
