"""Camadas de conservação e paisagem do RS.

- Áreas Prioritárias para Conservação da Biodiversidade, 2ª atualização (MMA, Portaria 463/2018):
  Pampa, Mata Atlântica e Zona Costeira e Marinha, recortadas ao RS.
  Fonte: dados.mma.gov.br/dataset/areas_prioritarias  (zips em fontes/mma_areas_prioritarias_2018/)
- Geoparques Mundiais da UNESCO no RS, montados pelos municípios que os compõem (malha IBGE).
- Sítios Ramsar do RS: limite da UC correspondente (aproximação; a ficha Ramsar tem área própria).
- Corredor Ecológico da Quarta Colônia: corredor, zona de amortecimento e zona de transição
  (shapes de 2017 encontrados em D:\\kaaguy_poty; origem a confirmar).
- Unidades de Paisagem Natural e bacias hidrográficas do RS (camadas de referência do BDG).
- Sítios arqueológicos (IPHAN/CNSA): só a CONTAGEM por município, em dados/indicadores_extra.json.
  Os pontos não são publicados.

Uso:  python pipeline/04_conservacao_paisagem.py
"""
from pathlib import Path
import json
import geopandas as gpd
import pandas as pd
import pyogrio

RAIZ = Path(__file__).resolve().parent.parent
DADOS = RAIZ / "dados"
FONTES = RAIZ / "fontes"
BDG = "D:/AEPIM/BDG_RS_comunidades_20261110/01_BDG/BDG_RS_fundiario_copia_20261110.gpkg"
CORREDOR = "D:/kaaguy_poty/20170159-shapes-corredor-4-colonia"
CNSA = "D:/ArcGIS/contraespacos/sitios_cnsa_arqueologicos.shp"
TOL = 0.0005  # ~50 m

GEOPARQUES = [
    {"nome": "Geoparque Mundial UNESCO Quarta Colônia", "ano_unesco": 2023,
     "municipios": ["Agudo", "Dona Francisca", "Faxinal do Soturno", "Ivorá", "Nova Palma", "Pinhal Grande",
                    "Restinga Sêca", "São João do Polêsine", "Silveira Martins"], "nota": ""},
    {"nome": "Geoparque Mundial UNESCO Caminhos dos Cânions do Sul", "ano_unesco": 2022,
     "municipios": ["Cambará do Sul", "Mampituba", "Torres"],
     "nota": "Parte gaúcha. O geoparque inclui também Praia Grande, Timbé do Sul, Jacinto Machado e Morro Grande (SC)."},
    {"nome": "Geoparque Mundial UNESCO Caçapava", "ano_unesco": 2023, "municipios": ["Caçapava do Sul"], "nota": ""},
]
RAMSAR = [
    {"uc": "PARQUE NACIONAL DA LAGOA DO PEIXE", "nome": "Lagoa do Peixe", "n_ramsar": 603, "designacao": "1993-05-24"},
    {"uc": "ESTAÇÃO ECOLÓGICA DO TAIM", "nome": "Estação Ecológica do Taim", "n_ramsar": 2298, "designacao": "2017-03-22"},
]


def gravar(gdf, nome, casas=5):
    gdf = gdf.to_crs(4326)
    caminho = DADOS / f"{nome}.geojson"
    gdf.to_file(caminho, driver="GeoJSON", COORDINATE_PRECISION=casas, RFC7946="YES")
    print(f"  {nome}.geojson  {len(gdf):>4} feições  {caminho.stat().st_size / 1024:>6.0f} KB")


limite = pyogrio.read_dataframe(BDG, layer="ref_limite_rs").to_crs(4674)
rs = limite.geometry.union_all()
mun = pyogrio.read_dataframe(BDG, layer="ref_municipio").to_crs(4674)

print("Áreas prioritárias (MMA 2018)…")
partes = []
pasta = FONTES / "mma_areas_prioritarias_2018"
for arq, bioma in [("shape_pampa.zip", "Pampa"), ("shape_mataatlantica.zip", "Mata Atlântica"), ("shape_zcm.zip", "Zona Costeira e Marinha")]:
    g = pyogrio.read_dataframe(f"/vsizip/{pasta / arq}").to_crs(4674)
    g = g[g.intersects(rs)].copy()
    cols = {c.lower(): c for c in g.columns}
    pega = lambda *nomes: next((g[cols[n.lower()]] for n in nomes if n.lower() in cols), pd.Series([None] * len(g), index=g.index))
    out = gpd.GeoDataFrame({
        "bioma": bioma,
        "codigo": pega("COD_area", "ID_AP"),
        "nome": pega("Nome_AP", "NOME_AP"),
        "importancia": pega("Import_bio", "ImportBio_", "IMP"),
        "prioridade": pega("Prior_acao", "Prioridade", "PRIO"),
        "acao": pega("AcPrincNom", "AcaoPrinc"),
    }, geometry=g.geometry.intersection(rs), crs=4674)
    out = out[~out.geometry.is_empty]
    partes.append(out)
