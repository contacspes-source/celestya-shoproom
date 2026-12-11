import { fileURLToPath } from "node:url";
import { defineConfig } from "vite";

// El sitio público se compila a dist/ (raíz de la tienda).
// publico/ se copia tal cual: fotos, logos y favicon.
export default defineConfig({
  root: fileURLToPath(new URL(".", import.meta.url)),
  base: "/",
  publicDir: fileURLToPath(new URL("../publico", import.meta.url)),
  build: {
    outDir: fileURLToPath(new URL("../dist", import.meta.url)),
    emptyOutDir: true,
    target: "es2022",
    // tres páginas: la tienda, los términos y el aviso de privacidad
    rollupOptions: {
      input: {
        tienda: fileURLToPath(new URL("index.html", import.meta.url)),
        terminos: fileURLToPath(new URL("terminos.html", import.meta.url)),
        privacidad: fileURLToPath(new URL("privacidad.html", import.meta.url)),
      },
    },
  },
  server: { port: 5174 },
});
