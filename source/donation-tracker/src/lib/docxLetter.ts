import {
  AlignmentType,
  Document,
  ExternalHyperlink,
  ImageRun,
  LineRuleType,
  Packer,
  Paragraph,
  TextRun,
  UnderlineType,
} from "docx";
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

const NAVY = "222222";
const LINK = "1155CC";

/** Template leading: 25.3pt body, 12.65pt signature/footer. 1pt = 20 twips. */
const BODY_LINE = 506;
const TIGHT_LINE = 253;

function pt(value: number): number {
  return Math.round(value * 20);
}

function textPara(
  text: string,
  opts: { after: number; line?: number; bold?: boolean; italics?: boolean; color?: string; center?: boolean },
): Paragraph {
  return new Paragraph({
    alignment: opts.center ? AlignmentType.CENTER : AlignmentType.LEFT,
    spacing: {
      after: pt(opts.after),
      line: opts.line ?? BODY_LINE,
      lineRule: LineRuleType.EXACT,
    },
    children: [
      new TextRun({
        text,
        font: "Arial",
        size: 22,
        bold: opts.bold,
        italics: opts.italics,
        color: opts.color,
      }),
    ],
  });
}

export async function generateDocxLetter(form: DonationForm): Promise<Blob> {
  const [logo, signature] = await Promise.all([assets.logoBytes(), assets.signatureBytes()]);

  const doc = new Document({
    styles: {
      default: {
        document: {
          run: { font: "Arial", size: 22 },
        },
      },
    },
    sections: [
      {
        properties: {
          page: {
            size: { width: 12240, height: 15840 },
            margin: { top: 390, right: 720, bottom: 560, left: 720 },
          },
        },
        children: [
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { after: 0, line: 240, lineRule: LineRuleType.AUTO },
            children: [
              new ImageRun({
                type: "png",
                data: logo,
                transformation: { width: 624, height: 156 },
                altText: {
                  name: "NPYS Logo",
                  description: "North Palm Youth Symphony official logo",
                  title: "North Palm Youth Symphony",
                },
              }),
            ],
          }),
          textPara(letterDateLine(form.date), { after: 29.1 - 25.3 }),
          textPara(letterToLine(form.donorName), { after: 43.6 - 25.3 }),
          textPara(letterThankYou(form.amount), { after: 39.8 - 25.3 }),
          textPara(LETTER_P2, { after: 50.6 - 25.3 }),
          textPara(LETTER_P3, { after: 50.6 - 25.3 }),
          textPara(LETTER_P4, { after: 42 }),
          new Paragraph({
            spacing: { before: pt(8), after: pt(4), line: 240, lineRule: LineRuleType.AUTO },
            children: [
              new ImageRun({
                type: "png",
                data: signature,
                transformation: { width: 161, height: 89 },
                altText: {
                  name: "Victor Fernandez signature",
                  description: "Handwritten signature of Victor Fernandez",
                  title: "Victor Fernandez",
                },
              }),
            ],
          }),
          textPara("Victor Fernandez, Executive and Artistic Director", {
            after: 0,
            line: TIGHT_LINE,
            color: NAVY,
          }),
          textPara("North Palm Youth Symphony", {
            after: 0,
            line: TIGHT_LINE,
            color: NAVY,
          }),
          new Paragraph({
            spacing: { after: pt(25), line: TIGHT_LINE, lineRule: LineRuleType.EXACT },
            children: [
              new ExternalHyperlink({
                link: "https://www.npys.org",
                children: [
                  new TextRun({
                    text: "www.npys.org",
                    font: "Arial",
                    size: 22,
                    bold: true,
                    color: LINK,
                    underline: { type: UnderlineType.SINGLE, color: LINK },
                  }),
                ],
              }),
            ],
          }),
          new Paragraph({
            alignment: AlignmentType.CENTER,
            spacing: { before: pt(8), line: TIGHT_LINE, lineRule: LineRuleType.EXACT },
            children: [
              new TextRun({
                text: LETTER_FOOTER,
                font: "Arial",
                size: 22,
                bold: true,
                italics: true,
              }),
            ],
          }),
        ],
      },
    ],
  });

  return await Packer.toBlob(doc);
}
