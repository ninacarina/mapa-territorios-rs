// Servidor local para testar o mapa: node servir.mjs  →  http://localhost:8080
// Aceita requisições Range, que o PMTiles precisa (o python -m http.server não aceita).
import { createServer } from "node:http";
import { createReadStream, statSync } from "node:fs";
import { extname, join, normalize, resolve } from "node:path";

const RAIZ = resolve(import.meta.dirname);
const PORTA = Number(process.env.PORT) || 8080;
const TIPOS = { ".html": "text/html; charset=utf-8", ".js": "text/javascript; charset=utf-8", ".mjs": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8", ".json": "application/json", ".geojson": "application/geo+json", ".pmtiles": "application/octet-stream",
  ".png": "image/png", ".svg": "image/svg+xml", ".webp": "image/webp" };

createServer((req, res) => {
  const caminho = decodeURIComponent(new URL(req.url, "http://x").pathname);
  const arquivo = normalize(join(RAIZ, caminho.endsWith("/") ? caminho + "index.html" : caminho));
  if (!arquivo.startsWith(RAIZ) || arquivo.includes(`${RAIZ}\\pipeline`) || arquivo.includes(`${RAIZ}/pipeline`)) { res.writeHead(403).end(); return; }
  let info;
  try { info = statSync(arquivo); if (!info.isFile()) throw 0; } catch { res.writeHead(404).end("não encontrado"); return; }
  const cab = { "Content-Type": TIPOS[extname(arquivo)] ?? "application/octet-stream", "Accept-Ranges": "bytes", "Cache-Control": "no-cache" };
  const faixa = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range ?? "");
  if (faixa) {
    const ini = faixa[1] ? +faixa[1] : info.size - +faixa[2];
    const fim = faixa[1] && faixa[2] ? Math.min(+faixa[2], info.size - 1) : info.size - 1;
    if (ini > fim || ini >= info.size) { res.writeHead(416, { "Content-Range": `bytes */${info.size}` }).end(); return; }
    res.writeHead(206, { ...cab, "Content-Range": `bytes ${ini}-${fim}/${info.size}`, "Content-Length": fim - ini + 1 });
    createReadStream(arquivo, { start: ini, end: fim }).pipe(res);
  } else {
    res.writeHead(200, { ...cab, "Content-Length": info.size });
    createReadStream(arquivo).pipe(res);
  }
}).listen(PORTA, () => console.log(`Mapa em http://localhost:${PORTA}`));
