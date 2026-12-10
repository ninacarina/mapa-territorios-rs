// Impressão em PDF A4 paisagem. O jsPDF só é baixado quando alguém clica em "Imprimir".
import { avisar } from "./util.js";

const JSPDF = "https://unpkg.com/jspdf@2.5.2/dist/jspdf.umd.min.js";

function carregarScript(src) {
  return new Promise((ok, erro) => {
    if (window.jspdf) return ok();
    const s = document.createElement("script");
    s.src = src;
    s.onload = ok;
    s.onerror = () => erro(new Error("não foi possível baixar o gerador de PDF"));
    document.head.append(s);
  });
}

export async function imprimir(map, { titulo, estado }) {
  avisar("Gerando o PDF…", 15000);
  try {
    await carregarScript(JSPDF);
  } catch (err) {
    avisar(`Falha ao imprimir: ${err.message}.`);
    return;
  }
  // Espera o mapa terminar de desenhar os tiles da vista atual.
  if (!map.loaded()) await new Promise((r) => map.once("idle", r));
  const canvas = map.getCanvas();
  let imagem;
  try {
    imagem = canvas.toDataURL("image/jpeg", 0.9);
  } catch {
    avisar("Um dos serviços de mapa não permite exportar a imagem. Troque o mapa de fundo e tente de novo.");
    return;
  }

  const { jsPDF } = window.jspdf;
  const doc = new jsPDF({ orientation: "landscape", unit: "mm", format: "a4" });
  const W = 297, H = 210, M = 10;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(16);
  doc.setTextColor(25, 44, 39);
  doc.text(titulo, M, M + 6);
  doc.setFont("helvetica", "normal");
  doc.setFontSize(9);
  doc.setTextColor(93, 122, 115);
  const hoje = new Date().toLocaleDateString("pt-BR");
  doc.text(`Gerado em ${hoje} · ${location.host || "arquivo local"}`, W - M, M + 6, { align: "right" });

  // Mapa: mantém a proporção do canvas dentro da área útil.
  const areaW = W - 2 * M - 70, areaH = H - 2 * M - 22;
  const prop = canvas.width / canvas.height;
  const [mw, mh] = prop > areaW / areaH ? [areaW, areaW / prop] : [areaH * prop, areaH];
  doc.addImage(imagem, "JPEG", M, M + 12, mw, mh);
  doc.setDrawColor(121, 172, 5);
  doc.rect(M, M + 12, mw, mh);

  // Legenda à direita: camadas ligadas e o modo do coroplético.
  let y = M + 16;
  const x = M + mw + 6;
  doc.setFont("helvetica", "bold");
  doc.setFontSize(10);
  doc.setTextColor(54, 89, 81);
  doc.text("Legenda", x, y);
  y += 6;
  doc.setFont("helvetica", "normal");
  doc.setFontSize(8.5);
  doc.setTextColor(25, 44, 39);
  for (const el of document.querySelectorAll("#legenda span")) {
    const cor = getComputedStyle(el.querySelector("i")).backgroundColor;
    const m = cor.match(/\d+(\.\d+)?/g)?.map(Number) ?? [200, 200, 200];
    doc.setFillColor(m[0], m[1], m[2]);
    doc.rect(x, y - 2.8, 5, 3.2, "F");
    const linhas = doc.splitTextToSize(el.textContent.trim(), W - M - x - 8);
    doc.text(linhas, x + 7, y);
    y += 4.5 * linhas.length;
    if (y > H - 30) break;
  }
  const modo = document.querySelector(".lg-t")?.textContent;
  if (modo) { y += 2; doc.setFont("helvetica", "italic"); doc.text(doc.splitTextToSize(`Municípios coloridos por: ${modo}`, W - M - x), x, y); }

  doc.setFont("helvetica", "normal");
  doc.setFontSize(7.5);
  doc.setTextColor(93, 122, 115);
  const fontes = "Fontes: BDG RS fundiário (totais por município; retomadas e quilombos em pontos; parte das localizações é aproximada); FUNAI; DNIT, SDR, CEPI, IECAM, CTI e ISA (reservas indígenas); SEMA-RS (bacias e paisagem); INCRA; IBGE; CNUC/MMA; SICAR; INPE; MapBiomas (Coleção 11 e Monitor do Crédito Rural); ANM; ANEEL; FEPAM. Fundo: " +
    (["osm", "claro"].includes(estado.base) ? "© OpenStreetMap" : estado.base === "satelite" ? "Esri World Imagery" : "nenhum") + ".";
  doc.text(doc.splitTextToSize(fontes, W - 2 * M), M, H - M - 4);

  doc.save(`territorios-rs-${new Date().toISOString().slice(0, 10)}.pdf`);
  avisar("PDF gerado.");
}
