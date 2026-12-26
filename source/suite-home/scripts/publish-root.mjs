import { cpSync, existsSync, readdirSync, readFileSync, rmSync } from "node:fs";
import { createHash } from "node:crypto";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, "..");
const dist = join(appRoot, "dist");
const repoRoot = resolve(appRoot, "../..");

const PROTECTED = new Set(["donation-tracker", "artistry-animate", "source", ".git", ".nojekyll", "README.md"]);

const ROOT_ARTIFACTS = [
  "index.html",
  "assets",
  "icons",
  "fonts",
  "sounds",
  "manifest.webmanifest",
  "sw.js",
  "registerSW.js",
  "favicon.png",
  "favicon-32.png",
  "favicon-48.png",
  "apple-touch-icon.png",
  "emblem-gold.png",
  "emblem-blue.png",
  "donation-tracker-icon.png",
];

function isDirectory(path) {
  try {
    readdirSync(path);
    return true;
  } catch {
    return false;
  }
}

function hashTree(dir) {
  const hash = createHash("sha256");
  const walk = (current) => {
    for (const name of readdirSync(current).sort()) {
      const path = join(current, name);
      if (isDirectory(path)) walk(path);
      else {
        hash.update(path.slice(dir.length));
        hash.update(readFileSync(path));
      }
    }
  };
  walk(dir);
  return hash.digest("hex");
}

if (!existsSync(dist)) {
  throw new Error("Build output missing. Run npm run build first.");
}

const trackerDir = join(repoRoot, "donation-tracker");
const animateDir = join(repoRoot, "artistry-animate");
const sourceDir = join(repoRoot, "source");
if (!existsSync(trackerDir) || !existsSync(sourceDir)) {
  throw new Error("Refusing to publish: donation-tracker/ or source/ is missing.");
}

const trackerHashBefore = hashTree(trackerDir);
const animateHashBefore = existsSync(animateDir) ? hashTree(animateDir) : null;

for (const name of ROOT_ARTIFACTS) {
  const target = join(repoRoot, name);
  if (existsSync(target)) rmSync(target, { recursive: true, force: true });
}

for (const name of readdirSync(repoRoot)) {
  if (name.startsWith("workbox-") && name.endsWith(".js")) {
    rmSync(join(repoRoot, name), { force: true });
  }
}

for (const name of readdirSync(dist)) {
  if (PROTECTED.has(name)) {
    throw new Error(`Build output unexpectedly contains protected path: ${name}`);
  }
  cpSync(join(dist, name), join(repoRoot, name), { recursive: true });
}

const trackerHashAfter = hashTree(trackerDir);
if (trackerHashBefore !== trackerHashAfter) {
  throw new Error("donation-tracker/ changed during publish. Aborting.");
}

if (animateHashBefore !== null) {
  const animateHashAfter = hashTree(animateDir);
  if (animateHashBefore !== animateHashAfter) {
    throw new Error("artistry-animate/ changed during publish. Aborting.");
  }
}

if (!existsSync(join(repoRoot, ".nojekyll")) || !existsSync(join(repoRoot, "README.md"))) {
  throw new Error("Protected root files are missing after publish.");
}

console.log("Published NPYS Suite Home to the repository root.");
console.log("donation-tracker/ left unchanged.");
console.log("artistry-animate/ left unchanged.");
