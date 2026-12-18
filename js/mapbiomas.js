// MapBiomas Brasil, Coleção 11 (cobertura e uso, 30 m), ao vivo pela API da plataforma.
// A API devolve uma URL de tiles do Earth Engine que expira; por isso é pedida na hora,
// e de novo se os tiles começarem a falhar.
import { CLASSES_MAPBIOMAS } from "./mapbiomas_classes.js";
import { sinalComTimeout } from "./util.js";

const API = "https://prd.plataforma.mapbiomas.org/api/v1/brazil/maps/map";
const SUBTEMA = "coverage_coverage-30m-droufo";
const LEGENDA = "coverage-bypu14";
export const ANOS = { min: 1985, max: 2025 };
export const COLECAO = "Coleção 11";
const VALIDADE_MS = 50 * 60 * 1000; // a URL do Earth Engine dura cerca de 1 h

const urls = new Map(); // ano -> { url, quando }

export async function urlTiles(ano) {
  const guardada = urls.get(ano);
  if (guardada && Date.now() - guardada.quando < VALIDADE_MS) return guardada.url;
  const params = new URLSearchParams({ subthemeKey: SUBTEMA, legendKey: LEGENDA, year: ano });
  CLASSES_MAPBIOMAS.forEach((c) => params.append("pixelValue", c.v));
  const r = await fetch(`${API}?${params}`, { headers: { "tenant-id": "mapbiomas" }, signal: sinalComTimeout(20000) });
  if (!r.ok) throw new Error(`MapBiomas: HTTP ${r.status}`);
  const { url } = await r.json();
  if (!url) throw new Error("MapBiomas não devolveu a URL dos tiles");
  urls.set(ano, { url, quando: Date.now() });
  return url;
}

const CLASSES = CLASSES_MAPBIOMAS.map((c) => ({ ...c, rgb: [1, 3, 5].map((i) => parseInt(c.cor.slice(i, i + 2), 16)) }));
const TOLERANCIA = 10;

function classeDaCor([r, g, b]) {
  const dist = (c) => Math.max(Math.abs(c.rgb[0] - r), Math.abs(c.rgb[1] - g), Math.abs(c.rgb[2] - b));
  const perto = CLASSES.reduce((a, c) => (dist(c) < dist(a) ? c : a));
  return dist(perto) <= TOLERANCIA ? perto : null;
}

// Classe no ponto: lê o pixel do mesmo tile que o mapa desenha.
export async function classeNoPonto(ano, { lng, lat }, zoomMapa) {
  const z = Math.max(0, Math.min(14, Math.round(zoomMapa)));
  const n = 2 ** z;
  const fx = ((lng + 180) / 360) * n;
  const fy = ((1 - Math.asinh(Math.tan((lat * Math.PI) / 180)) / Math.PI) / 2) * n;
  const [x, y] = [Math.floor(fx), Math.floor(fy)];
  const url = (await urlTiles(ano)).replace("{z}", z).replace("{x}", x).replace("{y}", y);
  const r = await fetch(url, { signal: sinalComTimeout(15000) });
  if (!r.ok) throw new Error(`tile HTTP ${r.status}`);
  const img = await createImageBitmap(await r.blob());
  const cv = document.createElement("canvas");
  cv.width = img.width;
  cv.height = img.height;
  const g = cv.getContext("2d", { willReadFrequently: true });
  g.drawImage(img, 0, 0);
  const px = g.getImageData(Math.floor((fx - x) * img.width), Math.floor((fy - y) * img.height), 1, 1).data;
  img.close?.();
  if (px[3] === 0) return null;
  const classe = classeDaCor(px);
  // tamanho aproximado do pixel do tile, para dizer ao usuário a precisão da leitura
  const metros = (40075016.686 / (256 * n)) * Math.cos((lat * Math.PI) / 180);
  return classe ? { ...classe, metros } : null;
}

export function esquecerUrl(ano) { urls.delete(ano); }

// Grupos para a legenda do painel.
export const GRUPOS_LEGENDA = [...new Set(CLASSES_MAPBIOMAS.map((c) => c.grupo))].map((grupo) => ({
  grupo,
  classes: CLASSES_MAPBIOMAS.filter((c) => c.grupo === grupo),
}));
