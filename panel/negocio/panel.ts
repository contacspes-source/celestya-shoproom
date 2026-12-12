/**
 * Reglas del panel: dinero, márgenes y armado del producto que se envía.
 * No sabe nada de HTML.
 */
import { claveDesde, validarCategoriaNueva, validarMarcaNueva, validarProductoNuevo, type Resultado } from "../../compartido/producto";
import type { CatalogoPanel, Modo, ProductoNuevo, ProductoPanel } from "../../compartido/tipos";
import { repositorioPanel, type RepositorioPanel, type RespuestaAlta } from "../datos/repositorio-panel";

export { claveDesde };

import { pesos } from "../../compartido/dinero";

export { pesos };

/**
 * Lo que escribes en el formulario → centavos.
 * "1299" → 129900; "$1,299.90" → 129990; "499.5" → 49950.
 * Vacío o inválido → NaN (la validación lo rechaza con un mensaje claro).
 */
export function aCentavos(texto: string): number {
  const limpio = texto.replace(/[$\s,]/g, "");
  if (!/^\d+(\.\d{1,2})?$/.test(limpio)) return Number.NaN;
  const [enteros, decimales = ""] = limpio.split(".");
  return Number(enteros) * 100 + Number(decimales.padEnd(2, "0"));
}

/** Ganancia sobre el precio, en %: precio 200, costo 150 → 25. null si no se puede calcular. */
export function margen(precioCentavos: number, costoCentavos: number | null): number | null {
  if (costoCentavos === null || !Number.isFinite(precioCentavos) || !Number.isFinite(costoCentavos) || precioCentavos <= 0) return null;
  return Math.round(((precioCentavos - costoCentavos) / precioCentavos) * 100);
}

export interface Resumen {
  precio: string;
  margen: string;
  variantes: number;
}

/** Lo que se muestra en la lista: "desde" el precio más bajo y el margen más bajo. */
export function resumen(p: ProductoPanel): Resumen {
  const precios = p.variantes.map((v) => v.precioCentavos);
  const margenes = p.variantes.map((v) => margen(v.precioCentavos, v.costoCentavos)).filter((m): m is number => m !== null);
  const min = precios.length ? Math.min(...precios) : null;
  const variasPrecios = new Set(precios).size > 1;
  return {
    precio: min === null ? "—" : `${variasPrecios ? "Desde " : ""}${pesos(min)}`,
    margen: margenes.length ? `${Math.min(...margenes)} %` : "—",
    variantes: p.variantes.length,
  };
}

/** Lo que el formulario entrega, todo como texto (tal como viene de los campos). */
export interface FormularioProducto {
  nombre: string;
  clave: string;
  categoriaId: string;
  marcaId: string;
  modo: string;
  descripcion: string;
  pesoGramos: string;
  publicado: boolean;
  variantes: {
    nombre: string;
    precio: string;
    costo: string;
    enlaceOrigen: string;
    sku: string;
    upc: string;
    disponible: boolean;
  }[];
}

/** Convierte el formulario en un producto y lo revisa con las mismas reglas que el Worker. */
export function armarProducto(f: FormularioProducto): Resultado<ProductoNuevo> {
  const entero = (t: string) => (t.trim() === "" ? null : /^\d+$/.test(t.trim()) ? Number(t.trim()) : Number.NaN);
  return validarProductoNuevo({
    nombre: f.nombre,
    clave: f.clave,
    categoriaId: entero(f.categoriaId) ?? undefined,
    marcaId: entero(f.marcaId),
    modo: f.modo as Modo,
    descripcion: f.descripcion,
    pesoGramos: entero(f.pesoGramos),
    publicado: f.publicado,
    variantes: f.variantes.map((v) => ({
      nombre: v.nombre,
      precioCentavos: aCentavos(v.precio),
      costoCentavos: aCentavos(v.costo),
      enlaceOrigen: v.enlaceOrigen,
      sku: v.sku,
      upc: v.upc,
      disponible: v.disponible,
    })),
  });
}

/** Busca el nombre de una categoría o marca por id. */
export const nombreDe = (lista: { id: number; nombre: string }[], id: number | null): string =>
  id === null ? "" : (lista.find((x) => x.id === id)?.nombre ?? "");

export async function guardarProducto(f: FormularioProducto, repo: RepositorioPanel = repositorioPanel): Promise<RespuestaAlta> {
  const r = armarProducto(f);
  return r.ok ? intentar(() => repo.crearProducto(r.valor)) : r;
}

/** Manda un alta al repositorio; si no hay red, devuelve un mensaje en vez de tronar. */
async function intentar(alta: () => Promise<RespuestaAlta>): Promise<RespuestaAlta> {
  try {
    return await alta();
  } catch {
    return { ok: false, errores: ["No hay conexión con el panel. Intenta de nuevo."] };
  }
}

export async function guardarCategoria(nombre: string, repo: RepositorioPanel = repositorioPanel): Promise<RespuestaAlta> {
  const r = validarCategoriaNueva({ nombre });
  return r.ok ? intentar(() => repo.crearCategoria(r.valor.nombre)) : r;
}

export async function guardarMarca(nombre: string, repo: RepositorioPanel = repositorioPanel): Promise<RespuestaAlta> {
  const r = validarMarcaNueva({ nombre });
  return r.ok ? intentar(() => repo.crearMarca(r.valor.nombre)) : r;
}

export const obtenerCatalogo = (repo: RepositorioPanel = repositorioPanel): Promise<CatalogoPanel> => repo.catalogo();
export const obtenerUsuario = (repo: RepositorioPanel = repositorioPanel) => repo.yo();
