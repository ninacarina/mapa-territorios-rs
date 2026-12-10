"""Gera os dados PÚBLICOS do mapa a partir do BDG_RS_fundiario e das bases oficiais.

Este script só grava contagens e população somadas por município. Os pontos das
retomadas, o mosaico e as TIs em estudo (publicados por decisão da AEPIM, 09/12/2026)
saem do script 53 de criacao_BDG/scripts. Ao trocar a cópia do BDG, rode os dois, para
o total de retomadas bater com os pontos. Os polígonos gravados aqui são todos de bases
oficiais já públicas (FUNAI, INCRA/IBGE, INCRA assentamentos, CNUC, SIGEF) e as reservas indígenas.

Uso:  python pipeline/01_preparar_dados.py
Saída: dados/*.geojson
"""
from pathlib import Path
import json
import geopandas as gpd
import pandas as pd
import pyogrio
import shapely

RAIZ = Path(__file__).resolve().parent.parent
SAIDA = RAIZ / "dados"
SAIDA.mkdir(exist_ok=True)

BDG = "F:/AEPIM/RS_TI_QUILOMBOLA/criacao_BDG/copias_site/BDG_RS_fundiario_copia_20261210.gpkg"
BDG_DATA = "10/12/2026"
UCS = "D:/ArcGIS/UNIDADE_CONSERVACAO/GEOFT_UNIDADE_CONSERVACAO.shp"
ASSENT = "/vsizip/F:/SIGEF/RS/Assentamento Brasil_RS.zip"

# Tolerâncias de simplificação, em graus (~1 m = 0,00001°).
TOL_MUN = 0.002     # ~200 m: só para o coroplético estadual
TOL_AREA = 0.0003   # ~30 m: polígonos de TI, quilombo, UC, assentamento


def ler(camada, **kw):
    return pyogrio.read_dataframe(BDG, layer=camada, **kw)


def gravar(gdf, nome, casas=5):
    gdf = gdf.to_crs(4326)
    caminho = SAIDA / f"{nome}.geojson"
    gdf.to_file(caminho, driver="GeoJSON", COORDINATE_PRECISION=casas, RFC7946="YES")
    print(f"  {nome}.geojson  {len(gdf):>5} feições  {caminho.stat().st_size / 1024:>7.0f} KB")


def limpar(v):
    return None if pd.isna(v) else v


print("Lendo o BDG…")
limite = ler("ref_limite_rs")
mun = ler("ref_municipio")
com = ler("comunidade", read_geometry=False)
pop = ler("v_populacao_referencia")
etn = ler("comunidade_etnia")
dom_etn = ler("dom_etnia").set_index("codigo")["descricao"]

# Só comunidades ativas. As contagens são o único dado de comunidade que sai.
if "ativa" in com.columns:
    com = com[com["ativa"].fillna(1).astype(int) == 1]
com = com.merge(pop[["cod_bdg", "pessoas_ref", "familias_ref"]], on="cod_bdg", how="left")
# A view devolve texto; sem isso a "soma" concatena os números.
for c in ["pessoas_ref", "familias_ref"]:
    com[c] = pd.to_numeric(com[c], errors="coerce")

# Mesma regra dos scripts 22/23 do BDG: todas as etnias da comunidade, menos as "substituida".
import sqlite3
with sqlite3.connect(f"file:{BDG}?mode=ro", uri=True) as cx:
    etn = pd.read_sql("SELECT c.cod_bdg, e.cd_etnia FROM comunidade_etnia e "
                      "JOIN comunidade c ON c.id_comunidade = e.id_comunidade "
                      "WHERE coalesce(e.confianca, '') <> 'substituida'", cx)
com_etn = com[["cod_bdg", "cd_mun"]].merge(etn, on="cod_bdg", how="inner")
com_etn["cd_mun"] = com_etn["cd_mun"].astype(str)
etnias_mun = com_etn.groupby("cd_mun")["cd_etnia"].apply(lambda s: ", ".join(sorted({dom_etn.get(e, e) for e in s})))

print("Agregando por município…")
assert com["cod_bdg"].is_unique, "uma linha por comunidade, senão a soma duplica"
com["cd_mun"] = com["cd_mun"].astype(str)
grupos = com.groupby("cd_mun")
agg = pd.DataFrame({
    "n_ind": grupos.apply(lambda g: int((g.segmento == "indigena").sum())),
    "n_qui": grupos.apply(lambda g: int((g.segmento == "quilombola").sum())),
    "pop_ind": grupos.apply(lambda g: g.loc[g.segmento == "indigena", "pessoas_ref"].sum(min_count=1)),
    "pop_qui": grupos.apply(lambda g: g.loc[g.segmento == "quilombola", "pessoas_ref"].sum(min_count=1)),
    "com_pop_ind": grupos.apply(lambda g: int(g.loc[g.segmento == "indigena", "pessoas_ref"].notna().sum())),
    "com_pop_qui": grupos.apply(lambda g: int(g.loc[g.segmento == "quilombola", "pessoas_ref"].notna().sum())),
}).reset_index()
agg["etnias"] = agg["cd_mun"].map(etnias_mun).fillna("")

