import tailwindcss from "@tailwindcss/vite";
import react from "@vitejs/plugin-react";
import { defineConfig } from "vite";

// `base` matches the GitHub Pages path: https://<user>.github.io/gamedev-org-kit/
export default defineConfig({
  base: process.env.GITHUB_PAGES ? "/gamedev-org-kit/" : "/",
  plugins: [react(), tailwindcss()],
});
