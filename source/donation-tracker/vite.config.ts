import { defineConfig } from "vite";
import react from "@vitejs/plugin-react";
import { VitePWA } from "vite-plugin-pwa";

export default defineConfig({
  base: "./",
  plugins: [
    react(),
    VitePWA({
      registerType: "autoUpdate",
      includeAssets: [
        "favicon.png",
        "favicon-32.png",
        "favicon-48.png",
        "apple-touch-icon.png",
        "npys-logo.jpg",
        "npys-logo-letter.png",
        "victor-signature.png",
        "sounds/*.mp3",
        "fonts/*.ttf",
        "icons/*.png",
        "suite-home-icon.png",
      ],
      manifest: {
        name: "NPYS Donation Tracker",
        short_name: "NPYS Donations",
        description:
          "Donation tracker, official receipt letters, and email templates for North Palm Youth Symphony.",
        theme_color: "#1D4B86",
        background_color: "#F7F4EC",
        display: "standalone",
        orientation: "portrait-primary",
        start_url: "./",
        scope: "./",
        lang: "en",
        icons: [
          {
            src: "./icons/icon-192.png",
            sizes: "192x192",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "./icons/icon-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "any",
          },
          {
            src: "./icons/icon-maskable-512.png",
            sizes: "512x512",
            type: "image/png",
            purpose: "maskable",
          },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,ico,png,jpg,jpeg,svg,mp3,ttf,woff2,webmanifest}"],
        navigateFallback: "index.html",
      },
    }),
  ],
});
