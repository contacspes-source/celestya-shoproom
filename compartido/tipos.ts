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

// ---------------------------------------------------------------
// Panel de administración (solo viaja detrás del candado de Access).
// Aquí SÍ van costos y enlaces de compra.
// ---------------------------------------------------------------

export type Modo = "existencia" | "encargo";

export interface Categoria {
  id: number;
  clave: string;
  nombre: string;
  orden: number;
  publicado: boolean;
}

export interface Marca {
  id: number;
  nombre: string;
}

/** Variante con su costo, como la ve el panel. */
export interface VariantePanel {
  id: number;
  nombre: string;
  sku: string | null;
  upc: string | null;
  precioCentavos: number;
  /** null si todavía no se ha capturado */
  costoCentavos: number | null;
  enlaceOrigen: string | null;
  disponible: boolean;
  orden: number;
}

/** Producto completo (publicado o no), como lo ve el panel. */
export interface ProductoPanel {
  id: number;
  clave: string;
  nombre: string;
  descripcion: string | null;
  modo: Modo;
  foto: string | null;
  pesoGramos: number | null;
  publicado: boolean;
  categoriaId: number;
  marcaId: number | null;
  actualizadoEn: string;
  variantes: VariantePanel[];
}

/** Lo que el panel recibe al abrir: todo el catálogo con costos. */
export interface CatalogoPanel {
  categorias: Categoria[];
  marcas: Marca[];
  productos: ProductoPanel[];
}

/** Una variante nueva, tal como la manda el formulario. */
export interface VarianteNueva {
  /** Solo al editar: la variante que ya existe. Sin id = variante nueva. */
  id?: number;
  nombre: string;
  sku: string | null;
  upc: string | null;
  precioCentavos: number;
  costoCentavos: number;
  enlaceOrigen: string | null;
  disponible: boolean;
}

/** Un producto nuevo con sus variantes, tal como lo manda el formulario. */
export interface ProductoNuevo {
  nombre: string;
  clave: string;
  descripcion: string | null;
  modo: Modo;
  pesoGramos: number | null;
  publicado: boolean;
  categoriaId: number;
  marcaId: number | null;
  variantes: VarianteNueva[];
}
