import { chromium } from "playwright";

const DEFAULT_URL =
  "https://script.google.com/macros/s/AKfycbyG0FsCpcL7PjJuAiO9muLNh35RBuX3_SY1jd5mpOJ3LiyxoZa-8xp_hFJEyVMFjSTaUw/exec";

const errors = [];
const browser = await chromium.launch({ headless: true });
const context = await browser.newContext({ viewport: { width: 1280, height: 900 } });
const page = await context.newPage();
page.on("pageerror", (err) => errors.push(`pageerror: ${err.message}`));
page.on("console", (msg) => {
  if (msg.type() === "error") errors.push(`console: ${msg.text()}`);
});

const posts = [];
page.on("request", (req) => {
  if (req.method() === "POST" && req.url().includes("script.google.com")) {
    posts.push(req.url());
  }
});

await page.goto("http://127.0.0.1:4173/", { waitUntil: "networkidle" });
await page.evaluate(() => localStorage.removeItem("npys_sheet_url"));
await page.reload({ waitUntil: "networkidle" });

await page.click("[data-testid=settings-gear]");
const filled = await page.inputValue("[data-testid=sheet-url]");
if (filled !== DEFAULT_URL) errors.push(`settings URL mismatch: ${filled}`);

await page.click("[data-testid=save-test-sheet]");
await page.waitForTimeout(2500);
const toast = await page.locator(".toast").allInnerTexts();
if (!toast.some((t) => t.includes("Connected to") && t.includes("NPYS GROK BOT OFFICE ADMINISTRATOR"))) {
  errors.push(`connection toast missing: ${toast.join(" | ")}`);
}

await page.click("text=← Back");
await page.click("[data-testid=open-folders]");
await page.waitForSelector("[data-testid=folder-status]");
await page.waitForFunction(() => {
  const el = document.querySelector("[data-testid=folder-status]");
  return el && !el.textContent?.includes("Refreshing");
});
const body = await page.locator("body").innerText();
if (body.includes("Google Sheet not linked")) {
  errors.push("Folders still thinks the sheet is not linked");
}
if (!body.includes("Sheet") && !body.includes("donations")) {
  errors.push(`Folders status unexpected: ${body.slice(0, 300)}`);
}

await page.screenshot({
  path: "/opt/cursor/artifacts/folders_live_sheet.png",
  fullPage: true,
});
await page.click("text=← Back");
await page.click("[data-testid=settings-gear]");
await page.screenshot({
  path: "/opt/cursor/artifacts/settings_prefilled_sheet_url.png",
  fullPage: true,
});

if (posts.length) errors.push(`unexpected POST requests: ${posts.join(",")}`);

await browser.close();
console.log(JSON.stringify({ errors, filled, toast, posts }, null, 2));
if (errors.length) process.exit(1);
