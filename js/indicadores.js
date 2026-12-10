// Cadastro de indicadores do painel. É AQUI que se inclui um indicador novo.
//
// Para incluir um indicador:
//   1. Coloque o valor por município num destes arquivos (chave = código IBGE do município):
//        - dados/municipios.geojson (propriedade da feição), ou
//        - dados/indicadores_extra.json  →  { "4304507": { "meu_indicador": 12.5, ... }, ... }
//   2. Acrescente uma entrada em INDICADORES, no tema certo (ou crie um tema em TEMAS).
// O seletor "Colorir por", a ficha do município, o ranking e a legenda se montam sozinhos.
//
// Campos de cada indicador:
//   id        nome da propriedade nos dados
//   tema      id de um tema de TEMAS
//   rotulo    nome curto que aparece no painel
//   formato   "num" | "moeda" | "pct" | "ha"        (como mostrar o valor)
//   casas     casas decimais (padrão 0)
//   total     "soma" para somar os municípios no total do RS; omitir se não fizer sentido somar
//   mapa      true para aparecer em "Colorir por"; precisa de "quebras"
//   quebras   4 limites das classes de cor; a 5ª classe é "2 × último ou mais"
//   destaque  true para aparecer como número grande no topo da ficha
//   nota      texto curto opcional, mostrado sob o valor
//   fonte     de onde vem

export const TEMAS = [
  { id: "povos", titulo: "Povos e comunidades" },
  { id: "territorio", titulo: "Território" },
  { id: "credito", titulo: "Crédito rural (desde 2019)" },
  // Novos temas entram aqui, por exemplo:
  // { id: "clima", titulo: "Clima e enchentes" },
  // { id: "servicos", titulo: "Serviços ecossistêmicos" },
];

const BDG = "BDG RS fundiário (cópia de 10/12/2026)";
const MB_CR = "MapBiomas, Monitor do Crédito Rural (SICOR/Banco Central)";

export const INDICADORES = [
  // ---- povos e comunidades
  { id: "n_total", tema: "povos", rotulo: "Comunidades (todas)", formato: "num", total: "soma", mapa: true, quebras: [1, 2, 4, 8], fonte: BDG },
  { id: "n_ind", tema: "povos", rotulo: "Comunidades indígenas", formato: "num", total: "soma", mapa: true, quebras: [1, 2, 4, 8], destaque: true, fonte: BDG },
  { id: "n_qui", tema: "povos", rotulo: "Comunidades quilombolas", formato: "num", total: "soma", mapa: true, quebras: [1, 2, 4, 8], destaque: true, fonte: BDG },
  { id: "n_retomadas", tema: "povos", rotulo: "Retomadas e candidatas", formato: "num", total: "soma", mapa: true, quebras: [1, 2, 3, 5], destaque: true,
    nota: "Comunidades indígenas fora de terra demarcada e de reserva. Inclui candidatas a retomada, ainda em verificação.", fonte: BDG },
  { id: "pop_ind", tema: "povos", rotulo: "População indígena de referência", formato: "num", total: "soma", mapa: true, quebras: [1, 100, 500, 1500],
    nota: "Soma das comunidades com população conhecida.", fonte: "SESAI 2026, IBGE 2022, AEPIM, Emater" },
  { id: "pop_qui", tema: "povos", rotulo: "População quilombola de referência", formato: "num", total: "soma", mapa: true, quebras: [1, 100, 300, 600],
    nota: "Soma das comunidades com população conhecida.", fonte: "IBGE Censo 2022, INCRA, FCP" },

  // ---- território (a preencher com os indicadores em elaboração)
  { id: "n_li", tema: "territorio", rotulo: "Localidades indígenas (IBGE 2022)", formato: "num", total: "soma", fonte: "IBGE, Censo 2022" },
  { id: "n_sitios_arq", tema: "territorio", rotulo: "Sítios arqueológicos cadastrados", formato: "num", total: "soma", mapa: true, quebras: [1, 3, 10, 30],
    nota: "Contagem por município; a localização dos sítios não é publicada.", fonte: "IPHAN, Cadastro Nacional de Sítios Arqueológicos (cópia local)" },
  { id: "area_km2", tema: "territorio", rotulo: "Área do município", formato: "num", casas: 0, sufixo: " km²", total: "soma", fonte: "IBGE" },

  // ---- crédito rural
  { id: "cr_volume", tema: "credito", rotulo: "Crédito rural contratado", formato: "moeda", total: "soma", mapa: true, quebras: [1, 5e7, 2e8, 5e8], fonte: MB_CR },
  { id: "cr_alerta_volume", tema: "credito", rotulo: "Em área com alerta de desmatamento", formato: "moeda", total: "soma", mapa: true, quebras: [1, 1e5, 1e6, 5e6],
    nota: "Alerta indica perda de vegetação nativa, não se foi legal ou ilegal.", fonte: MB_CR },
  { id: "cr_tiq_volume", tema: "credito", rotulo: "Sobre terras indígenas e quilombos", formato: "moeda", total: "soma", mapa: true, quebras: [1, 1e5, 1e6, 5e6], fonte: MB_CR },
  { id: "cr_ti_volume", tema: "credito", rotulo: "Sobre terra indígena", formato: "moeda", total: "soma", fonte: MB_CR },
  { id: "cr_quilombo_volume", tema: "credito", rotulo: "Sobre território quilombola", formato: "moeda", total: "soma", fonte: MB_CR },
  { id: "cr_uc_volume", tema: "credito", rotulo: "Sobre unidade de conservação", formato: "moeda", total: "soma", fonte: MB_CR },
  { id: "cr_embargo_volume", tema: "credito", rotulo: "Sobre área embargada", formato: "moeda", total: "soma", fonte: MB_CR },
  { id: "cr_pronaf_pct", tema: "credito", rotulo: "Parte do PRONAF (agricultura familiar)", formato: "pct", casas: 1, fonte: MB_CR },
  { id: "cr_operacoes", tema: "credito", rotulo: "Operações de crédito", formato: "num", total: "soma", fonte: MB_CR },
];

// Séries por ano (gráfico de barras na ficha). id = propriedade com { "2019": valor, ... }.
export const SERIES = [
  { id: "cr_por_ano", tema: "credito", rotulo: "Crédito rural por ano", formato: "moeda", fonte: MB_CR },
];

export const porId = new Map(INDICADORES.map((i) => [i.id, i]));
