import { describe, expect, test } from "vitest";
import type { ProductoPublico } from "../compartido/tipos";
import {
  cargarCatalogo,
  contacto,
  claveDe,
  disponibles,
  enlaceWhatsApp,
  escribirFiltros,
  etiquetaModo,
  filtrar,
  leerFiltros,
  opciones,
  pesos,
  precioDe,
  type Filtros,
} from "../sitio/negocio/catalogo";

const producto = (cambios: Partial<ProductoPublico> = {}): ProductoPublico => ({
  id: 1,
  clave: "tenis-blancos",
  nombre: "Tenis blancos",
  descripcion: null,
  modo: "encargo",
  foto: null,
  categoria: { clave: "tenis", nombre: "Tenis" },
  marca: "Marca A",
  variantes: [{ id: 1, nombre: "Talla 26", precioCentavos: 129900, disponible: true }],
  ...cambios,
});

describe("precios", () => {
  test.each([
    [129900, "$1,299"],
    [49990, "$499.90"],
    [100, "$1"],
    [12345678, "$123,456.78"],
  ])("%i centavos se muestran como %s", (centavos, texto) => {
    expect(pesos(centavos)).toBe(texto);
  });

  test("si todas las variantes cuestan igual, un solo precio", () => {
    expect(precioDe(producto())).toBe("$1,299");
  });

  test("si cuestan distinto, 'Desde' el más barato", () => {
    const p = producto({
      variantes: [
        { id: 1, nombre: "Chico", precioCentavos: 99900, disponible: true },
        { id: 2, nombre: "Grande", precioCentavos: 89900, disponible: true },
      ],
    });
    expect(precioDe(p)).toBe("Desde $899");
  });
});

describe("modo de venta", () => {
  test("existencia = Disponible ya; encargo = Por encargo", () => {
    expect(etiquetaModo(producto({ modo: "existencia" }))).toBe("Disponible ya");
    expect(etiquetaModo(producto({ modo: "encargo" }))).toBe("Por encargo");
  });

  test("las variantes agotadas no cuentan como disponibles", () => {
    const p = producto({
      variantes: [
        { id: 1, nombre: "26", precioCentavos: 100, disponible: false },
        { id: 2, nombre: "27", precioCentavos: 100, disponible: true },
      ],
    });
    expect(disponibles(p).map((v) => v.nombre)).toEqual(["27"]);
  });
});

describe("WhatsApp", () => {
  const NUMERO = "523312345678";

  test("sin número de la tienda no hay enlace", () => {
    expect(enlaceWhatsApp("", producto())).toBeNull();
    expect(enlaceWhatsApp("33 1234", producto())).toBeNull();
  });

  test("por encargo pide precio y tiempo de entrega", () => {
    const p = producto();
    const url = enlaceWhatsApp(NUMERO, p, p.variantes[0]);
    expect(url).toMatch(/^https:\/\/wa\.me\/523312345678\?text=/);
    expect(decodeURIComponent(url!.split("text=")[1]!)).toBe(
      "¡Hola! Quiero encargar: Tenis blancos · Marca A · Talla 26. ¿Me das precio y tiempo de entrega?",
    );
  });

  test("en existencia pregunta si sigue disponible", () => {
    const url = enlaceWhatsApp(NUMERO, producto({ modo: "existencia", marca: null }));
    expect(decodeURIComponent(url!.split("text=")[1]!)).toBe("¡Hola! Me interesa: Tenis blancos. ¿Sigue disponible?");
  });

  test("sin producto es un saludo general", () => {
    expect(decodeURIComponent(enlaceWhatsApp(NUMERO)!.split("text=")[1]!)).toContain("quiero más información");
  });
});

describe("cargar el catálogo", () => {
  test("regresa los productos del repositorio", async () => {
    expect(await cargarCatalogo({ todos: async () => [producto()] })).toHaveLength(1);
  });

  test("si el Worker falla, lista vacía (el sitio se queda en 'Muy pronto')", async () => {
    expect(await cargarCatalogo({ todos: async () => Promise.reject(new Error("503")) })).toEqual([]);
  });
});

describe("filtros en la dirección", () => {
  const lista = [
    producto({ id: 1, categoria: { clave: "tenis", nombre: "Tenis" }, marca: "Marca Á", modo: "existencia" }),
    producto({ id: 2, categoria: { clave: "tenis", nombre: "Tenis" }, marca: "Otra", modo: "encargo" }),
    producto({ id: 3, categoria: { clave: "bolsas", nombre: "Bolsas" }, marca: null, modo: "encargo" }),
  ];

  test("lee la dirección", () => {
    expect(leerFiltros("?categoria=tenis&marca=marca-a&modo=encargo")).toEqual({ categoria: "tenis", marca: "marca-a", modo: "encargo" });
  });

  test("ignora valores raros o peligrosos", () => {
    expect(leerFiltros("?categoria=<script>&modo=regalo&marca=")).toEqual({ categoria: null, marca: null, modo: null });
  });

  test("escribe la dirección y regresa vacía sin filtros", () => {
    expect(escribirFiltros({ categoria: "tenis", marca: null, modo: "existencia" })).toBe("?categoria=tenis&modo=existencia");
    expect(escribirFiltros({ categoria: null, marca: null, modo: null })).toBe("");
  });

  test("leer lo escrito da lo mismo", () => {
    const f = { categoria: "bolsas", marca: "otra", modo: "encargo" as const };
    expect(leerFiltros(escribirFiltros(f))).toEqual(f);
  });

  test("la clave de una marca quita acentos y símbolos", () => {
    expect(claveDe("Marca Á & Co.")).toBe("marca-a-co");
  });

  test("filtra por categoría, marca y modo", () => {
    const ids = (f: Partial<Filtros>) => filtrar(lista, { categoria: null, marca: null, modo: null, ...f }).map((p) => p.id);
    expect(ids({})).toEqual([1, 2, 3]);
    expect(ids({ categoria: "tenis" })).toEqual([1, 2]);
    expect(ids({ marca: "marca-a" })).toEqual([1]);
    expect(ids({ modo: "encargo" })).toEqual([2, 3]);
    expect(ids({ categoria: "tenis", modo: "encargo" })).toEqual([2]);
  });

  test("las opciones cuentan productos y van en orden alfabético", () => {
    expect(opciones(lista)).toEqual({
      categorias: [
        { clave: "bolsas", nombre: "Bolsas", cuantos: 1 },
        { clave: "tenis", nombre: "Tenis", cuantos: 2 },
      ],
      marcas: [
        { clave: "marca-a", nombre: "Marca Á", cuantos: 1 },
        { clave: "otra", nombre: "Otra", cuantos: 1 },
      ],
    });
  });
});

describe("contacto", () => {
  test("con WhatsApp usa WhatsApp", () => {
    expect(contacto("523312345678", "celestyashoproom", producto())?.canal).toBe("whatsapp");
  });

  test("sin WhatsApp manda a mensaje directo de Instagram", () => {
    expect(contacto("", "celestyashoproom", producto())).toEqual({ url: "https://ig.me/m/celestyashoproom", canal: "instagram" });
  });

  test("sin ninguno de los dos no hay botón", () => {
    expect(contacto("", "", producto())).toBeNull();
    expect(contacto("", "usuario raro/../", producto())).toBeNull();
  });
});
