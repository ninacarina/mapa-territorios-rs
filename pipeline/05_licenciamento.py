"""Licenciamento e grandes projetos no mapa: mineração, silvicultura, energia, supressão autorizada e embargos.

Lê o GeoPackage do script 56 do BDG (criacao_BDG/scripts), que já vem sem nome de pessoa (titular, autuado, requerente).
Mineração e silvicultura têm feições demais para GeoJSON: saem em PMTiles, como o SIGEF.

Uso:  python pipeline/05_licenciamento.py     (~5 min; precisa de mapbox-vector-tile e pmtiles, ver LEIA-ME)
"""
from pathlib import Path
import gzip
import importlib.util
import math
import time

import mapbox_vector_tile
import pyogrio
import shapely
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer

RAIZ = Path(__file__).resolve().parent.parent
DADOS = RAIZ / "dados"
GPKG = "F:/AEPIM/RS_TI_QUILOMBOLA/licenciamento/licenciamento_rs_20261210.gpkg"
_s = importlib.util.spec_from_file_location("sigef", Path(__file__).with_name("02_sigef_pmtiles.py"))
sigef = importlib.util.module_from_spec(_s)
_s.loader.exec_module(sigef)   # caixa_tile, tiles_da_caixa e constantes
EXTENT, MEIO, R = sigef.EXTENT, sigef.MEIO, sigef.R


def ler(camada):
    return pyogrio.read_dataframe(GPKG, layer=camada)


def pmtiles(g, nome, zmin, zmax, atrib, px_min=1.5):
    t0 = time.time()
    g = g.to_crs(3857).reset_index(drop=True)
    props = [{k: v for k, v in p.items() if v is not None and v == v} for p in g.drop(columns="geometry").astype(object).to_dict("records")]
    geoms = shapely.make_valid(g.geometry.values)
    arvore = shapely.STRtree(geoms)
    minx, miny, maxx, maxy = g.total_bounds
    tiles = []
    for z in range(zmin, zmax + 1):
        tol = (2 * MEIO / 2 ** z) / EXTENT * 8   # ~meio pixel de tela (tile de 512 px = 4096 unidades)
        xs, ys = sigef.tiles_da_caixa(z, minx, miny, maxx, maxy)
        for x in xs:
            for y in ys:
                bb = sigef.caixa_tile(z, x, y)
                mg = (bb[2] - bb[0]) * 8 / EXTENT
                caixa = shapely.box(bb[0] - mg, bb[1] - mg, bb[2] + mg, bb[3] + mg)
                idx = arvore.query(caixa, predicate="intersects")
                if not len(idx):
                    continue
                cort = shapely.simplify(shapely.intersection(geoms[idx], caixa), tol, preserve_topology=True)
                feats = [{"geometry": c, "properties": props[i]} for i, c in zip(idx, cort) if not c.is_empty and c.area >= (px_min * tol) ** 2]
                if feats:
                    tiles.append((zxy_to_tileid(z, x, y), gzip.compress(mapbox_vector_tile.encode(
                        [{"name": nome, "features": feats}], default_options={"quantize_bounds": bb, "extents": EXTENT}))))
    tiles.sort(key=lambda t: t[0])
    lon = lambda mx: mx / R * 180 / math.pi
    lat = lambda my: math.degrees(2 * math.atan(math.exp(my / R)) - math.pi / 2)
    saida = DADOS / f"{nome}.pmtiles"
    with open(saida, "wb") as f:
        w = Writer(f)
        for tid, dado in tiles:
            w.write_tile(tid, dado)
        w.finalize({"tile_type": TileType.MVT, "tile_compression": Compression.GZIP, "min_zoom": zmin, "max_zoom": zmax,
                    "min_lon_e7": int(lon(minx) * 1e7), "min_lat_e7": int(lat(miny) * 1e7), "max_lon_e7": int(lon(maxx) * 1e7), "max_lat_e7": int(lat(maxy) * 1e7),
                    "center_zoom": zmin, "center_lon_e7": int(lon((minx + maxx) / 2) * 1e7), "center_lat_e7": int(lat((miny + maxy) / 2) * 1e7)},
                   {"name": nome, "attribution": atrib, "vector_layers": [{"id": nome, "fields": {}, "minzoom": zmin, "maxzoom": zmax}]})
    print(f"  {nome}.pmtiles: {len(g)} feições, {len(tiles)} tiles, {saida.stat().st_size / 1e6:.1f} MB, {time.time() - t0:.0f}s", flush=True)


def geojson(g, nome):
    c = DADOS / f"{nome}.geojson"
    g.to_crs(4326).to_file(c, driver="GeoJSON", COORDINATE_PRECISION=5, RFC7946="YES")
    print(f"  {nome}.geojson: {len(g)} feições, {c.stat().st_size / 1e6:.1f} MB", flush=True)


if __name__ == "__main__":
    m = ler("mineracao")
    for c in ("fase", "subs", "uso"):
        m[c] = m[c].str.capitalize()
    pmtiles(m[["processo", "fase", "grupo", "subs", "uso", "area_ha", "geometry"]], "mineracao", 6, 12, "ANM — SIGMINE", px_min=1)
    s = ler("silvicultura")
    s["area_ha"] = s["area_ha"].round(1)
    pmtiles(s[["especie", "area_ha", "geometry"]], "silvicultura", 7, 12, "FEPAM")
    geojson(ler("supressao_autorizada").query("situacao == 'Em Vigor'").drop(columns=["situacao", "irregular_convertida"]), "supressao_autorizada")
    geojson(ler("embargos"), "embargos")
    e = ler("eolicas").to_crs(5880)
    e["geometry"] = e.geometry.simplify(20)
    e["situacao"] = e["fase"].map({"Operação": "Em operação", "Construção": "Em construção"}).fillna("Planejado")
    geojson(e, "eolicas")
    h = ler("hidreletricas")
    h = h[~h["fase"].isin(["Cancelado", "Desativada", "Extinta", "Revogada", "Anulado", "Eixo Disponível"])].copy()
    h["situacao"] = h["fase"].map({"Operação": "Em operação", "Construção": "Em construção"}).fillna("Planejada")
    geojson(h, "hidreletricas")
    t = ler("transmissao").to_crs(5880)
    t["geometry"] = t.geometry.simplify(15)
    geojson(t, "transmissao")
    geojson(ler("zoneamento_guaiba"), "zoneamento_guaiba")
