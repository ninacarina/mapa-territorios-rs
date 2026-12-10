# Territórios Tradicionais do RS — mapa público

Site estático (HTML, CSS e JavaScript, sem framework) com MapLibre GL, PMTiles e jsPDF.
Mostra as comunidades indígenas e quilombolas do RS agregadas por município e, desde 09/12/2026 (decisão da AEPIM de
publicar), os pontos das retomadas com a ficha fundiária e o mosaico de polígonos (bases oficiais, limites mapeados e limites provisórios pelo CAR).

## Rodar no computador

```
node servir.mjs
```
Abrir http://localhost:8080. (O `python -m http.server` não serve: o PMTiles precisa de requisições Range.)

## Atualizar os dados

1. Se houver cópia nova do BDG, trocar `BDG` e `BDG_DATA` em `pipeline/01_preparar_dados.py` e a data em `js/indicadores.js`
   e `js/config.js`. Rodar também o script 53 do BDG, para o total de retomadas bater com os pontos.
2. `python pipeline/01_preparar_dados.py` gera `dados/*.geojson` e `dados/resumo.json` (~1 min).
3. `python pipeline/02_sigef_pmtiles.py` gera `dados/sigef.pmtiles` (~3 min; só quando o SIGEF mudar).
   Precisa de `pip install mapbox-vector-tile==2.1.0 pmtiles==3.8.1`.
4. `python pipeline/03_credito_rural.py` gera `dados/credito_rural.json` (~6 min; uma consulta por
   município ao Monitor do Crédito Rural do MapBiomas). Rodar de novo para atualizar os valores.

## Incluir uma camada nova (polígonos)

1. Gere um GeoJSON recortado e simplificado em `dados/` (veja `pipeline/04_conservacao_paisagem.py`).
2. Acrescente uma entrada com `geojson: "arquivo.geojson"` em `js/config.js` (grupo "Conservação e
   paisagem" ou outro). Cor, preenchimento por categoria, legenda, rótulo e popup são configuração:
   o app desenha tudo sozinho.

Camadas de conservação e paisagem (pipeline 04): Áreas Prioritárias para a Biodiversidade (MMA 2018;
Pampa, Mata Atlântica e Zona Costeira), Corredor Ecológico da Quarta Colônia (SEMA-RS, 2017),
Geoparques Mundiais da UNESCO (pelos municípios), Sítios Ramsar (pelo limite da UC), Unidades de
Paisagem Natural e bacias (SEMA-RS, via BDG). Sítios arqueológicos do IPHAN entram só como contagem
por município (indicador), sem pontos. Os originais baixados ficam em `fontes/`, fora do git.

## Incluir um indicador novo no painel

1. Coloque os valores por município em `dados/indicadores_extra.json`, com o código IBGE como chave:
   `{ "4304507": { "meu_indicador": 12.5 }, "4300034": { "meu_indicador": 3 } }`
2. Acrescente uma linha em `js/indicadores.js` (lista `INDICADORES`), no tema certo. Se o tema
   ainda não existir, crie-o em `TEMAS`. Use `mapa: true` e `quebras` para ele aparecer em
   "Colorir por", e `destaque: true` para virar número grande no topo da ficha.
3. Pronto: ficha do município, posição no ranking, barra comparativa, total do RS, legenda e
   "Colorir por" se montam sozinhos. Indicador sem nenhum valor nos dados é escondido.

## Interface (WebSIG)

Faixa e ferramentas (busca, colorir por, povo, extensão, medir, link, PDF, sobre) · árvore de
camadas à esquerda (grupos, legenda sob a camada ligada, transparência e fonte no botão ⋯) ·
mapa · painel de indicadores à direita (RS ou município, por tema) · barra de status (coordenadas
e zoom). O mapa abre com os painéis recolhidos:
as alças verdes na borda do mapa abrem e recolhem Camadas e Indicadores. Legenda e Retomadas são
quadros recolhíveis (`.quadro`, dentro de `#quadros`), um aberto por vez.

## Regras aplicadas nos dados

- **Comunidades:** contagem e população de referência por município (view `v_populacao_referencia`).
  As retomadas (pontos), o mosaico de polígonos e as TIs em estudo vêm do BDG pelos scripts 47, 50 e 53 de
  `criacao_BDG/scripts` (`dados/retomadas.geojson`, `dados/mosaico.geojson`, `dados/tis_em_estudo.geojson`) e são
  desenhados por `js/retomadas.js` (painel de filtros: ACT, estudo FUNAI, situação do GT, conflito, condição fundiária).
  Nomes de pessoas físicas e caminhos de arquivos locais são retirados na exportação.
- **Retomadas (total):** comunidades com ficha em `ficha_fundiaria_retomada` (as mesmas dos pontos), incluindo as candidatas.
- **Reservas indígenas:** os polígonos chegaram numa camada reunida pela SEMA-RS, mas a SEMA não é a fonte. O site mostra
  a origem de cada limite (FUNAI, DNIT, SDR, CEPI, IECAM, CTI ou ISA) e o documento.
- **IGATIs:** tabela da AEPIM (script 55 do BDG); aparecem só nas fichas, sem filtro nem botão.
- **Quilombos:** `dados/quilombolas.geojson` (script 53), 225 pontos de localização aproximada.
- **Licenciamento:** script 56 do BDG junta FEPAM, ANM e ANEEL em `licenciamento_rs_*.gpkg`; `pipeline/05_licenciamento.py` gera
  `mineracao.pmtiles`, `silvicultura.pmtiles` e os GeoJSON. Nomes de titulares, autuados e requerentes não saem. O campo `entorno`
  das fichas vem do script 57. No `config.js`, uma camada genérica aceita `pmtiles` e `geom: "ponto" | "linha"`.
- **Localidades do IBGE:** pontos com o mesmo `CD_LI`, ou a até 1 km no mesmo município, contam como um lugar.
- **SIGEF:** saem só os dados do imóvel. Ficam de fora o responsável técnico (`rt`, `art`),
  `nome_area` e os registros.

## Camadas ao vivo (dependem do serviço de origem)

- CAR: WMS do SICAR (`sicar:sicar_imoveis_rs`), com consulta por clique.
- PRODES Pampa: WMS do TerraBrasilis.
- Focos de calor: CSV diário do INPE (últimas 48 h).
- MapBiomas Coleção 11: API da plataforma (prd.plataforma.mapbiomas.org), que devolve tiles do
  Earth Engine com validade de ~1 h; o site pede a URL na hora.
- Glebas com crédito rural: WMS do Monitor do Crédito Rural (`credito-rural:credit_parcels`).

## Publicação

**Antes de cada commit que mude `css/` ou `js/`, rode `python pipeline/versao.py`.** Ele numera os arquivos
(`?v=`) para quem já abriu o site receber a versão nova inteira, sem misturar com a antiga guardada no navegador.

GitHub Pages: https://ninacarina.github.io/mapa-territorios-rs/ (ver EMBED-WORDPRESS.md).
Para usar `mapa.aepim.org.br`: criar no DNS um CNAME `mapa` → `ninacarina.github.io` e configurar o
domínio em Settings → Pages do repositório.

## Pendente

- Título definitivo e assinatura (AEPIM/CTI).
- Revisar retomadas que parecem aldeias urbanas (Canela, Santo Ângelo, Caxias do Sul, Erechim).
