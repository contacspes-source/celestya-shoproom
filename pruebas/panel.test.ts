import { describe, expect, test } from "vitest";
import type { CatalogoPanel, ProductoNuevo, ProductoPanel } from "../compartido/tipos";
import type { RepositorioPanel } from "../panel/datos/repositorio-panel";
import { aCentavos, aTextoPesos, armarProducto, borrarFoto, formularioDe, guardarFoto, medidasReducidas, primeraImagen, validarArchivoFoto, guardarCategoria, guardarMarca, guardarProducto, margen, nombreDe, resumen, type FormularioProducto } from "../panel/negocio/panel";

describe("aCentavos", () => {
  test.each([
    ["1299", 129900],
    ["1,299", 129900],
    ["$1,299.90", 129990],
    ["499.5", 49950],
    [" 0.99 ", 99],
    ["0", 0],
  ])("%s → %i", (texto, centavos) => expect(aCentavos(texto)).toBe(centavos));

  test.each(["", "abc", "12.345", "-5", "1.2.3", "1e3"])("«%s» no es una cantidad", (texto) => {
    expect(aCentavos(texto)).toBeNaN();
  });
});

describe("margen", () => {
  test("precio 200, costo 150 → 25 %", () => expect(margen(20000, 15000)).toBe(25));
  test("redondea", () => expect(margen(30000, 20000)).toBe(33));
  test("negativo si el costo pasa del precio", () => expect(margen(10000, 12000)).toBe(-20));
  test("sin costo o con datos inválidos no hay margen", () => {
    expect(margen(10000, null)).toBeNull();
    expect(margen(Number.NaN, 100)).toBeNull();
    expect(margen(0, 0)).toBeNull();
  });
});

const producto = (cambios: Partial<ProductoPanel> = {}): ProductoPanel => ({
  id: 1,
  clave: "x",
  nombre: "X",
  descripcion: null,
  modo: "encargo",
  foto: null,
  pesoGramos: null,
  publicado: false,
  categoriaId: 1,
  marcaId: null,
  actualizadoEn: "2026-12-12T00:00:00Z",
  variantes: [
    { id: 1, nombre: "A", sku: null, upc: null, precioCentavos: 20000, costoCentavos: 15000, enlaceOrigen: null, disponible: true, orden: 0 },
    { id: 2, nombre: "B", sku: null, upc: null, precioCentavos: 30000, costoCentavos: 15000, enlaceOrigen: null, disponible: true, orden: 1 },
  ],
  ...cambios,
});

describe("resumen", () => {
  test("precio desde el más bajo y el margen más bajo", () => {
    expect(resumen(producto())).toEqual({ precio: "Desde $200", margen: "25 %", variantes: 2 });
  });
  test("un solo precio no dice «Desde»", () => {
    expect(resumen(producto({ variantes: [producto().variantes[0]!] })).precio).toBe("$200");
  });
  test("sin variantes ni costos muestra guiones", () => {
    expect(resumen(producto({ variantes: [] }))).toEqual({ precio: "—", margen: "—", variantes: 0 });
  });
});

test("nombreDe", () => {
  const lista = [{ id: 1, nombre: "Nike" }];
  expect(nombreDe(lista, 1)).toBe("Nike");
  expect(nombreDe(lista, 2)).toBe("");
  expect(nombreDe(lista, null)).toBe("");
});

const formulario = (cambios: Partial<FormularioProducto> = {}): FormularioProducto => ({
  nombre: "Perfume Árbol",
  clave: "",
  categoriaId: "2",
  marcaId: "",
  modo: "encargo",
  descripcion: "",
  pesoGramos: "350",
  publicado: true,
  variantes: [{ id: "", nombre: "100 ml", precio: "1,899", costo: "1,100.50", enlaceOrigen: "", sku: "", upc: "", disponible: true }],
  ...cambios,
});

