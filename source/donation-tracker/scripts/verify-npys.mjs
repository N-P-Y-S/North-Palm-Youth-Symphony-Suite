import { chromium } from "playwright";
import fs from "node:fs";
import path from "node:path";
import { execSync } from "node:child_process";

const outDir = "/tmp/npys-verify";
fs.mkdirSync(outDir, { recursive: true });
fs.mkdirSync("/opt/cursor/artifacts", { recursive: true });

const errors = [];
const browser = await chromium.launch({ headless: true });

async function runViewport(name, viewport) {
  const context = await browser.newContext({
    viewport,
    acceptDownloads: true,
    permissions: ["clipboard-read", "clipboard-write"],
  });
  const page = await context.newPage();
  page.on("pageerror", (err) => errors.push(`${name} pageerror: ${err.message}`));
  page.on("console", (msg) => {
    if (msg.type() === "error") errors.push(`${name} console: ${msg.text()}`);
  });

  await page.goto("http://127.0.0.1:4173/", { waitUntil: "networkidle" });
  await page.waitForSelector("[data-testid=open-tracker]");
  await page.screenshot({ path: `${outDir}/${name}-home.png`, fullPage: true });

  await page.click("[data-testid=settings-gear]");
  await page.waitForSelector("[data-testid=theme-dark]");
  await page.click("[data-testid=theme-dark]");
  await page.screenshot({ path: `${outDir}/${name}-settings-dark.png`, fullPage: true });
  await page.click("[data-testid=lang-es]");
  await page.waitForTimeout(200);
  const settingsTitle = await page.locator(".screen-title").innerText();
  if (!/Configuración/.test(settingsTitle)) {
    errors.push(`${name} Spanish settings title missing: ${settingsTitle}`);
  }
  await page.click("[data-testid=sound-off]");
  await page.click("[data-testid=sound-on]");
  await page.click("[data-testid=lang-en]");
  await page.click("[data-testid=theme-light]");
  await page.click("text=← Back");

  await page.click("[data-testid=open-tracker]");
  await page.fill("[data-testid=donorName]", "Lynda Wik");
  await page.fill("[data-testid=address]", "123 Ocean Drive");
  await page.fill("[data-testid=phone]", "561-555-0100");
  await page.fill("[data-testid=email]", "lynda@example.com");
  await page.fill("[data-testid=date]", "2026-12-11");
  await page.fill("[data-testid=amount]", "1000");
  await page.locator("[data-testid=amount]").blur();
  await page.click("[data-testid=pay-Zelle]");
  await page.fill("[data-testid=description]", "Year-end gift");
  await page.screenshot({ path: `${outDir}/${name}-tracker.png`, fullPage: true });

  const amountVal = await page.inputValue("[data-testid=amount]");
  if (!amountVal.includes("1,000.00") && !amountVal.includes("1000")) {
    errors.push(`${name} amount format unexpected: ${amountVal}`);
  }

  const preview = await page.locator("[data-testid=email-preview]").innerText();
  if (!preview.includes("Lynda Wik") || !preview.includes("$1,000.00")) {
    errors.push(`${name} email preview not live-updated: ${preview.slice(0, 180)}`);
  }
  const hrefs = await page.locator("[data-testid=email-preview] a").evaluateAll((as) =>
    as.map((a) => a.getAttribute("href")),
  );
  if (!hrefs.includes("https://www.npys.org/registration") || !hrefs.includes("https://www.npys.org")) {
    errors.push(`${name} email links missing: ${hrefs.join(",")}`);
  }

  await page.click("[data-testid=copy-subject]");
  await page.waitForSelector(".copied-badge");

  await page.click("[data-testid=generate-letter]");
  await page.waitForSelector("[data-testid=download-pdf]", { timeout: 20000 });
  await page.screenshot({ path: `${outDir}/${name}-letters-ready.png`, fullPage: true });

  const [pdfDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.click("[data-testid=download-pdf]"),
  ]);
  const pdfPath = path.join(outDir, `${name}-${pdfDownload.suggestedFilename()}`);
  await pdfDownload.saveAs(pdfPath);

  const [docxDownload] = await Promise.all([
    page.waitForEvent("download"),
    page.click("[data-testid=download-docx]"),
  ]);
  const docxPath = path.join(outDir, `${name}-${docxDownload.suggestedFilename()}`);
  await docxDownload.saveAs(docxPath);

  await page.screenshot({ path: `${outDir}/${name}-saved.png`, fullPage: true });

  await page.click("[data-testid=back-home]");
  await page.click("[data-testid=open-folders]");
  await page.waitForSelector("[data-testid=folder-search]");
  await page.waitForFunction(() => {
    const el = document.querySelector("[data-testid=folder-status]");
    return el && !el.textContent?.includes("Refreshing");
  });
  await page.screenshot({ path: `${outDir}/${name}-folders.png`, fullPage: true });
  const folderText = await page.locator("body").innerText();
  if (folderText.includes("Google Sheet not linked")) {
    errors.push(`${name} folders still show sheet as unlinked`);
  }

  await context.close();
  return { pdfPath, docxPath };
}

