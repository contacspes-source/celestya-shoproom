/**
 * Lógica del Worker (index.ts solo la conecta).
 *
 * Casi todo el sitio son archivos estáticos que Cloudflare sirve solo
 * (este código ni se ejecuta). Solo pasan por aquí las rutas /api/*.
 *
 *   /api/catalogo → productos publicados con sus variantes, leídos de la
 *                   vista catalogo_publico de la base D1 (sin costos).
 *   /fotos/…      → fotos de productos guardadas en R2 (ver fotos.ts).
 *   /panel/…      → el panel de administración (páginas y /panel/api/…).
 *                   Solo pasa quien trae un pase válido de Cloudflare
 *                   Access (ver acceso.ts); si no, se cierra la puerta.
 *
 * Este archivo es el ÚNICO lugar que habla con la base. Las rutas
 * públicas solo leen.
 */
import type { ProductoPublico } from "../compartido/tipos";
import { servirFoto, type BucketR2 } from "./fotos";
import { manejarApiPanel } from "./panel";
import { llavesDeAccess, paseDe, verificarPase, type ConfigAcceso, type ObtenerLlaves } from "./acceso";

/** Una sentencia de D1 (lo mínimo que usamos). */
export interface Sentencia {
  bind(...valores: unknown[]): Sentencia;
  all<T = unknown>(): Promise<{ results: T[] }>;
}

/** Lo mínimo de D1 que usamos (así las pruebas pueden usar una base falsa). */
export interface BaseD1 {
  prepare(sql: string): Sentencia;
  /** Corre varias sentencias como una transacción: o todas, o ninguna. */
  batch(sentencias: Sentencia[]): Promise<unknown[]>;
}

export interface Entorno {
  DB: BaseD1;
  ASSETS: { fetch(peticion: Request): Promise<Response> };
  /** Bucket R2 de fotos (celestya-fotos). */
  FOTOS?: BucketR2;
  /** Equipo de Cloudflare Access, p. ej. https://celestya.cloudflareaccess.com (no es secreto). */
  ACCESS_EQUIPO?: string;
  /** AUD de la aplicación del panel en Access (no es secreto). */
  ACCESS_AUD?: string;
}

/** Una fila de la vista catalogo_publico. */
interface FilaCatalogo {
  producto_id: number;
  producto_clave: string;
  producto: string;
  descripcion: string | null;
  modo: "existencia" | "encargo";
  foto: string | null;
  categoria_clave: string;
  categoria: string;
  marca: string | null;
  variante_id: number;
  variante: string;
  precio_centavos: number;
  disponible: number;
}

// Columnas escritas una por una (nunca "select *"): si algún día la vista
// tuviera una columna de más, no se filtra al público por accidente.
const CONSULTA_CATALOGO = `
  select producto_id, producto_clave, producto, descripcion, modo, foto,
         categoria_clave, categoria, marca,
         variante_id, variante, precio_centavos, disponible
  from catalogo_publico`;

const json = (cuerpo: unknown, estado: number, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", ...extra },
  });

/** Junta las filas (una por variante) en productos con su lista de variantes. */
export function agrupar(filas: FilaCatalogo[]): ProductoPublico[] {
  const productos = new Map<number, ProductoPublico>();
  for (const f of filas) {
    let p = productos.get(f.producto_id);
    if (!p) {
      p = {
        id: f.producto_id,
        clave: f.producto_clave,
        nombre: f.producto,
        descripcion: f.descripcion,
        modo: f.modo,
        foto: f.foto,
        categoria: { clave: f.categoria_clave, nombre: f.categoria },
        marca: f.marca,
        variantes: [],
      };
      productos.set(f.producto_id, p);
    }
    p.variantes.push({ id: f.variante_id, nombre: f.variante, precioCentavos: f.precio_centavos, disponible: f.disponible === 1 });
  }
  return [...productos.values()];
}

/** Lee la configuración de Access; null si falta o no tiene la forma esperada. */
export function configAcceso(entorno: Entorno): ConfigAcceso | null {
  const equipo = entorno.ACCESS_EQUIPO?.trim().replace(/\/+$/, "") ?? "";
  const aud = entorno.ACCESS_AUD?.trim() ?? "";
  // solo un equipo de Access real: así nunca le pedimos llaves a otro sitio
  if (!/^https:\/\/[a-z0-9-]+\.cloudflareaccess\.com$/.test(equipo) || !/^[a-f0-9]{64}$/.test(aud)) return null;
  return { equipo, aud };
}

const esPanel = (ruta: string) => ruta === "/panel" || ruta.startsWith("/panel/");

/** Nada del panel se guarda en caché (ni en Cloudflare ni en el navegador). */
const SIN_CACHE = { "Cache-Control": "no-store" };

async function manejarPanel(peticion: Request, entorno: Entorno, ruta: string, obtenerLlaves: ObtenerLlaves): Promise<Response> {
  const config = configAcceso(entorno);
  if (!config) {
    console.error("panel: falta configurar ACCESS_EQUIPO / ACCESS_AUD");
    return json({ error: "El panel aún no está configurado" }, 503, SIN_CACHE);
  }
  const usuario = await verificarPase(paseDe(peticion), config, obtenerLlaves);
  if (!usuario) return json({ error: "No autorizado" }, 403, SIN_CACHE);

  if (ruta === "/panel/api/yo") {
    if (peticion.method !== "GET") return json({ error: "Método no permitido" }, 405, { Allow: "GET", ...SIN_CACHE });
    return json({ correo: usuario.correo }, 200, SIN_CACHE);
  }
  if (ruta.startsWith("/panel/api/")) return manejarApiPanel(peticion, entorno.DB, ruta, entorno.FOTOS);

  // páginas del panel: archivos estáticos, pero solo después de pasar el candado
  const respuesta = await entorno.ASSETS.fetch(peticion);
  const copia = new Response(respuesta.body, respuesta);
  copia.headers.set("Cache-Control", "no-store");
  return copia;
}

export async function manejar(
  peticion: Request,
  entorno: Entorno,
  obtenerLlaves: ObtenerLlaves = llavesDeAccess,
): Promise<Response> {
  const url = new URL(peticion.url);
  if (esPanel(url.pathname)) return manejarPanel(peticion, entorno, url.pathname, obtenerLlaves);
  if (url.pathname.startsWith("/fotos/")) return servirFoto(peticion, entorno.FOTOS, url.pathname.slice("/fotos/".length));
  if (!url.pathname.startsWith("/api/")) return entorno.ASSETS.fetch(peticion);

  if (url.pathname === "/api/catalogo") {
    if (peticion.method !== "GET" && peticion.method !== "HEAD") {
      return json({ error: "Método no permitido" }, 405, { Allow: "GET, HEAD" });
    }
    try {
      const { results } = await entorno.DB.prepare(CONSULTA_CATALOGO).all<FilaCatalogo>();
      // 60 s en Cloudflare: si cambias un precio, tarda máximo un minuto en verse
      return json(agrupar(results), 200, { "Cache-Control": "public, max-age=30, s-maxage=60" });
    } catch {
      // el detalle del error se queda en los registros de Cloudflare, no se le muestra al público
      console.error("catalogo: falló la consulta a D1");
      return json({ error: "El catálogo no está disponible en este momento" }, 503);
    }
  }

  return json({ error: "No existe" }, 404);
}