apcb = pd.concat(partes, ignore_index=True)
apcb["area_ha"] = (apcb.to_crs(5880).area / 1e4).round(0)
apcb["geometry"] = apcb.geometry.simplify(TOL, preserve_topology=True)
print("  importância:", apcb.importancia.value_counts().to_dict())
gravar(apcb, "areas_prioritarias")

print("Geoparques (UNESCO)…")
linhas = []
for gp in GEOPARQUES:
    sel = mun[mun.nm_mun.isin(gp["municipios"])]
    assert len(sel) == len(gp["municipios"]), (gp["nome"], set(gp["municipios"]) - set(sel.nm_mun))
    linhas.append({"nome": gp["nome"], "ano_unesco": gp["ano_unesco"], "municipios": ", ".join(gp["municipios"]),
                   "nota": gp["nota"], "geometry": sel.geometry.union_all()})
geo = gpd.GeoDataFrame(linhas, crs=4674)
geo["area_km2"] = (geo.to_crs(5880).area / 1e6).round(0)
geo["geometry"] = geo.geometry.simplify(TOL, preserve_topology=True)
gravar(geo, "geoparques")

print("Sítios Ramsar…")
ucs = gpd.read_file(DADOS / "ucs.geojson").to_crs(4674)
rm = []
for r in RAMSAR:
    sel = ucs[ucs.nome == r["uc"]]
    assert len(sel) == 1, r["uc"]
    rm.append({**{k: v for k, v in r.items() if k != "uc"}, "uc": r["uc"].title(), "geometry": sel.geometry.iloc[0]})
gravar(gpd.GeoDataFrame(rm, crs=4674), "ramsar")

print("Corredor Ecológico da Quarta Colônia…")
zonas = []
for arq, zona, ordem in [("transicao_LLsirgas2000.shp", "Zona de transição", 3), ("amortecimento_LLsirgas2000.shp", "Zona de amortecimento", 2),
                         ("corredor_segmentado_LLsirgas2000.shp", "Corredor (zona núcleo)", 1)]:
    g = pyogrio.read_dataframe(f"{CORREDOR}/{arq}").set_crs(4674, allow_override=True)
    z = gpd.GeoDataFrame(geometry=g.geometry, crs=4674)
    z["zona"], z["ordem"] = zona, ordem
    z["segmento"] = g["Seg_cod"].values if "Seg_cod" in g.columns else None
    zonas.append(z)
cor = pd.concat(zonas, ignore_index=True)
cor["area_ha"] = (cor.to_crs(5880).area / 1e4).round(0)
cor["geometry"] = cor.geometry.simplify(0.0002, preserve_topology=True)
gravar(cor, "corredor_quarta_colonia")

print("Unidades de Paisagem Natural e bacias (referências do BDG)…")
upn = pyogrio.read_dataframe(BDG, layer="ref_upn").to_crs(4674)
upn["geometry"] = upn.geometry.simplify(0.0015, preserve_topology=True)  # ~150 m: camada grande
gravar(upn[["sigla", "hectares", "geometry"]], "unidades_paisagem")
bac = pyogrio.read_dataframe(BDG, layer="ref_bacia").to_crs(4674)
bac["geometry"] = bac.geometry.simplify(TOL, preserve_topology=True)
gravar(bac[["cod_bacia", "nome_bacia", "regiao_hidro", "geometry"]], "bacias")

print("Sítios arqueológicos (IPHAN/CNSA): contagem por município…")
sit = pyogrio.read_dataframe(CNSA, columns=["cnsa", "uf"])
sit = sit[sit.geometry.notna() & sit.geometry.is_valid].set_crs(4674, allow_override=True)
b = sit.geometry.bounds
sit = sit[(b.minx > -75) & (b.minx < -30) & (b.miny > -35) & (b.miny < 6)]
sit = gpd.sjoin(sit, mun[["cd_mun", "geometry"]], predicate="within", how="inner")
cont = sit.groupby("cd_mun")["cnsa"].nunique()
extra_p = DADOS / "indicadores_extra.json"
extra = json.loads(extra_p.read_text(encoding="utf-8")) if extra_p.exists() else {}
for cd in mun.cd_mun.astype(str):
    extra.setdefault(cd, {})["n_sitios_arq"] = int(cont.get(cd, cont.get(int(cd), 0)) if len(cont) else 0)
extra_p.write_text(json.dumps(extra, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
print(f"  {int(cont.sum())} sítios em {int((cont > 0).sum())} municípios")
