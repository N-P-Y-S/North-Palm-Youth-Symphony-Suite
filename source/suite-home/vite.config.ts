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
        "emblem-gold.png",
        "emblem-blue.png",
        "donation-tracker-icon.png",
        "sounds/*.mp3",
        "fonts/*.ttf",
        "icons/*.png",
      ],
      manifest: {
        name: "NPYS Suite Home",
        short_name: "NPYS Suite",
        description:
          "Launcher for North Palm Youth Symphony apps, including Donation Tracker.",
        theme_color: "#081525",
        background_color: "#081525",
        display: "standalone",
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
        navigateFallbackDenylist: [
          /^\/North-Palm-Youth-Symphony-Suite\/donation-tracker/,
          /\/donation-tracker(\/|$)/,
          /^\/North-Palm-Youth-Symphony-Suite\/artistry-animate/,
          /\/artistry-animate(\/|$)/,
        ],
      },
    }),
  ],
});