const desktop = await runViewport("desktop", { width: 1280, height: 900 });
const mobile = await runViewport("mobile", { width: 390, height: 844 });
await browser.close();

function inspectPdf(pdfPath) {
  const py = `
import pymupdf, json, sys
doc = pymupdf.open(${JSON.stringify(pdfPath)})
page = doc[0]
text = page.get_text()
images = page.get_images(full=True)
print(json.dumps({
  "pages": doc.page_count,
  "images": len(images),
  "text": text,
  "size": __import__("os").path.getsize(${JSON.stringify(pdfPath)}),
}))
`;
  return JSON.parse(execSync(`python3 - <<'PY'\n${py}\nPY`, { encoding: "utf8" }));
}

function inspectDocx(docxPath) {
  const py = `
import zipfile, json, os
z = zipfile.ZipFile(${JSON.stringify(docxPath)})
names = z.namelist()
xml = z.read("word/document.xml").decode("utf-8", "ignore")
media = [n for n in names if n.startswith("word/media/")]
print(json.dumps({
  "size": os.path.getsize(${JSON.stringify(docxPath)}),
  "media": media,
  "hasName": "Lynda Wik" in xml,
  "hasAmount": "1,000.00" in xml,
  "hasThanks": "Thank you very much for your donation" in xml,
  "hasVictor": "Victor Fernandez" in xml,
  "hasLink": "https://www.npys.org" in xml or "npys.org" in xml,
}))
`;
  return JSON.parse(execSync(`python3 - <<'PY'\n${py}\nPY`, { encoding: "utf8" }));
}

const pdfInfo = inspectPdf(desktop.pdfPath);
const docxInfo = inspectDocx(desktop.docxPath);

if (pdfInfo.size < 1000) errors.push("PDF too small");
if (pdfInfo.images < 2) errors.push(`PDF images expected 2, got ${pdfInfo.images}`);
for (const needle of [
  "Lynda Wik",
  "1,000.00",
  "Thank you very much for your donation",
  "Victor Fernandez",
  "www.npys.org",
  "501(c)3",
]) {
  if (!pdfInfo.text.includes(needle)) errors.push(`PDF missing: ${needle}`);
}
if (docxInfo.size < 1000) errors.push("DOCX too small");
if (docxInfo.media.length < 2) errors.push(`DOCX media expected 2, got ${docxInfo.media.length}`);
if (!docxInfo.hasName || !docxInfo.hasAmount || !docxInfo.hasVictor) {
  errors.push(`DOCX content incomplete: ${JSON.stringify(docxInfo)}`);
}

// Render PDF for visual check
execSync(
  `python3 - <<'PY'
import pymupdf
doc = pymupdf.open(${JSON.stringify(desktop.pdfPath)})
pix = doc[0].get_pixmap(matrix=pymupdf.Matrix(2,2), alpha=False)
pix.save("/tmp/npys-verify/generated-letter.png")
pix.save("/opt/cursor/artifacts/generated_donation_letter.png")
PY`,
);

fs.copyFileSync("/tmp/npys-verify/desktop-home.png", "/opt/cursor/artifacts/desktop_home.png");
fs.copyFileSync("/tmp/npys-verify/mobile-home.png", "/opt/cursor/artifacts/mobile_home.png");
fs.copyFileSync("/tmp/npys-verify/desktop-tracker.png", "/opt/cursor/artifacts/desktop_tracker.png");
fs.copyFileSync("/tmp/npys-verify/mobile-tracker.png", "/opt/cursor/artifacts/mobile_tracker.png");
fs.copyFileSync("/tmp/npys-verify/desktop-settings-dark.png", "/opt/cursor/artifacts/settings_dark.png");
fs.copyFileSync("/tmp/npys-verify/desktop-folders.png", "/opt/cursor/artifacts/folders.png");
fs.copyFileSync(desktop.pdfPath, "/opt/cursor/artifacts/NPYS_Donation_Letter_Lynda_Wik.pdf");
fs.copyFileSync(desktop.docxPath, "/opt/cursor/artifacts/NPYS_Donation_Letter_Lynda_Wik.docx");

console.log(JSON.stringify({ errors, pdf: { size: pdfInfo.size, images: pdfInfo.images, pages: pdfInfo.pages }, docx: docxInfo, pdfPath: desktop.pdfPath, docxPath: desktop.docxPath }, null, 2));
if (errors.length) process.exit(1);
