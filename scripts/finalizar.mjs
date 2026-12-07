// Último paso de la compilación: copia los encabezados de seguridad
// de Cloudflare a dist/.
import { copyFileSync, existsSync } from "node:fs";

if (!existsSync("dist/index.html")) {
  throw new Error("Falta compilar el sitio antes de finalizar");
}
copyFileSync("_headers", "dist/_headers");
console.log("dist/ listo.");