describe("armarProducto", () => {
  test("convierte el texto del formulario a un producto listo para enviar", () => {
    expect(armarProducto(formulario())).toEqual({
      ok: true,
      valor: {
        nombre: "Perfume Árbol",
        clave: "perfume-arbol",
        descripcion: null,
        modo: "encargo",
        pesoGramos: 350,
        publicado: true,
        categoriaId: 2,
        marcaId: null,
        variantes: [{ nombre: "100 ml", sku: null, upc: null, precioCentavos: 189900, costoCentavos: 110050, enlaceOrigen: null, disponible: true }],
      },
    });
  });

  test("avisa con mensajes claros si faltan datos", () => {
    const r = armarProducto(formulario({ categoriaId: "", pesoGramos: "1.5", variantes: [{ id: "", nombre: "U", precio: "", costo: "abc", enlaceOrigen: "", sku: "", upc: "", disponible: true }] }));
    expect(r.ok).toBe(false);
    expect(!r.ok && r.errores).toEqual(
      expect.arrayContaining(["Elige una categoría", "El peso debe ser un número entero de gramos", "Variante 1: el precio debe ser mayor que cero", "Variante 1: el costo no es válido"]),
    );
  });
});

describe("guardarProducto", () => {
  const repo = (crear: RepositorioPanel["crearProducto"]): RepositorioPanel => ({
    yo: async () => ({ correo: "a@b.c" }),
    catalogo: async () => ({ categorias: [], marcas: [], productos: [] }) as CatalogoPanel,
    crearProducto: crear,
    editarProducto: (_id, p) => crear(p),
    crearCategoria: async () => ({ ok: true, id: 1 }),
    crearMarca: async () => ({ ok: true, id: 1 }),
    subirFoto: async () => ({ ok: true, foto: null }),
    quitarFoto: async () => ({ ok: true, foto: null }),
  });

  test("no envía nada si el formulario tiene errores", async () => {
    let enviados = 0;
    const r = await guardarProducto(formulario({ nombre: "" }), null, repo(async () => (enviados++, { ok: true, id: 1 })));
    expect(r.ok).toBe(false);
    expect(enviados).toBe(0);
  });

  test("envía el producto limpio y devuelve la respuesta del Worker", async () => {
    let recibido: ProductoNuevo | null = null;
    const r = await guardarProducto(formulario(), null, repo(async (p) => ((recibido = p), { ok: false, errores: ["Ya existe"] })));
    expect(recibido!.clave).toBe("perfume-arbol");
    expect(r).toEqual({ ok: false, errores: ["Ya existe"] });
  });

  test("sin conexión devuelve un mensaje, no un error", async () => {
    const r = await guardarProducto(formulario(), null, repo(async () => Promise.reject(new Error("offline"))));
    expect(r).toEqual({ ok: false, errores: ["No hay conexión con el panel. Intenta de nuevo."] });
  });
});

describe("guardarCategoria y guardarMarca", () => {
  const base: RepositorioPanel = {
    yo: async () => ({ correo: "a@b.c" }),
    catalogo: async () => ({ categorias: [], marcas: [], productos: [] }),
    crearProducto: async () => ({ ok: true, id: 1 }),
    editarProducto: async () => ({ ok: true, id: 1 }),
    crearCategoria: async () => ({ ok: true, id: 7 }),
    crearMarca: async () => Promise.reject(new Error("offline")),
    subirFoto: async () => ({ ok: true, foto: null }),
    quitarFoto: async () => ({ ok: true, foto: null }),
  };
  test("manda el nombre limpio", async () => {
    let recibido = "";
    const r = await guardarCategoria("  Bolsas ", { ...base, crearCategoria: async (n) => ((recibido = n), { ok: true, id: 7 }) });
    expect(recibido).toBe("Bolsas");
    expect(r).toEqual({ ok: true, id: 7 });
  });
  test("no manda nada si está vacío", async () => {
    let llamadas = 0;
    const r = await guardarMarca("  ", { ...base, crearMarca: async () => (llamadas++, { ok: true, id: 1 }) });
    expect(r.ok).toBe(false);
    expect(llamadas).toBe(0);
  });
  test("sin conexión devuelve un mensaje", async () => {
    expect(await guardarMarca("Coach", base)).toEqual({ ok: false, errores: ["No hay conexión con el panel. Intenta de nuevo."] });
  });
});

