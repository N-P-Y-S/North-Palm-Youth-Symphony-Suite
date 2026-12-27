import { cpSync, createReadStream, existsSync, statSync } from "node:fs";
import { dirname, extname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { defineConfig, type Plugin } from "vite";

const root = dirname(fileURLToPath(import.meta.url));
const soundsRoot = resolve(root, "sounds");

function soundLibrary(): Plugin {
  return {
    name: "sound-library",
    configureServer(server) {
      server.middlewares.use("/sounds", (req, res, next) => {
        const rel = decodeURIComponent((req.url ?? "").split("?")[0] ?? "").replace(/^\/+/, "");
        const file = resolve(soundsRoot, rel);
        if (!file.startsWith(soundsRoot) || !existsSync(file) || !statSync(file).isFile()) {
          next();
          return;
        }
        res.setHeader("Content-Type", extname(file) === ".mp3" ? "audio/mpeg" : "application/octet-stream");
        createReadStream(file).pipe(res);
      });
    },
    closeBundle() {
      if (existsSync(soundsRoot)) cpSync(soundsRoot, resolve(root, "dist/sounds"), { recursive: true });
    },
  };
}

export default defineConfig({
  base: "./",
  plugins: [soundLibrary()],
  build: {
    assetsDir: "assets",
    sourcemap: false,
  },
});
