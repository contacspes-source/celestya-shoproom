/**
 * API del panel: /panel/api/…
 *
 * Solo se llega aquí DESPUÉS de pasar el candado de Access (manejador.ts).
 * Estas rutas sí leen y escriben costos.
 *
 *   GET  /panel/api/catalogo   → categorías, marcas y todos los productos
 *                                (publicados o no) con costos.
 *   POST /panel/api/productos  → da de alta un producto con sus variantes.
 *   POST /panel/api/categorias → da de alta una categoría.
 *   POST /panel/api/marcas     → da de alta una marca.
 */
import { validarCategoriaNueva, validarMarcaNueva, validarProductoNuevo, type Resultado } from "../compartido/producto";
import type { CatalogoPanel, Categoria, Marca, ProductoNuevo, ProductoPanel } from "../compartido/tipos";
import type { BaseD1, Sentencia } from "./manejador";

const SIN_CACHE = { "Cache-Control": "no-store" };

export const json = (cuerpo: unknown, estado: number, extra: Record<string, string> = {}) =>
  new Response(JSON.stringify(cuerpo), {
    status: estado,
    headers: { "Content-Type": "application/json; charset=utf-8", "X-Content-Type-Options": "nosniff", ...SIN_CACHE, ...extra },
  });

interface FilaProducto {
  id: number;
  clave: string;
  nombre: string;
  descripcion: string | null;
  modo: "existencia" | "encargo";
  foto: string | null;
  peso_gramos: number | null;
  publicado: number;
  categoria_id: number;
  marca_id: number | null;
  actualizado_en: string;
  variante_id: number | null;
  variante: string | null;
  sku: string | null;
  upc: string | null;
  precio_centavos: number | null;
  costo_centavos: number | null;
  enlace_origen: string | null;
  disponible: number | null;
  orden: number | null;
}

const CONSULTA_PRODUCTOS = `
  select p.id, p.clave, p.nombre, p.descripcion, p.modo, p.foto, p.peso_gramos,
         p.publicado, p.categoria_id, p.marca_id, p.actualizado_en,
         v.id as variante_id, v.nombre as variante, v.sku, v.upc, v.precio_centavos,
         c.costo_centavos, c.enlace_origen, v.disponible, v.orden
  from producto p
  left join variante v on v.producto_id = p.id
  left join variante_costo c on c.variante_id = v.id
  order by p.actualizado_en desc, p.id desc, v.orden, v.id`;

/** Junta las filas (una por variante) en productos con su lista de variantes. */
export function agruparPanel(filas: FilaProducto[]): ProductoPanel[] {
  const productos = new Map<number, ProductoPanel>();
  for (const f of filas) {
    let p = productos.get(f.id);
    if (!p) {
      p = {
        id: f.id,
        clave: f.clave,
        nombre: f.nombre,
        descripcion: f.descripcion,
        modo: f.modo,
        foto: f.foto,
        pesoGramos: f.peso_gramos,
        publicado: f.publicado === 1,
        categoriaId: f.categoria_id,
        marcaId: f.marca_id,
        actualizadoEn: f.actualizado_en,
        variantes: [],
      };
      productos.set(f.id, p);
    }
    if (f.variante_id !== null) {
      p.variantes.push({
        id: f.variante_id,
        nombre: f.variante as string,
        sku: f.sku,
        upc: f.upc,
        precioCentavos: f.precio_centavos as number,
        costoCentavos: f.costo_centavos,
        enlaceOrigen: f.enlace_origen,
        disponible: f.disponible === 1,
        orden: f.orden as number,
      });
    }
  }
  return [...productos.values()];
}

async function leerCatalogo(db: BaseD1): Promise<CatalogoPanel> {
  const [categorias, marcas, productos] = await Promise.all([
    db.prepare("select id, clave, nombre, orden, publicado from categoria order by orden, nombre").all<Omit<Categoria, "publicado"> & { publicado: number }>(),
    db.prepare("select id, nombre from marca order by nombre collate nocase").all<Marca>(),
    db.prepare(CONSULTA_PRODUCTOS).all<FilaProducto>(),
  ]);
  return {
    categorias: categorias.results.map((c) => ({ ...c, publicado: c.publicado === 1 })),
    marcas: marcas.results,
    productos: agruparPanel(productos.results),
  };
}

/**
 * Las sentencias para dar de alta un producto. Van en un solo "batch":
 * D1 las corre como una transacción, así que si una falla (precio menor
 * al costo, clave repetida…) no se guarda NADA.
 * Las variantes encuentran a su producto por la clave (única).
 */
export function sentenciasAlta(db: BaseD1, p: ProductoNuevo): Sentencia[] {
  const idProducto = "(select id from producto where clave = ?)";
  const sentencias: Sentencia[] = [
    db
      .prepare(
        `insert into producto (categoria_id, marca_id, nombre, clave, descripcion, modo, peso_gramos, publicado)
         values (?, ?, ?, ?, ?, ?, ?, ?)`,
      )
      .bind(p.categoriaId, p.marcaId, p.nombre, p.clave, p.descripcion, p.modo, p.pesoGramos, p.publicado ? 1 : 0),
  ];
  p.variantes.forEach((v, orden) => {
    sentencias.push(
      db
        .prepare(
          `insert into variante (producto_id, nombre, sku, upc, precio_centavos, disponible, orden)
           values (${idProducto}, ?, ?, ?, ?, ?, ?)`,
        )
        .bind(p.clave, v.nombre, v.sku, v.upc, v.precioCentavos, v.disponible ? 1 : 0, orden),
      db
        .prepare(
          `insert into variante_costo (variante_id, costo_centavos, enlace_origen)
           values ((select id from variante where producto_id = ${idProducto} and nombre = ?), ?, ?)`,
        )
        .bind(p.clave, v.nombre, v.costoCentavos, v.enlaceOrigen),
    );
  });
  return sentencias;
}

