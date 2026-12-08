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
