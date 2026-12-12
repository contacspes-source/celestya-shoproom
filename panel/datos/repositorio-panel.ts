// Habla con la API del panel en el Worker (/panel/api/…).
// Es el único archivo del panel que hace peticiones.
// La sesión la pone Cloudflare Access (cookie); aquí no se maneja ninguna llave.
import type { CatalogoPanel, ProductoNuevo } from "../../compartido/tipos";

export type RespuestaAlta = { ok: true; id: number } | { ok: false; errores: string[] };

export interface RepositorioPanel {
  yo(): Promise<{ correo: string }>;
  catalogo(): Promise<CatalogoPanel>;
  crearProducto(p: ProductoNuevo): Promise<RespuestaAlta>;
}

async function leer<T>(r: Response): Promise<T> {
  if (!r.ok) throw new Error(`El panel respondió ${r.status}`);
  return (await r.json()) as T;
}

export const repositorioPanel: RepositorioPanel = {
  async yo() {
    return leer(await fetch("/panel/api/yo", { headers: { Accept: "application/json" } }));
  },
  async catalogo() {
    return leer(await fetch("/panel/api/catalogo", { headers: { Accept: "application/json" } }));
  },
  async crearProducto(p) {
    const r = await fetch("/panel/api/productos", {
      method: "POST",
      headers: { "Content-Type": "application/json", Accept: "application/json" },
      body: JSON.stringify(p),
    });
    const cuerpo = (await r.json().catch(() => ({}))) as { id?: number; errores?: string[]; error?: string };
    if (r.ok && typeof cuerpo.id === "number") return { ok: true, id: cuerpo.id };
    return { ok: false, errores: cuerpo.errores ?? [cuerpo.error ?? `No se pudo guardar (error ${r.status})`] };
  },
};