/** Traduce un error de la base a un mensaje claro (sin mostrar detalles internos). */
export function explicarError(error: unknown, p: ProductoNuevo): { estado: number; mensaje: string } {
  const texto = error instanceof Error ? error.message : String(error);
  if (/UNIQUE constraint failed: producto\.clave/.test(texto)) return { estado: 409, mensaje: `Ya existe un producto con la clave «${p.clave}»` };
  if (/UNIQUE constraint failed: variante\.sku/.test(texto)) return { estado: 409, mensaje: "Ese SKU ya lo usa otra variante" };
  if (/FOREIGN KEY constraint failed/.test(texto)) return { estado: 400, mensaje: "La categoría o la marca no existe" };
  for (const regla of ["El costo no puede ser mayor que el precio de venta", "El precio de venta no puede ser menor que el costo"]) {
    if (texto.includes(regla)) return { estado: 400, mensaje: regla };
  }
  return { estado: 500, mensaje: "No se pudo guardar. Intenta de nuevo." };
}

/**
 * Protección contra CSRF: un sitio ajeno podría intentar que tu navegador
 * (con tu sesión de Access) mande un POST al panel. Lo evitamos exigiendo
 * que la petición venga de esta misma dirección y que sea JSON (un
 * formulario de otro sitio no puede mandar JSON sin permiso del nuestro).
 */
export function vieneDelPanel(peticion: Request): boolean {
  const origen = peticion.headers.get("Origin");
  const tipo = peticion.headers.get("Content-Type") ?? "";
  return origen === new URL(peticion.url).origin && /^application\/json\b/i.test(tipo);
}

/** Lee y revisa el JSON de una escritura (POST). Devuelve la respuesta de error o el valor limpio. */
async function leerEscritura<T>(peticion: Request, validar: (e: unknown) => Resultado<T>): Promise<Response | T> {
  if (peticion.method !== "POST") return json({ error: "Método no permitido" }, 405, { Allow: "POST" });
  if (!vieneDelPanel(peticion)) return json({ error: "Petición rechazada" }, 403);
  let cuerpo: unknown;
  try {
    cuerpo = await peticion.json();
  } catch {
    return json({ error: "Datos inválidos", errores: ["El cuerpo no es JSON válido"] }, 400);
  }
  const r = validar(cuerpo);
  return r.ok ? r.valor : json({ error: "Revisa los datos", errores: r.errores }, 400);
}

/** Da de alta algo sencillo (categoría o marca) y devuelve su id. */
async function altaSencilla(db: BaseD1, sql: string, valores: unknown[], repetido: RegExp, mensajeRepetido: string): Promise<Response> {
  try {
    const { results } = await db.prepare(sql).bind(...valores).all<{ id: number }>();
    return json({ id: results[0]?.id }, 201);
  } catch (error) {
    const texto = error instanceof Error ? error.message : String(error);
    if (repetido.test(texto)) return json({ error: mensajeRepetido, errores: [mensajeRepetido] }, 409);
    console.error("panel: falló un alta");
    return json({ error: "No se pudo guardar. Intenta de nuevo.", errores: ["No se pudo guardar. Intenta de nuevo."] }, 500);
  }
}

/** Atiende /panel/api/… (ya autenticado). */
export async function manejarApiPanel(peticion: Request, db: BaseD1, ruta: string): Promise<Response> {
  if (ruta === "/panel/api/catalogo") {
    if (peticion.method !== "GET") return json({ error: "Método no permitido" }, 405, { Allow: "GET" });
    try {
      return json(await leerCatalogo(db), 200);
    } catch {
      console.error("panel: falló la lectura del catálogo");
      return json({ error: "No se pudo leer el catálogo" }, 503);
    }
  }

  if (ruta === "/panel/api/productos") {
    const p = await leerEscritura(peticion, validarProductoNuevo);
    if (p instanceof Response) return p;
    try {
      await db.batch(sentenciasAlta(db, p));
      const { results } = await db.prepare("select id from producto where clave = ?").bind(p.clave).all<{ id: number }>();
      return json({ id: results[0]?.id, clave: p.clave }, 201);
    } catch (error) {
      const { estado, mensaje } = explicarError(error, p);
      if (estado === 500) console.error("panel: falló el alta de producto");
      return json({ error: mensaje, errores: [mensaje] }, estado);
    }
  }

  if (ruta === "/panel/api/categorias") {
    const c = await leerEscritura(peticion, validarCategoriaNueva);
    if (c instanceof Response) return c;
    return altaSencilla(
      db,
      "insert into categoria (nombre, clave, orden) values (?, ?, (select coalesce(max(orden), 0) + 1 from categoria)) returning id",
      [c.nombre, c.clave],
      /UNIQUE constraint failed: categoria\.clave/,
      `Ya existe una categoría con la clave «${c.clave}»`,
    );
  }

  if (ruta === "/panel/api/marcas") {
    const m = await leerEscritura(peticion, validarMarcaNueva);
    if (m instanceof Response) return m;
    return altaSencilla(db, "insert into marca (nombre) values (?) returning id", [m.nombre], /UNIQUE constraint failed: marca\.nombre/, `La marca «${m.nombre}» ya existe`);
  }

  return json({ error: "No existe" }, 404);
}
