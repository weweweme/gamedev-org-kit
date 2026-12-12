import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";
import { VitePWA } from "vite-plugin-pwa";

// `base` matches the GitHub Pages path: https://<user>.github.io/gamedev-org-kit/
export default defineConfig({
  base: process.env.GITHUB_PAGES ? "/gamedev-org-kit/" : "/",
  plugins: [
    react(),
    tailwindcss(),
    // Installable app that opens offline: the service worker precaches the whole build
    // (role library and templates are bundled), and asks before switching to a new version.
    VitePWA({
      registerType: "prompt",
      includeAssets: ["icon.svg", "apple-touch-icon.png"],
      manifest: {
        name: "gamedev-org-kit",
        short_name: "OrgKit",
        description: "게임 개발 조직도 · 역할 · 프로세스 모델 도구",
        lang: "ko",
        theme_color: "#0f172a",
        background_color: "#f8fafc",
        display: "standalone",
        icons: [
          { src: "pwa-192.png", sizes: "192x192", type: "image/png" },
          { src: "pwa-512.png", sizes: "512x512", type: "image/png" },
          { src: "pwa-maskable-512.png", sizes: "512x512", type: "image/png", purpose: "maskable" },
        ],
      },
      workbox: {
        globPatterns: ["**/*.{js,css,html,svg,png,woff2}"],
        maximumFileSizeToCacheInBytes: 6 * 1024 * 1024,
      },
    }),
  ],
});
