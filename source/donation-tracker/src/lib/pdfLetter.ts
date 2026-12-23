import { jsPDF } from "jspdf";
import type { DonationForm } from "./types";
import {
  LETTER_FOOTER,
  LETTER_P2,
  LETTER_P3,
  LETTER_P4,
  assets,
  letterDateLine,
  letterThankYou,
  letterToLine,
} from "./letterText";

let fontsReady: Promise<void> | null = null;

async function ensureFonts(doc: jsPDF) {
  if (!fontsReady) {
    fontsReady = (async () => {
      const [regular, bold, boldItalic] = await Promise.all([
        assets.fontRegular(),
        assets.fontBold(),
        assets.fontBoldItalic(),
      ]);
      fontCache.regular = regular;
      fontCache.bold = bold;
      fontCache.boldItalic = boldItalic;
    })();
  }
  await fontsReady;
  doc.addFileToVFS("Arimo-Regular.ttf", fontCache.regular);
  doc.addFileToVFS("Arimo-Bold.ttf", fontCache.bold);
  doc.addFileToVFS("Arimo-BoldItalic.ttf", fontCache.boldItalic);
  doc.addFont("Arimo-Regular.ttf", "Arimo", "normal");
  doc.addFont("Arimo-Bold.ttf", "Arimo", "bold");
  doc.addFont("Arimo-BoldItalic.ttf", "Arimo", "bolditalic");
}

const fontCache = { regular: "", bold: "", boldItalic: "" };

/** Measured from uploads/template-letter.pdf, 11pt body text. */
const BODY_LEADING = 25.3;
const DATE_TO_TO = 29.1;
const TO_TO_P1 = 43.6;
const P1_TO_P2 = 39.8;
const PARA_GAP = 50.6;
const P4_TO_SIGNATURE = 54.6;
const SIGNATURE_H = 66.75;
const SIGNATURE_W = 120.75;
const SIGNATURE_TO_NAME = 15.0;
const SIG_LINE = 12.65;
const URL_TO_FOOTER = 38.0;
const FOOTER_LEADING = 12.65;
const PAGE_BOTTOM = 778;

function drawBlock(
  doc: jsPDF,
  text: string,
  x: number,
  y: number,
  maxW: number,
  leading: number,
): number {
  const lines = doc.splitTextToSize(text, maxW) as string[];
  lines.forEach((line, i) => {
    doc.text(line, x, y + i * leading);
  });
  return y + Math.max(0, lines.length - 1) * leading;
}

export async function generatePdfLetter(form: DonationForm): Promise<Blob> {
  const doc = new jsPDF({ unit: "pt", format: "letter" });
  await ensureFonts(doc);

  const [logo, signature] = await Promise.all([assets.logoPng(), assets.signature()]);

  const pageW = 612;
  const left = 36;
  const maxW = pageW - left - 36;

  doc.addImage(logo, "PNG", 37.5, 19.5, 468, 117);

  doc.setFont("Arimo", "normal");
  doc.setFontSize(11);
  doc.setTextColor(0, 0, 0);
  doc.setLineHeightFactor(BODY_LEADING / 11);

  let y = 152;
  y = drawBlock(doc, letterDateLine(form.date), left, y, maxW, BODY_LEADING);
  y += DATE_TO_TO;
  y = drawBlock(doc, letterToLine(form.donorName), left, y, maxW, BODY_LEADING);
  y += TO_TO_P1;
  y = drawBlock(doc, letterThankYou(form.amount), left, y, maxW, BODY_LEADING);
  y += P1_TO_P2;
  y = drawBlock(doc, LETTER_P2, left, y, maxW, BODY_LEADING);
  y += PARA_GAP;
  y = drawBlock(doc, LETTER_P3, left, y, maxW, BODY_LEADING);
  y += PARA_GAP;
  y = drawBlock(doc, LETTER_P4, left, y, maxW, BODY_LEADING);

  const signatureBlock =
    SIGNATURE_H + SIGNATURE_TO_NAME + SIG_LINE * 2 + URL_TO_FOOTER + FOOTER_LEADING + 16;
  let sigTop = y + P4_TO_SIGNATURE;
  if (sigTop + signatureBlock > PAGE_BOTTOM) {
    sigTop = Math.max(y + 18, PAGE_BOTTOM - signatureBlock);
  }

  doc.addImage(signature, "PNG", 37.5, sigTop, SIGNATURE_W, SIGNATURE_H);

  let nameY = sigTop + SIGNATURE_H + SIGNATURE_TO_NAME;
  doc.setTextColor(34, 34, 34);
  doc.setFont("Arimo", "normal");
  doc.setFontSize(11);
  doc.text("Victor Fernandez, Executive and Artistic Director", left, nameY);
  nameY += SIG_LINE;
  doc.text("North Palm Youth Symphony", left, nameY);
  nameY += SIG_LINE;

  doc.setFont("Arimo", "bold");
  doc.setTextColor(17, 85, 204);
  const url = "www.npys.org";
  doc.text(url, left, nameY);
  const urlW = doc.getTextWidth(url);
  doc.setDrawColor(17, 85, 204);
  doc.setLineWidth(0.6);
  doc.line(left, nameY + 1.7, left + urlW, nameY + 1.7);
  doc.link(left, nameY - 11, urlW, 14, { url: "https://www.npys.org" });

  doc.setFont("Arimo", "bolditalic");
  doc.setTextColor(0, 0, 0);
  doc.setFontSize(11);
  const footer = doc.splitTextToSize(LETTER_FOOTER, 545) as string[];
  let footerY = nameY + URL_TO_FOOTER;
  const footerBottom = footerY + Math.max(0, footer.length - 1) * FOOTER_LEADING + 12;
  if (footerBottom > 784) {
    footerY = 784 - Math.max(0, footer.length - 1) * FOOTER_LEADING - 12;
  }
  footer.forEach((line, i) => {
    doc.text(line, pageW / 2, footerY + i * FOOTER_LEADING, { align: "center" });
  });

  return doc.output("blob");
}
