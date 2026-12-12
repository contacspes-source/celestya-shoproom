// Reglas del catálogo público. No sabe qué es HTML: se prueba solo.
import type { ProductoPublico, VariantePublica } from "../../compartido/tipos";
import { repositorioCatalogo, type RepositorioCatalogo } from "../datos/repositorio-catalogo";

const formatoPesos = new Intl.NumberFormat("es-MX", { style: "currency", currency: "MXN", maximumFractionDigits: 2 });

/** 129900 → "$1,299"; 49990 → "$499.90" (sin ".00" cuando es exacto). */
export function pesos(centavos: number): string {
  const texto = formatoPesos.format(centavos / 100);
  return centavos % 100 === 0 ? texto.replace(/\.00$/, "") : texto;
}

/** El precio a mostrar: "$1,299" o "Desde $899" si las variantes cuestan distinto. */
export function precioDe(p: ProductoPublico): string {
  const precios = p.variantes.map((v) => v.precioCentavos);
  if (precios.length === 0) return "";
  const minimo = Math.min(...precios);
  return precios.every((x) => x === minimo) ? pesos(minimo) : `Desde ${pesos(minimo)}`;
}

export function etiquetaModo(p: ProductoPublico): string {
  return p.modo === "existencia" ? "Disponible ya" : "Por encargo";
}

/** Variantes que se pueden pedir (las agotadas se muestran pero no cuentan). */
export function disponibles(p: ProductoPublico): VariantePublica[] {
  return p.variantes.filter((v) => v.disponible);
}

/** Enlace de WhatsApp con el mensaje ya escrito. null si la tienda aún no tiene número. */
export function enlaceWhatsApp(numero: string, p?: ProductoPublico, variante?: VariantePublica): string | null {
  if (!/^\d{10,15}$/.test(numero)) return null;
  let texto = "¡Hola! Vi Celestya Shoproom y quiero más información.";
  if (p) {
    const que = [p.nombre, p.marca, variante?.nombre].filter(Boolean).join(" · ");
    texto =
      p.modo === "existencia"
        ? `¡Hola! Me interesa: ${que}. ¿Sigue disponible?`
        : `¡Hola! Quiero encargar: ${que}. ¿Me das precio y tiempo de entrega?`;
  }
  return `https://wa.me/${numero}?text=${encodeURIComponent(texto)}`;
}

export interface Contacto {
  url: string;
  canal: "whatsapp" | "instagram";
}

/**
 * A dónde lleva el botón de un producto: WhatsApp (con el mensaje ya
 * escrito) si la tienda tiene número; si no, mensaje directo de Instagram.
 * null si no hay ninguno de los dos.
 */
export function contacto(numero: string, instagram: string, p?: ProductoPublico, variante?: VariantePublica): Contacto | null {
  const wa = enlaceWhatsApp(numero, p, variante);
  if (wa) return { url: wa, canal: "whatsapp" };
  if (/^[a-z0-9._]{1,30}$/i.test(instagram)) return { url: `https://ig.me/m/${instagram}`, canal: "instagram" };
  return null;
}

/** Carga el catálogo. Si falla, regresa una lista vacía y el sitio muestra "próximamente". */
export async function cargarCatalogo(repo: RepositorioCatalogo): Promise<ProductoPublico[]> {
  try {
    return await repo.todos();
  } catch {
    return [];
  }
}

/** Lo que usa la pantalla: el catálogo real, pedido al Worker. */
export const obtenerCatalogo = (): Promise<ProductoPublico[]> => cargarCatalogo(repositorioCatalogo);

// ------------------------------------------------------------ filtros
// Viven en la dirección (?categoria=tenis&modo=encargo) para que un
// anuncio o un mensaje lleve directo a una parte del catálogo.

export interface Filtros {
  categoria: string | null;
  marca: string | null;
  modo: "existencia" | "encargo" | null;
}

/** "Marca Á & Co." → "marca-a-co" (para usar la marca en la dirección). */
export function claveDe(texto: string): string {
  return texto
    .normalize("NFD")
    .replace(/[̀-ͯ]/g, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
}

export function leerFiltros(busqueda: string): Filtros {
  const q = new URLSearchParams(busqueda);
  const limpio = (v: string | null) => (v && /^[a-z0-9-]{1,140}$/.test(v) ? v : null);
  const modo = q.get("modo");
  return {
    categoria: limpio(q.get("categoria")),
    marca: limpio(q.get("marca")),
    modo: modo === "existencia" || modo === "encargo" ? modo : null,
  };
}

/** Filtros → "?categoria=tenis&modo=encargo" ("" si no hay ninguno). */
export function escribirFiltros(f: Filtros): string {
  const q = new URLSearchParams();
  if (f.categoria) q.set("categoria", f.categoria);
  if (f.marca) q.set("marca", f.marca);
  if (f.modo) q.set("modo", f.modo);
  const texto = q.toString();
  return texto ? `?${texto}` : "";
}

export function filtrar(productos: ProductoPublico[], f: Filtros): ProductoPublico[] {
  return productos.filter(
    (p) =>
      (!f.categoria || p.categoria.clave === f.categoria) &&
      (!f.marca || (p.marca !== null && claveDe(p.marca) === f.marca)) &&
      (!f.modo || p.modo === f.modo),
  );
}

export interface Opcion {
  clave: string;
  nombre: string;
  cuantos: number;
}

/** Categorías y marcas que existen en el catálogo, con cuántos productos tiene cada una. */
export function opciones(productos: ProductoPublico[]): { categorias: Opcion[]; marcas: Opcion[] } {
  const contar = (pares: { clave: string; nombre: string }[]) => {
    const mapa = new Map<string, Opcion>();
    for (const { clave, nombre } of pares) {
      const o = mapa.get(clave) ?? { clave, nombre, cuantos: 0 };
      o.cuantos++;
      mapa.set(clave, o);
    }
    return [...mapa.values()].sort((a, b) => a.nombre.localeCompare(b.nombre, "es"));
  };
  return {
    categorias: contar(productos.map((p) => p.categoria)),
    marcas: contar(productos.flatMap((p) => (p.marca ? [{ clave: claveDe(p.marca), nombre: p.marca }] : []))),
  };
}
