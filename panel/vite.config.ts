import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// El panel se compila a dist/panel/ y se sirve en /panel/ (detrás de
// Cloudflare Access y del candado del Worker). Se compila DESPUÉS del
// sitio, sin borrar lo que el sitio dejó en dist/.
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  base: "/panel/",
  publicDir: false,
  build: {
    outDir: fileURLToPath(new URL("../dist/panel", import.meta.url)),
    emptyOutDir: true,
    target: "es2022",
  },
  server: { port: 5175 },
});
