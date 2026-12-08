/**
 * Lógica del Worker (index.ts solo la conecta).
 *
 * Casi todo el sitio son archivos estáticos que Cloudflare sirve solo
 * (este código ni se ejecuta). Solo pasan por aquí las rutas /api/*.
 *
 *   /api/catalogo → productos publicados con sus variantes, leídos de la
 *                   vista catalogo_publico de la base D1 (sin costos).
 *
 * Este archivo es el ÚNICO lugar que habla con la base. Las rutas
 * públicas solo leen.
 */
import type { ProductoPublico } from "../compartido/tipos";

/** Lo mínimo de D1 que usamos (así las pruebas pueden usar una base falsa). */
export interface BaseD1 {
  prepare(sql: string): { all<T = unknown>(): Promise<{ results: T[] }> };
}

export interface Entorno {
  DB: BaseD1;
  ASSETS: { fetch(peticion: Request): Promise<Response> };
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

export async function manejar(peticion: Request, entorno: Entorno): Promise<Response> {
  const url = new URL(peticion.url);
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
