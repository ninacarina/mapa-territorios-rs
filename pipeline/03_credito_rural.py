"""Crédito rural por município do RS, do Monitor do Crédito Rural (MapBiomas).

Fonte: plataforma.creditorural.mapbiomas.org/api/v1/summary?municipality_id=...
(operações do SICOR/Banco Central cruzadas pelo MapBiomas com alertas de
desmatamento, terras indígenas, quilombos, UCs e embargos). Dados desde 2019.

Uso:  python pipeline/03_credito_rural.py
Saída: dados/credito_rural.json  { cd_mun: {...totais...}, "_meta": {...} }
Uma consulta por município, em sequência e com pausa, para não sobrecarregar o serviço.
"""
from pathlib import Path
from datetime import date
import json
import time
import urllib.request

RAIZ = Path(__file__).resolve().parent.parent
API = "https://plataforma.creditorural.mapbiomas.org/api/v1/summary"
INICIO = "2019-01-01"
PAUSA_S = 0.4

municipios = json.loads((RAIZ / "dados" / "municipios.geojson").read_text(encoding="utf-8"))["features"]
codigos = [f["properties"]["cd_mun"] for f in municipios]


def baixar(cd, tentativas=3):
    url = f"{API}?date_start={INICIO}&municipality_id={cd}"
    for i in range(tentativas):
        try:
            req = urllib.request.Request(url, headers={"User-Agent": "mapa-territorios-rs (pipeline de dados)"})
            with urllib.request.urlopen(req, timeout=60) as r:
                return json.load(r)
        except Exception as e:  # noqa: BLE001
            if i == tentativas - 1:
                print(f"  {cd}: falhou ({e})")
                return None
            time.sleep(3 * (i + 1))


def resumir(d):
    anos = d.get("parcels_by_year") or []
    soma = lambda campo: round(sum(a.get(campo) or 0 for a in anos), 2)
    inter = {}
    for ano in (d.get("intersections_by_year") or {}).values():
        for tipo, v in ano.items():
            t = inter.setdefault(tipo, {"area": 0, "count": 0, "volume": 0})
            for k in t:
                t[k] += v.get(k) or 0
    top = lambda lista: (lista or [{}])[0].get("label")
    progs = d.get("programs") or []
    vol_total = soma("volume")
    pronaf = sum(p.get("volume") or 0 for p in progs if "PRONAF" in (p.get("label") or ""))
    por_ano = {str(a["credit_year"]): round(a.get("volume") or 0) for a in anos}
    return {
        "cr_volume": round(vol_total),
        "cr_operacoes": int(soma("count")),
        "cr_area_ha": round(soma("area")),
        "cr_alerta_volume": round(soma("alert_volume")),
        "cr_alerta_area_ha": round(soma("alert_area"), 1),
        "cr_alertas": int(soma("alerts")),
        "cr_ti_volume": round(inter.get("indigenous_lands", {}).get("volume", 0)),
        "cr_ti_area_ha": round(inter.get("indigenous_lands", {}).get("area", 0), 1),
        "cr_quilombo_volume": round(inter.get("quilombos", {}).get("volume", 0)),
        "cr_quilombo_area_ha": round(inter.get("quilombos", {}).get("area", 0), 1),
        "cr_uc_volume": round(inter.get("conservation_units", {}).get("volume", 0)),
        "cr_embargo_volume": round(inter.get("embargoed_areas", {}).get("volume", 0)),
        "cr_pronaf_pct": round(100 * pronaf / vol_total, 1) if vol_total else None,
        "cr_produto": top(d.get("products")),
        "cr_banco": top(d.get("institutions")),
        "cr_por_ano": por_ano,
    }


saida = {}
t0 = time.time()
for i, cd in enumerate(codigos, 1):
    d = baixar(cd)
    if d is not None:
        saida[cd] = resumir(d)
    if i % 50 == 0:
        print(f"  {i}/{len(codigos)} municípios ({time.time() - t0:.0f}s)")
    time.sleep(PAUSA_S)

anos = sorted({a for v in saida.values() for a in v["cr_por_ano"]})
saida["_meta"] = {
    "fonte": "MapBiomas, Monitor do Crédito Rural (dados do SICOR/Banco Central)",
    "url": "https://plataforma.creditorural.mapbiomas.org",
    "periodo": f"{anos[0]}–{anos[-1]}" if anos else "",
    "ultimo_ano_parcial": str(date.today().year) in anos,
    "consultado_em": date.today().isoformat(),
    "municipios": len(saida),
}
(RAIZ / "dados" / "credito_rural.json").write_text(json.dumps(saida, ensure_ascii=False, separators=(",", ":")), encoding="utf-8")
tot = lambda k: sum(v[k] for c, v in saida.items() if c != "_meta")
print(f"Pronto: {len(saida) - 1} municípios em {time.time() - t0:.0f}s. "
      f"Crédito total R$ {tot('cr_volume') / 1e9:.1f} bi; com alerta R$ {tot('cr_alerta_volume') / 1e6:.1f} mi; "
      f"sobre TIs R$ {tot('cr_ti_volume') / 1e6:.2f} mi; sobre quilombos R$ {tot('cr_quilombo_volume') / 1e6:.2f} mi")
