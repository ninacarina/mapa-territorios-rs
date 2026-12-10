"""Numera a versão dos arquivos do site, para o navegador nunca misturar arquivo novo com antigo.

O GitHub Pages manda guardar cada arquivo por 10 minutos. Este script escreve no index.html um
"?v=" calculado do conteúdo do css/ e do js/, inclusive para os módulos importados (importmap).

Rodar SEMPRE antes do commit quando mudar algo em css/ ou js/:
    python pipeline/versao.py
"""
from pathlib import Path
import hashlib
import json
import re

RAIZ = Path(__file__).resolve().parent.parent
modulos = sorted((RAIZ / "js").glob("*.js"))
h = hashlib.sha256()
for arq in [RAIZ / "css" / "estilo.css", *modulos]:
    h.update(arq.name.encode())
    h.update(arq.read_bytes().replace(b"\r\n", b"\n"))
v = h.hexdigest()[:8]

mapa = {"imports": {f"./js/{m.name}": f"./js/{m.name}?v={v}" for m in modulos if m.name != "app.js"}}
bloco = f'<!-- versao:inicio (gerado por pipeline/versao.py) -->\n  <script type="importmap">{json.dumps(mapa)}</script>\n  <!-- versao:fim -->'

p = RAIZ / "index.html"
bruto = p.read_bytes().decode("utf-8")
t = bruto.replace("\r\n", "\n")
t, n1 = re.subn(r'href="css/estilo\.css[^"]*"', f'href="css/estilo.css?v={v}"', t)
t, n2 = re.subn(r'src="js/app\.js[^"]*"', f'src="js/app.js?v={v}"', t)
if "<!-- versao:inicio" in t:
    t, n3 = re.subn(r"<!-- versao:inicio.*?<!-- versao:fim -->", lambda _: bloco, t, flags=re.S)
else:
    t, n3 = re.subn(r"</head>", lambda _: f"  {bloco}\n</head>", t, count=1)
assert (n1, n2, n3) == (1, 1, 1), (n1, n2, n3)
p.write_bytes((t.replace("\n", "\r\n") if "\r\n" in bruto else t).encode("utf-8"))
print("versão", v, "·", len(modulos), "módulos")
