/**
 * Reglas de un producto nuevo. Las usan el panel (para avisar antes de
 * enviar) y el Worker (que NUNCA confía en lo que llega del navegador).
 * La base de datos tiene sus propias reglas además de éstas.
 */
import type { Modo, ProductoNuevo, VarianteNueva } from "./tipos";

export const MAX_VARIANTES = 50;

/** "Tenis Nike Air Max 90" → "tenis-nike-air-max-90" (sin acentos ni símbolos). */
export function claveDesde(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "")
    .slice(0, 140)
    .replace(/-+$/, "");
}

const esClave = (c: string) => /^[a-z0-9]+(-[a-z0-9]+)*$/.test(c) && c.length <= 140;
const esEnteroPositivo = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n > 0;
const esEnteroNoNegativo = (n: unknown): n is number => typeof n === "number" && Number.isSafeInteger(n) && n >= 0;
const textoOpcional = (v: unknown): string | null => (typeof v === "string" && v.trim() !== "" ? v.trim() : null);

export type Resultado<T> = { ok: true; valor: T } | { ok: false; errores: string[] };

/**
 * Revisa y limpia un producto nuevo que llegó como JSON (de tipo desconocido).
 * Devuelve el producto limpio o la lista de errores en español.
 */
export function validarProductoNuevo(entrada: unknown): Resultado<ProductoNuevo> {
  const errores: string[] = [];
  if (!entrada || typeof entrada !== "object" || Array.isArray(entrada)) return { ok: false, errores: ["Datos inválidos"] };
  const e = entrada as Record<string, unknown>;

  const nombre = typeof e.nombre === "string" ? e.nombre.trim() : "";
  if (nombre.length < 1 || nombre.length > 120) errores.push("El nombre debe tener entre 1 y 120 caracteres");

  const clave = typeof e.clave === "string" && e.clave.trim() !== "" ? e.clave.trim() : claveDesde(nombre);
  if (!esClave(clave)) errores.push("La clave solo puede tener minúsculas, números y guiones");

  const descripcion = textoOpcional(e.descripcion);
  if (descripcion && descripcion.length > 2000) errores.push("La descripción no puede pasar de 2000 caracteres");

  const modo = e.modo as Modo;
  if (modo !== "existencia" && modo !== "encargo") errores.push('El modo debe ser "existencia" o "encargo"');

  const pesoGramos = e.pesoGramos === null || e.pesoGramos === undefined || e.pesoGramos === "" ? null : e.pesoGramos;
  if (pesoGramos !== null && !esEnteroPositivo(pesoGramos)) errores.push("El peso debe ser un número entero de gramos");

  if (!esEnteroPositivo(e.categoriaId)) errores.push("Elige una categoría");
  const marcaId = e.marcaId === null || e.marcaId === undefined ? null : e.marcaId;
  if (marcaId !== null && !esEnteroPositivo(marcaId)) errores.push("La marca no es válida");

  const variantes: VarianteNueva[] = [];
  if (!Array.isArray(e.variantes) || e.variantes.length === 0) {
    errores.push("Agrega al menos una variante (por ejemplo «Único»)");
  } else if (e.variantes.length > MAX_VARIANTES) {
    errores.push(`Máximo ${MAX_VARIANTES} variantes por producto`);
  } else {
    const nombres = new Set<string>();
    e.variantes.forEach((bruta: unknown, i) => {
      const n = i + 1;
      const v = (bruta && typeof bruta === "object" ? bruta : {}) as Record<string, unknown>;
      const vNombre = typeof v.nombre === "string" ? v.nombre.trim() : "";
      if (vNombre.length < 1 || vNombre.length > 80) errores.push(`Variante ${n}: el nombre debe tener entre 1 y 80 caracteres`);
      else if (nombres.has(vNombre.toLowerCase())) errores.push(`Variante ${n}: el nombre «${vNombre}» está repetido`);
      nombres.add(vNombre.toLowerCase());

      const sku = textoOpcional(v.sku);
      if (sku && sku.length > 60) errores.push(`Variante ${n}: el SKU no puede pasar de 60 caracteres`);
      const upc = textoOpcional(v.upc);
      if (upc && !/^[0-9]{8,14}$/.test(upc)) errores.push(`Variante ${n}: el UPC debe tener de 8 a 14 dígitos`);

      const precio = v.precioCentavos;
      const costo = v.costoCentavos;
      if (!esEnteroPositivo(precio)) errores.push(`Variante ${n}: el precio debe ser mayor que cero`);
      if (!esEnteroNoNegativo(costo)) errores.push(`Variante ${n}: el costo no es válido`);
      if (esEnteroPositivo(precio) && esEnteroNoNegativo(costo) && costo > precio) {
        errores.push(`Variante ${n}: el precio no puede ser menor que el costo`);
      }

      const enlace = textoOpcional(v.enlaceOrigen);
      if (enlace && (!enlace.startsWith("https://") || enlace.length > 1000)) {
        errores.push(`Variante ${n}: el enlace de compra debe empezar con https://`);
      }

      if (v.id !== undefined && v.id !== null && !esEnteroPositivo(v.id)) errores.push(`Variante ${n}: el identificador no es válido`);
      variantes.push({
        ...(esEnteroPositivo(v.id) ? { id: v.id } : {}),
        nombre: vNombre,
        sku,
        upc,
        precioCentavos: precio as number,
        costoCentavos: costo as number,
        enlaceOrigen: enlace,
        disponible: v.disponible !== false,
      });
    });
  }

  if (errores.length) return { ok: false, errores };
  return {
    ok: true,
    valor: {
      nombre,
      clave,
      descripcion,
      modo,
      pesoGramos: pesoGramos as number | null,
      publicado: e.publicado === true,
      categoriaId: e.categoriaId as number,
      marcaId: marcaId as number | null,
      variantes,
    },
  };
}

export interface CategoriaNueva {
  nombre: string;
  clave: string;
}

/** Revisa una categoría nueva. La clave sale del nombre si no viene. */
export function validarCategoriaNueva(entrada: unknown): Resultado<CategoriaNueva> {
  const e = (entrada && typeof entrada === "object" ? entrada : {}) as Record<string, unknown>;
  const nombre = typeof e.nombre === "string" ? e.nombre.trim() : "";
  const clave = typeof e.clave === "string" && e.clave.trim() !== "" ? e.clave.trim() : claveDesde(nombre).slice(0, 60).replace(/-+$/, "");
  const errores: string[] = [];
  if (nombre.length < 1 || nombre.length > 80) errores.push("El nombre de la categoría debe tener entre 1 y 80 caracteres");
  else if (!esClave(clave) || clave.length > 60) errores.push("La clave de la categoría solo puede tener minúsculas, números y guiones (máximo 60)");
  return errores.length ? { ok: false, errores } : { ok: true, valor: { nombre, clave } };
}

/** Revisa una marca nueva. */
export function validarMarcaNueva(entrada: unknown): Resultado<{ nombre: string }> {
  const e = (entrada && typeof entrada === "object" ? entrada : {}) as Record<string, unknown>;
  const nombre = typeof e.nombre === "string" ? e.nombre.trim() : "";
  if (nombre.length < 1 || nombre.length > 80) return { ok: false, errores: ["El nombre de la marca debe tener entre 1 y 80 caracteres"] };
  return { ok: true, valor: { nombre } };
}
