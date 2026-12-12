// Habla con la API del panel en el Worker (/panel/api/…).
// Es el único archivo del panel que hace peticiones.
// La sesión la pone Cloudflare Access (cookie); aquí no se maneja ninguna llave.
import type { CatalogoPanel, ProductoNuevo } from "../../compartido/tipos";

export type RespuestaAlta = { ok: true; id: number } | { ok: false; errores: string[] };

export interface RepositorioPanel {
  yo(): Promise<{ correo: string }>;
  catalogo(): Promise<CatalogoPanel>;
  crearProducto(p: ProductoNuevo): Promise<RespuestaAlta>;
  editarProducto(id: number, p: ProductoNuevo): Promise<RespuestaAlta>;
  crearCategoria(nombre: string): Promise<RespuestaAlta>;
  crearMarca(nombre: string): Promise<RespuestaAlta>;
}

async function leer<T>(r: Response): Promise<T> {
  if (!r.ok) throw new Error(`El panel respondió ${r.status}`);
  return (await r.json()) as T;
}

/** Manda un alta al Worker y traduce la respuesta. */
async function enviar(ruta: string, cuerpo: unknown, method: "POST" | "PUT" = "POST"): Promise<RespuestaAlta> {
  const r = await fetch(ruta, {
    method,
    headers: { "Content-Type": "application/json", Accept: "application/json" },
    body: JSON.stringify(cuerpo),
  });
  const datos = (await r.json().catch(() => ({}))) as { id?: number; errores?: string[]; error?: string };
  if (r.ok && typeof datos.id === "number") return { ok: true, id: datos.id };
  return { ok: false, errores: datos.errores ?? [datos.error ?? `No se pudo guardar (error ${r.status})`] };
}

export const repositorioPanel: RepositorioPanel = {
  async yo() {
    return leer(await fetch("/panel/api/yo", { headers: { Accept: "application/json" } }));
  },
  async catalogo() {
    return leer(await fetch("/panel/api/catalogo", { headers: { Accept: "application/json" } }));
  },
  crearProducto: (p) => enviar("/panel/api/productos", p),
  editarProducto: (id, p) => enviar(`/panel/api/productos/${id}`, p, "PUT"),
  crearCategoria: (nombre) => enviar("/panel/api/categorias", { nombre }),
  crearMarca: (nombre) => enviar("/panel/api/marcas", { nombre }),
};