mun["cd_mun"] = mun["cd_mun"].astype(str)
mun = mun.merge(agg, on="cd_mun", how="left")

# ---------------------------------------------------------------- retomadas
# Retomadas = comunidades com ficha fundiária no BDG (scripts 38 e 47): as mesmas dos pontos
# do site. Inclui as candidatas a retomada. Até 09/12/2026 a contagem vinha só do IBGE.
with sqlite3.connect(f"file:{BDG}?mode=ro", uri=True) as cx:
    fichas = set(pd.read_sql("SELECT cod_bdg FROM ficha_fundiaria_retomada", cx)["cod_bdg"])
ret = com[com["cod_bdg"].isin(fichas)].groupby("cd_mun").size().rename("n_retomadas").reset_index()
assert ret["n_retomadas"].sum() == len(fichas), "há ficha de comunidade inativa ou ausente"
mun = mun.merge(ret, on="cd_mun", how="left")

# Localidades indígenas do IBGE (Censo 2022): vêm em vários pontos juntos (um por setor
# censitário). Pontos juntos são UM lugar.
RAIO_AGRUPAR_M = 1000   # mesma regra de ≤1 km do BDG

li = ler("src_ibge_li_cd2022").to_crs(5880).reset_index(drop=True)
li["cd_mun"] = li["CD_MUNIC"].astype(str)
pai = list(range(len(li)))
def raiz(i):
    while pai[i] != i:
        pai[i] = pai[pai[i]]
        i = pai[i]
    return i
def unir(a, b):
    pai[raiz(a)] = raiz(b)
# 1) mesmo código de localidade = mesmo lugar
for _, idx in li.groupby("CD_LI").groups.items():
    idx = list(idx)
    for j in idx[1:]:
        unir(idx[0], j)
# 2) pontos a até 1 km, no mesmo município, também
arv = shapely.STRtree(li.geometry.values)
for i, j in zip(*arv.query(li.geometry.values, predicate="dwithin", distance=RAIO_AGRUPAR_M)):
    if i < j and li.at[i, "cd_mun"] == li.at[j, "cd_mun"]:
        unir(i, j)
li["grupo"] = [raiz(i) for i in range(len(li))]

ret = li.groupby("cd_mun")["grupo"].nunique().rename("n_li").reset_index()
print(f"  localidades IBGE: {len(li)} pontos -> {li['grupo'].nunique()} lugares")
mun = mun.merge(ret, on="cd_mun", how="left")

for c in ["n_ind", "n_qui", "com_pop_ind", "com_pop_qui", "n_li", "n_retomadas"]:
    mun[c] = mun[c].fillna(0).astype(int)
mun["etnias"] = mun["etnias"].fillna("")
mun["n_total"] = mun["n_ind"] + mun["n_qui"]
mun["geometry"] = mun.geometry.simplify(TOL_MUN, preserve_topology=True)
gravar(mun[["cd_mun", "nm_mun", "area_km2", "n_ind", "n_qui", "n_total", "pop_ind", "pop_qui",
            "com_pop_ind", "com_pop_qui", "etnias", "n_li", "n_retomadas", "geometry"]], "municipios", 4)

# Centro de cada município para os rótulos e o "Ir para" (é o centro do município, não de comunidade).
cent = mun[["cd_mun", "nm_mun", "geometry"]].copy()
cent["geometry"] = mun.to_crs(5880).representative_point().to_crs(mun.crs)
gravar(cent, "municipios_centros", 4)

lim = limite.copy()
lim["geometry"] = lim.geometry.simplify(TOL_MUN, preserve_topology=True)
gravar(lim[["nm_uf", "geometry"]], "limite_rs", 4)

bio = ler("ref_bioma")
bio["geometry"] = bio.geometry.simplify(TOL_MUN, preserve_topology=True)
gravar(bio[["bioma", "geometry"]], "biomas", 4)

