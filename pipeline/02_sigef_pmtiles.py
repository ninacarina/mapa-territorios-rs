"""SIGEF (INCRA) do RS em tiles vetoriais PMTiles, sem tippecanoe.

109 mil parcelas não cabem num GeoJSON de página web. Aqui cada tile de z10 a z13 é
recortado e codificado em MVT; o MapLibre amplia o z13 nos zooms maiores.

Campos que saem: só os do imóvel. Ficam de fora rt e art (nome e registro do
responsável técnico), nome_area (costuma trazer nome de pessoa) e registro_m/registro_d.

Uso:  python pipeline/02_sigef_pmtiles.py
Saída: dados/sigef.pmtiles
"""
from pathlib import Path
import gzip
import math
import time

import geopandas as gpd
import mapbox_vector_tile
import numpy as np
import pyogrio
import shapely
from pmtiles.tile import Compression, TileType, zxy_to_tileid
from pmtiles.writer import Writer

RAIZ = Path(__file__).resolve().parent.parent
ORIGEM = "/vsizip/F:/SIGEF/RS/Sigef Brasil_RS.zip"
SAIDA = RAIZ / "dados" / "sigef.pmtiles"
ZMIN, ZMAX = 10, 13
EXTENT = 4096
CAMADA = "sigef"
R = 6378137.0
MEIO = math.pi * R


def caixa_tile(z, x, y):
    n = 2 ** z
    t = 2 * MEIO / n
    return (-MEIO + x * t, MEIO - (y + 1) * t, -MEIO + (x + 1) * t, MEIO - y * t)


def tiles_da_caixa(z, minx, miny, maxx, maxy):
    n = 2 ** z
    t = 2 * MEIO / n
    x0, x1 = int((minx + MEIO) // t), int((maxx + MEIO) // t)
    y0, y1 = int((MEIO - maxy) // t), int((MEIO - miny) // t)
    return range(max(x0, 0), min(x1, n - 1) + 1), range(max(y0, 0), min(y1, n - 1) + 1)


def main():
    t0 = time.time()
    print("Lendo o SIGEF…")
    g = pyogrio.read_dataframe(ORIGEM, columns=["parcela_co", "codigo_imo", "situacao_i", "status",
                                                "data_aprov", "municipio_"])
    g = g.set_crs(4674, allow_override=True)
    g["area_ha"] = (g.to_crs(5880).area / 10000).round(2)
    g = g.to_crs(3857)
    g = g[g.geometry.notna() & ~g.geometry.is_empty].reset_index(drop=True)
    g["geometry"] = shapely.make_valid(g.geometry.values)
    props = g.drop(columns="geometry").astype(object).where(g.drop(columns="geometry").notna(), None)
    props["data_aprov"] = props["data_aprov"].map(lambda v: str(v)[:10] if v else None)
    props = props.to_dict("records")
    geoms = g.geometry.values
    arvore = shapely.STRtree(geoms)
    minx, miny, maxx, maxy = g.total_bounds
    print(f"  {len(g)} parcelas em {time.time() - t0:.0f}s")

    tiles = []
    for z in range(ZMIN, ZMAX + 1):
        tol = (2 * MEIO / 2 ** z) / EXTENT * 1.5  # ~1,5 px do tile
        xs, ys = tiles_da_caixa(z, minx, miny, maxx, maxy)
        feitos = 0
        for x in xs:
            for y in ys:
                bb = caixa_tile(z, x, y)
                margem = (bb[2] - bb[0]) * 8 / EXTENT
                caixa = shapely.box(bb[0] - margem, bb[1] - margem, bb[2] + margem, bb[3] + margem)
                idx = arvore.query(caixa, predicate="intersects")
                if not len(idx):
                    continue
                cortadas = shapely.intersection(geoms[idx], caixa)
                cortadas = shapely.simplify(cortadas, tol, preserve_topology=True)
                feats = []
                for i, geo in zip(idx, cortadas):
                    if geo.is_empty or geo.area < tol * tol:
                        continue
                    p = {k: v for k, v in props[i].items() if v is not None}
                    feats.append({"geometry": geo, "properties": p, "id": int(i)})
                if not feats:
                    continue
                dado = mapbox_vector_tile.encode([{"name": CAMADA, "features": feats}],
                                                 default_options={"quantize_bounds": bb, "extents": EXTENT})
                tiles.append((zxy_to_tileid(z, x, y), gzip.compress(dado)))
                feitos += 1
        print(f"  z{z}: {feitos} tiles  ({time.time() - t0:.0f}s)")

    tiles.sort(key=lambda t: t[0])
    lon = lambda mx: mx / R * 180 / math.pi
    lat = lambda my: math.degrees(2 * math.atan(math.exp(my / R)) - math.pi / 2)
    with open(SAIDA, "wb") as f:
        w = Writer(f)
        for tid, dado in tiles:
            w.write_tile(tid, dado)
        w.finalize(
            {"tile_type": TileType.MVT, "tile_compression": Compression.GZIP,
             "min_zoom": ZMIN, "max_zoom": ZMAX,
             "min_lon_e7": int(lon(minx) * 1e7), "min_lat_e7": int(lat(miny) * 1e7),
             "max_lon_e7": int(lon(maxx) * 1e7), "max_lat_e7": int(lat(maxy) * 1e7),
             "center_zoom": ZMIN, "center_lon_e7": int(lon((minx + maxx) / 2) * 1e7),
             "center_lat_e7": int(lat((miny + maxy) / 2) * 1e7)},
            {"name": "SIGEF RS", "attribution": "INCRA — SIGEF",
             "vector_layers": [{"id": CAMADA, "fields": {k: "String" for k in props[0]},
                                "minzoom": ZMIN, "maxzoom": ZMAX}]},
        )
    print(f"Pronto: {SAIDA.name} {SAIDA.stat().st_size / 1e6:.1f} MB, {len(tiles)} tiles, {time.time() - t0:.0f}s")


if __name__ == "__main__":
    main()