describe("editar", () => {
  test("aTextoPesos", () => {
    expect(aTextoPesos(129900)).toBe("1299");
    expect(aTextoPesos(129990)).toBe("1299.90");
    expect(aTextoPesos(5)).toBe("0.05");
    expect(aTextoPesos(null)).toBe("");
  });

  test("formularioDe → armarProducto devuelve el mismo producto, con ids de variante", () => {
    const p = producto({ marcaId: 3, pesoGramos: 500, publicado: true, descripcion: "Hola" });
    const r = armarProducto(formularioDe(p));
    expect(r.ok && r.valor).toMatchObject({ nombre: "X", clave: "x", marcaId: 3, pesoGramos: 500, publicado: true, descripcion: "Hola" });
    expect(r.ok && r.valor.variantes.map((v) => [v.id, v.precioCentavos, v.costoCentavos])).toEqual([
      [1, 20000, 15000],
      [2, 30000, 15000],
    ]);
  });

  test("guardarProducto con id llama a editar, sin id llama a crear", async () => {
    const llamadas: string[] = [];
    const repo: RepositorioPanel = {
      yo: async () => ({ correo: "" }),
      catalogo: async () => ({ categorias: [], marcas: [], productos: [] }),
      crearProducto: async () => (llamadas.push("crear"), { ok: true, id: 1 }),
      editarProducto: async (id) => (llamadas.push(`editar ${id}`), { ok: true, id }),
      crearCategoria: async () => ({ ok: true, id: 1 }),
      crearMarca: async () => ({ ok: true, id: 1 }),
      subirFoto: async () => ({ ok: true, foto: null }),
      quitarFoto: async () => ({ ok: true, foto: null }),
    };
    await guardarProducto(formulario(), null, repo);
    await guardarProducto(formulario(), 9, repo);
    expect(llamadas).toEqual(["crear", "editar 9"]);
  });
});

describe("fotos", () => {
  test("medidasReducidas no deforma ni agranda", () => {
    expect(medidasReducidas(4000, 3000)).toEqual({ ancho: 1200, alto: 900 });
    expect(medidasReducidas(1000, 3000)).toEqual({ ancho: 400, alto: 1200 });
    expect(medidasReducidas(800, 600)).toEqual({ ancho: 800, alto: 600 });
  });

  test("primeraImagen elige la primera imagen de lo arrastrado o pegado", () => {
    expect(primeraImagen([{ type: "text/plain" }, { type: "image/png", n: 1 }, { type: "image/jpeg" }])).toEqual({ type: "image/png", n: 1 });
    expect(primeraImagen([{ type: "application/pdf" }])).toBeNull();
    expect(primeraImagen([])).toBeNull();
  });

  test("validarArchivoFoto", () => {
    expect(validarArchivoFoto("image/heic", 3_000_000)).toBeNull();
    expect(validarArchivoFoto("application/pdf", 1000)).toBe("Elige una imagen (JPG, PNG o WebP).");
    expect(validarArchivoFoto("image/jpeg", 30 * 1024 * 1024)).toMatch(/demasiado grande/);
  });

  const repo = (subir: RepositorioPanel["subirFoto"]): RepositorioPanel => ({
    yo: async () => ({ correo: "" }),
    catalogo: async () => ({ categorias: [], marcas: [], productos: [] }),
    crearProducto: async () => ({ ok: true, id: 1 }),
    editarProducto: async () => ({ ok: true, id: 1 }),
    crearCategoria: async () => ({ ok: true, id: 1 }),
    crearMarca: async () => ({ ok: true, id: 1 }),
    subirFoto: subir,
    quitarFoto: async () => Promise.reject(new Error("offline")),
  });

  test("guardarFoto solo manda WebP/JPG/PNG de hasta 5 MB", async () => {
    let enviadas = 0;
    const r = repo(async () => (enviadas++, { ok: true, foto: "x-abc123.webp" }));
    expect((await guardarFoto(1, new Blob(["x"], { type: "image/gif" }), r)).ok).toBe(false);
    expect((await guardarFoto(1, new Blob([new Uint8Array(5 * 1024 * 1024 + 1)], { type: "image/webp" }), r)).ok).toBe(false);
    expect(await guardarFoto(1, new Blob(["x"], { type: "image/webp" }), r)).toEqual({ ok: true, foto: "x-abc123.webp" });
    expect(enviadas).toBe(1);
  });

  test("borrarFoto sin conexión devuelve un mensaje", async () => {
    expect(await borrarFoto(1, repo(async () => ({ ok: true, foto: null })))).toEqual({ ok: false, errores: ["No hay conexión con el panel. Intenta de nuevo."] });
  });
});
