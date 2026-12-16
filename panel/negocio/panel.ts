/**
 * Reglas del panel: dinero, márgenes y armado del producto que se envía.
 * No sabe nada de HTML.
 */
import { claveDesde, validarCategoriaNueva, validarMarcaNueva, validarProductoNuevo, type Resultado } from "../../compartido/producto";
import type { CatalogoPanel, Modo, ProductoNuevo, ProductoPanel } from "../../compartido/tipos";
import { repositorioPanel, type RepositorioPanel, type RespuestaAlta, type RespuestaFoto } from "../datos/repositorio-panel";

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

/** Centavos → texto para un campo del formulario: 129900 → "1299"; 129990 → "1299.90". */
export function aTextoPesos(centavos: number | null): string {
  if (centavos === null) return "";
  return centavos % 100 === 0 ? String(centavos / 100) : (centavos / 100).toFixed(2);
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
    /** id de la variante si ya existía (al editar); vacío si es nueva */
    id: string;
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
      ...(v.id ? { id: Number(v.id) } : {}),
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

/** El formulario lleno con un producto que ya existe (para editarlo). */
export function formularioDe(p: ProductoPanel): FormularioProducto {
  return {
    nombre: p.nombre,
    clave: p.clave,
    categoriaId: String(p.categoriaId),
    marcaId: p.marcaId === null ? "" : String(p.marcaId),
    modo: p.modo,
    descripcion: p.descripcion ?? "",
    pesoGramos: p.pesoGramos === null ? "" : String(p.pesoGramos),
    publicado: p.publicado,
    variantes: p.variantes.map((v) => ({
      id: String(v.id),
      nombre: v.nombre,
      precio: aTextoPesos(v.precioCentavos),
      costo: aTextoPesos(v.costoCentavos),
      enlaceOrigen: v.enlaceOrigen ?? "",
      sku: v.sku ?? "",
      upc: v.upc ?? "",
      disponible: v.disponible,
    })),
  };
}

/** Busca el nombre de una categoría o marca por id. */
export const nombreDe = (lista: { id: number; nombre: string }[], id: number | null): string =>
  id === null ? "" : (lista.find((x) => x.id === id)?.nombre ?? "");

/** Guarda el formulario: alta si no hay id, edición si lo hay. */
export async function guardarProducto(f: FormularioProducto, id: number | null = null, repo: RepositorioPanel = repositorioPanel): Promise<RespuestaAlta> {
  const r = armarProducto(f);
  if (!r.ok) return r;
  return intentar(() => (id === null ? repo.crearProducto(r.valor) : repo.editarProducto(id, r.valor)));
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

/** Lado más largo de la foto al subirla: suficiente para verse bien en la tienda y pesar poco. */
export const LADO_MAXIMO_FOTO = 1200;
const TIPOS_FOTO = ["image/webp", "image/jpeg", "image/png"];
const MAX_BYTES_FOTO = 5 * 1024 * 1024;

/** Revisa un archivo ANTES de prepararlo (lo que eligió la persona). */
export function validarArchivoFoto(tipo: string, bytes: number): string | null {
  if (!tipo.startsWith("image/")) return "Elige una imagen (JPG, PNG o WebP).";
  if (bytes > 25 * 1024 * 1024) return "La imagen es demasiado grande (más de 25 MB).";
  return null;
}

/** De lo que se arrastró o pegó, elige la primera imagen (o null si no hay). */
export function primeraImagen<T extends { type: string }>(archivos: Iterable<T>): T | null {
  for (const a of archivos) if (a.type.startsWith("image/")) return a;
  return null;
}

/** Medidas para achicar una foto sin deformarla. */
export function medidasReducidas(ancho: number, alto: number, maximo = LADO_MAXIMO_FOTO): { ancho: number; alto: number } {
  const escala = Math.min(1, maximo / Math.max(ancho, alto));
  return { ancho: Math.round(ancho * escala), alto: Math.round(alto * escala) };
}

/** Sube la foto ya preparada (achicada). */
export async function guardarFoto(id: number, foto: Blob, repo: RepositorioPanel = repositorioPanel): Promise<RespuestaFoto> {
  if (!TIPOS_FOTO.includes(foto.type)) return { ok: false, errores: ["La foto debe ser WebP, JPG o PNG."] };
  if (foto.size > MAX_BYTES_FOTO) return { ok: false, errores: ["La foto sigue pesando más de 5 MB. Prueba con otra."] };
  try {
    return await repo.subirFoto(id, foto);
  } catch {
    return { ok: false, errores: ["No hay conexión con el panel. Intenta de nuevo."] };
  }
}

export async function borrarFoto(id: number, repo: RepositorioPanel = repositorioPanel): Promise<RespuestaFoto> {
  try {
    return await repo.quitarFoto(id);
  } catch {
    return { ok: false, errores: ["No hay conexión con el panel. Intenta de nuevo."] };
  }
}

export const obtenerCatalogo = (repo: RepositorioPanel = repositorioPanel): Promise<CatalogoPanel> => repo.catalogo();
export const obtenerUsuario = (repo: RepositorioPanel = repositorioPanel) => repo.yo();
