// Último paso de la compilación: copia los encabezados de seguridad
// de Cloudflare a dist/.
import { copyFileSync, existsSync } from "node:fs";

for (const archivo of ["dist/index.html", "dist/panel/index.html"]) {
  if (!existsSync(archivo)) throw new Error(`Falta ${archivo}: compila el sitio y el panel antes de finalizar`);
}
copyFileSync("_headers", "dist/_headers");
console.log("dist/ listo.");
