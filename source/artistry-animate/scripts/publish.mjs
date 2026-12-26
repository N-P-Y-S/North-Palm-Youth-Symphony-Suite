import { cpSync, existsSync, mkdirSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const here = dirname(fileURLToPath(import.meta.url));
const appRoot = resolve(here, "..");
const dist = join(appRoot, "dist");
const repoRoot = resolve(appRoot, "../..");
const target = join(repoRoot, "artistry-animate");

if (!existsSync(dist)) {
  throw new Error("Build output missing. Run npm run build first.");
}

if (existsSync(target)) {
  rmSync(target, { recursive: true, force: true });
}
mkdirSync(target, { recursive: true });

for (const name of readdirSync(dist)) {
  cpSync(join(dist, name), join(target, name), { recursive: true });
}

writeFileSync(
  join(target, "README.md"),
  [
    "# Artistry Animate",
    "",
    "Production static build of Artistry Animate.",
    "Open this folder on GitHub Pages at `/North-Palm-Youth-Symphony-Suite/artistry-animate/`.",
    "",
    "This app is intentionally not listed on NPYS Suite Home.",
    "",
  ].join("\n"),
);

console.log("Published Artistry Animate to artistry-animate/.");
