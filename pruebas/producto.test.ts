import { describe, expect, test } from "vitest";
import { claveDesde, validarCategoriaNueva, validarMarcaNueva, validarProductoNuevo } from "../compartido/producto";

const valido = (extra: Record<string, unknown> = {}) => ({
  nombre: "  Tenis Nike Air Max 90 ",
  modo: "encargo",
  categoriaId: 1,
  marcaId: null,
  variantes: [{ nombre: "Talla 26", precioCentavos: 249900, costoCentavos: 150000, enlaceOrigen: "https://tienda.ejemplo/x" }],
  ...extra,
});

describe("claveDesde", () => {
  test.each([
    ["Tenis Nike Air Max 90", "tenis-nike-air-max-90"],
    ["Perfume Ñandú «Edición» — 100 ml", "perfume-nandu-edicion-100-ml"],
    ["  ¡Oferta!  ", "oferta"],
    ["Bolsa  Coach / Café", "bolsa-coach-cafe"],
    ["", ""],
  ])("%s → %s", (texto, clave) => expect(claveDesde(texto)).toBe(clave));

  test("nunca pasa de 140 caracteres ni termina en guion", () => {
    const c = claveDesde("a".repeat(139) + " bc");
    expect(c.length).toBeLessThanOrEqual(140);
    expect(c.endsWith("-")).toBe(false);
  });
});

describe("validarProductoNuevo", () => {
  test("limpia y completa un producto válido", () => {
    const r = validarProductoNuevo(valido());
    expect(r).toEqual({
      ok: true,
      valor: {
        nombre: "Tenis Nike Air Max 90",
        clave: "tenis-nike-air-max-90",
        descripcion: null,
        modo: "encargo",
        pesoGramos: null,
        publicado: false,
        categoriaId: 1,
        marcaId: null,
        variantes: [
          { nombre: "Talla 26", sku: null, upc: null, precioCentavos: 249900, costoCentavos: 150000, enlaceOrigen: "https://tienda.ejemplo/x", disponible: true },
        ],
      },
    });
  });

  test("respeta una clave escrita a mano y publicado: true", () => {
    const r = validarProductoNuevo(valido({ clave: "air-max", publicado: true }));
    expect(r.ok && r.valor.clave).toBe("air-max");
    expect(r.ok && r.valor.publicado).toBe(true);
  });

  test("publicado solo es true si llega exactamente true", () => {
    const r = validarProductoNuevo(valido({ publicado: "sí" }));
    expect(r.ok && r.valor.publicado).toBe(false);
  });

  test.each([
    ["no es objeto", null, "Datos inválidos"],
    ["sin nombre", valido({ nombre: "   " }), "El nombre debe tener entre 1 y 120 caracteres"],
    ["clave inválida", valido({ clave: "Con Espacios" }), "La clave solo puede tener minúsculas, números y guiones"],
    ["modo raro", valido({ modo: "rifa" }), 'El modo debe ser "existencia" o "encargo"'],
    ["peso decimal", valido({ pesoGramos: 1.5 }), "El peso debe ser un número entero de gramos"],
    ["sin categoría", valido({ categoriaId: undefined }), "Elige una categoría"],
    ["marca inválida", valido({ marcaId: "Nike" }), "La marca no es válida"],
    ["sin variantes", valido({ variantes: [] }), "Agrega al menos una variante (por ejemplo «Único»)"],
    ["demasiadas variantes", valido({ variantes: Array.from({ length: 51 }, (_, i) => ({ nombre: `V${i}`, precioCentavos: 2, costoCentavos: 1 })) }), "Máximo 50 variantes por producto"],
    ["descripción larga", valido({ descripcion: "x".repeat(2001) }), "La descripción no puede pasar de 2000 caracteres"],
  ])("rechaza: %s", (_n, entrada, error) => {
    const r = validarProductoNuevo(entrada);
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errores).toContain(error);
  });

  test.each([
    ["precio cero", { nombre: "U", precioCentavos: 0, costoCentavos: 0 }, "Variante 1: el precio debe ser mayor que cero"],
    ["precio con decimales", { nombre: "U", precioCentavos: 10.5, costoCentavos: 1 }, "Variante 1: el precio debe ser mayor que cero"],
    ["costo negativo", { nombre: "U", precioCentavos: 100, costoCentavos: -1 }, "Variante 1: el costo no es válido"],
    ["precio menor al costo", { nombre: "U", precioCentavos: 100, costoCentavos: 101 }, "Variante 1: el precio no puede ser menor que el costo"],
    ["UPC con letras", { nombre: "U", precioCentavos: 100, costoCentavos: 1, upc: "12345ABC" }, "Variante 1: el UPC debe tener de 8 a 14 dígitos"],
    ["enlace sin https", { nombre: "U", precioCentavos: 100, costoCentavos: 1, enlaceOrigen: "http://x.com" }, "Variante 1: el enlace de compra debe empezar con https://"],
    ["sin nombre", { precioCentavos: 100, costoCentavos: 1 }, "Variante 1: el nombre debe tener entre 1 y 80 caracteres"],
  ])("rechaza variante: %s", (_n, variante, error) => {
    const r = validarProductoNuevo(valido({ variantes: [variante] }));
    expect(!r.ok && r.errores).toContain(error);
  });

  test("rechaza nombres de variante repetidos (sin importar mayúsculas)", () => {
    const r = validarProductoNuevo(
      valido({ variantes: [{ nombre: "Único", precioCentavos: 2, costoCentavos: 1 }, { nombre: "único", precioCentavos: 2, costoCentavos: 1 }] }),
    );
    expect(!r.ok && r.errores).toContain("Variante 2: el nombre «único» está repetido");
  });

  test("junta todos los errores, no solo el primero", () => {
    const r = validarProductoNuevo({ nombre: "", modo: "x", variantes: [] });
    expect(!r.ok && r.errores.length).toBeGreaterThanOrEqual(4);
  });
});

describe("validarCategoriaNueva y validarMarcaNueva", () => {
  test("categoría: limpia el nombre y saca la clave", () => {
    expect(validarCategoriaNueva({ nombre: " Ropa de Niña " })).toEqual({ ok: true, valor: { nombre: "Ropa de Niña", clave: "ropa-de-nina" } });
    expect(validarCategoriaNueva({ nombre: "" }).ok).toBe(false);
    expect(validarCategoriaNueva({ nombre: "!!!" }).ok).toBe(false);
    expect(validarCategoriaNueva(null).ok).toBe(false);
  });
  test("marca: 1 a 80 caracteres", () => {
    expect(validarMarcaNueva({ nombre: " Coach " })).toEqual({ ok: true, valor: { nombre: "Coach" } });
    expect(validarMarcaNueva({ nombre: "x".repeat(81) }).ok).toBe(false);
  });
});
