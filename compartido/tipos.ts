// Tipos que comparten el Worker, el sitio y el panel.
// Lo que viaja al público NUNCA lleva costos ni enlaces de compra.

/** Una variante tal como la ve el público (talla, color, modelo…). */
export interface VariantePublica {
  id: number;
  nombre: string;
  /** Precio en centavos de peso: 49990 = $499.90 */
  precioCentavos: number;
  disponible: boolean;
}

/** Un producto del catálogo público con sus variantes. */
export interface ProductoPublico {
  id: number;
  clave: string;
  nombre: string;
  descripcion: string | null;
  /** "existencia" = disponible ya; "encargo" = se pide con anticipo */
  modo: "existencia" | "encargo";
  foto: string | null;
  categoria: { clave: string; nombre: string };
  marca: string | null;
  variantes: VariantePublica[];
}
