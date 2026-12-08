// Pide el catálogo al Worker de nuestra propia dirección (/api/catalogo).
// Es el único archivo del sitio que hace peticiones.
import type { ProductoPublico } from "../../compartido/tipos";

export interface RepositorioCatalogo {
  todos(): Promise<ProductoPublico[]>;
}

export const repositorioCatalogo: RepositorioCatalogo = {
  async todos() {
    const r = await fetch("/api/catalogo", { headers: { Accept: "application/json" } });
    if (!r.ok) throw new Error(`El catálogo respondió ${r.status}`);
    const datos: unknown = await r.json();
    if (!Array.isArray(datos)) throw new Error("Respuesta inesperada del catálogo");
    return datos as ProductoPublico[];
  },
};