print("Territórios oficiais…")
ter = ler("territorio")
oficiais = ter[ter["categoria"].isin(["ti", "territorio_quilombola", "reserva_indigena"])].copy()
oficiais = oficiais[oficiais.geometry.notna() & ~oficiais.geometry.is_empty]
oficiais["geometry"] = oficiais.geometry.simplify(TOL_AREA, preserve_topology=True)
# As reservas chegaram numa camada reunida pela SEMA-RS, mas os limites são de outros órgãos (AEPIM, 10/12/2026):
# a fonte mostrada é a origem de cada polígono.
reserva = oficiais["categoria"] == "reserva_indigena"
oficiais.loc[reserva, "origem_limite"] = oficiais["origem_poligono_sema"].str.replace(r"\s*[|/,]\s*", ", ", regex=True)
oficiais.loc[reserva, "situacao"] = oficiais["situacao_sema"]
oficiais.loc[reserva, "documento"] = oficiais["documento_sema"]
assert oficiais.loc[reserva, "origem_limite"].notna().all()
# Instrumentos de gestão ambiental e territorial (tabela da AEPIM, script 55 do BDG)
with sqlite3.connect(f"file:{BDG}?mode=ro", uri=True) as cx:
    ig = pd.read_sql("SELECT DISTINCT v.cod_territorio, i.n_tabela, i.titulo, i.anos FROM igati i JOIN igati_vinculo v USING (n_tabela) ORDER BY i.n_tabela", cx)
ig["txt"] = [t if pd.isna(a) else f"{t} ({a})" for t, a in zip(ig["titulo"], ig["anos"])]
oficiais["igati"] = oficiais["cod_bdg"].map(ig.groupby("cod_territorio")["txt"].agg("; ".join))
with sqlite3.connect(f"file:{BDG}?mode=ro", uri=True) as cx:   # entorno: script 57 do BDG
    oficiais["entorno"] = oficiais["cod_bdg"].map(dict(cx.execute("SELECT cod, resumo FROM entorno_licenciamento")))
cols = ["categoria", "nome", "cod_oficial", "orgao", "fase", "modalidade", "etnias_oficial",
        "area_oficial_ha", "area_ha", "fonte", "data_atualizacao", "origem_limite", "situacao", "documento", "igati", "entorno"]
oficiais = oficiais[[c for c in cols if c in oficiais.columns] + ["geometry"]]
for cat, nome in [("ti", "tis_funai"), ("territorio_quilombola", "territorios_quilombolas"),
                  ("reserva_indigena", "reservas_indigenas")]:
    extra = ["orgao", "fonte"] if cat == "reserva_indigena" else ["origem_limite", "situacao", "documento"]
    if cat == "territorio_quilombola":
        extra.append("igati")
    gravar(oficiais[oficiais.categoria == cat].drop(columns=extra), nome)

print("Assentamentos (INCRA)…")
ass = pyogrio.read_dataframe(ASSENT)
ass["geometry"] = ass.geometry.simplify(TOL_AREA, preserve_topology=True)
ass = ass.rename(columns={"nome_proje": "nome", "area_hecta": "area_ha", "num_famili": "familias",
                          "data_de_cr": "data_criacao", "forma_obte": "forma_obtencao"})
gravar(ass[["cd_sipra", "nome", "municipio", "area_ha", "capacidade", "familias", "fase",
            "data_criacao", "forma_obtencao", "geometry"]], "assentamentos")

print("Unidades de conservação (CNUC)…")
caixa = tuple(limite.to_crs(4674).total_bounds)
ucs = pyogrio.read_dataframe(UCS, bbox=caixa).to_crs(4674)
ucs = ucs[ucs.intersects(limite.to_crs(4674).geometry.iloc[0])]
ucs["geometry"] = ucs.geometry.simplify(TOL_AREA, preserve_topology=True)
ucs = ucs.rename(columns={"NOME_UC1": "nome", "CATEGORI3": "categoria", "GRUPO4": "grupo",
                          "ESFERA5": "esfera", "ANO_CRIA6": "ano_criacao", "ATO_LEGA9": "ato_legal",
                          "NOME_ORG12": "orgao"})
gravar(ucs[["nome", "categoria", "grupo", "esfera", "ano_criacao", "ato_legal", "orgao", "geometry"]], "ucs")

# Resumo estadual para os números do painel
resumo = {
    "comunidades_indigenas": int(mun.n_ind.sum()),
    "comunidades_quilombolas": int(mun.n_qui.sum()),
    "municipios_com_comunidades": int((mun.n_total > 0).sum()),
    "pop_indigena_ref": int(mun.pop_ind.sum()),
    "pop_quilombola_ref": int(mun.pop_qui.sum()),
    "retomadas": int(mun.n_retomadas.sum()),
    "localidades_ibge": int(mun.n_li.sum()),
    "fonte_bdg": f"BDG_RS_fundiario, cópia de {BDG_DATA}",
}
(SAIDA / "resumo.json").write_text(json.dumps(resumo, ensure_ascii=False, indent=1), encoding="utf-8")
print(json.dumps(resumo, ensure_ascii=False))
