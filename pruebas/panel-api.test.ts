import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, test } from "vitest";
import type { CatalogoPanel } from "../compartido/tipos";
import { manejarApiPanel } from "../worker/panel";
import { baseQueFalla, comoD1, sqliteConMigraciones } from "./base-de-prueba";

// Aquí probamos la API del panel SIN el candado (eso lo prueba acceso.test.ts).
const ORIGEN = "https://celestya-shoproom.com";
let db: DatabaseSync;

beforeEach(() => {
  db = sqliteConMigraciones();
  db.exec(`
    insert into categoria (id, clave, nombre, orden) values (1, 'tenis', 'Tenis', 1), (2, 'bolsas', 'Bolsas', 0);
    insert into marca (id, nombre) values (1, 'Nike'), (2, 'adidas');
  `);
});

const pedir = (ruta: string, init: RequestInit = {}) => manejarApiPanel(new Request(ORIGEN + ruta, init), comoD1(db), ruta);
const alta = (cuerpo: unknown, headers: Record<string, string> = { Origin: ORIGEN, "Content-Type": "application/json" }) =>
  pedir("/panel/api/productos", { method: "POST", headers, body: typeof cuerpo === "string" ? cuerpo : JSON.stringify(cuerpo) });

const producto = (extra: Record<string, unknown> = {}) => ({
  nombre: "Tenis Air Max",
  modo: "encargo",
  categoriaId: 1,
  marcaId: 1,
  variantes: [
    { nombre: "Talla 26", precioCentavos: 249900, costoCentavos: 150000, enlaceOrigen: "https://tienda.ejemplo/am", sku: "AM-26" },
    { nombre: "Talla 27", precioCentavos: 249900, costoCentavos: 150000, disponible: false },
  ],
  ...extra,
});

const silenciar = async <T>(f: () => Promise<T>) => {
  const original = console.error;
  console.error = () => {};
  try {
    return await f();
  } finally {
    console.error = original;
  }
};

describe("GET /panel/api/catalogo", () => {
  test("devuelve categorías, marcas y productos (también los ocultos) con costos", async () => {
    await alta(producto());
    const r = await pedir("/panel/api/catalogo");
    expect(r.status).toBe(200);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    const c = (await r.json()) as CatalogoPanel;
    expect(c.categorias.map((x) => x.clave)).toEqual(["bolsas", "tenis"]);
    expect(c.marcas.map((m) => m.nombre)).toEqual(["adidas", "Nike"]);
    expect(c.productos).toHaveLength(1);
    const p = c.productos[0]!;
    expect(p).toMatchObject({ clave: "tenis-air-max", publicado: false, categoriaId: 1, marcaId: 1, modo: "encargo" });
    expect(p.variantes).toEqual([
      expect.objectContaining({ nombre: "Talla 26", sku: "AM-26", precioCentavos: 249900, costoCentavos: 150000, enlaceOrigen: "https://tienda.ejemplo/am", disponible: true, orden: 0 }),
      expect.objectContaining({ nombre: "Talla 27", costoCentavos: 150000, enlaceOrigen: null, disponible: false, orden: 1 }),
    ]);
  });

  test("solo acepta GET", async () => {
    expect((await pedir("/panel/api/catalogo", { method: "DELETE" })).status).toBe(405);
  });

  test("si la base falla responde 503 sin detalles", async () => {
    const r = await silenciar(() => manejarApiPanel(new Request(ORIGEN + "/panel/api/catalogo"), baseQueFalla("D1_ERROR: secreto"), "/panel/api/catalogo"));
    expect(r.status).toBe(503);
    expect(await r.text()).not.toContain("secreto");
  });
});

describe("POST /panel/api/productos", () => {
  test("da de alta el producto con sus variantes y costos", async () => {
    const r = await alta(producto());
    expect(r.status).toBe(201);
    const { id, clave } = (await r.json()) as { id: number; clave: string };
    expect(clave).toBe("tenis-air-max");
    expect(db.prepare("select nombre, publicado from producto where id = ?").get(id)).toEqual({ nombre: "Tenis Air Max", publicado: 0 });
    expect(db.prepare("select count(*) n from variante where producto_id = ?").get(id)).toEqual({ n: 2 });
    expect(db.prepare("select count(*) n from variante_costo").get()).toEqual({ n: 2 });
  });

  test("un producto publicado aparece en el catálogo público, sin costos", async () => {
    await alta(producto({ publicado: true }));
    const filas = db.prepare("select * from catalogo_publico").all();
    expect(filas).toHaveLength(2);
    expect(Object.keys(filas[0]!)).not.toContain("costo_centavos");
  });

  test("datos inválidos → 400 con la lista de errores, y no guarda nada", async () => {
    const r = await alta(producto({ nombre: "", variantes: [] }));
    expect(r.status).toBe(400);
    const cuerpo = (await r.json()) as { errores: string[] };
    expect(cuerpo.errores).toContain("Agrega al menos una variante (por ejemplo «Único»)");
    expect(db.prepare("select count(*) n from producto").get()).toEqual({ n: 0 });
  });

  test("JSON roto → 400", async () => {
    expect((await alta("{no es json")).status).toBe(400);
  });

  test("clave repetida → 409 y no deja nada a medias", async () => {
    await alta(producto());
    const r = await alta(producto({ variantes: [{ nombre: "Único", precioCentavos: 100, costoCentavos: 1 }] }));
    expect(r.status).toBe(409);
    expect(((await r.json()) as { error: string }).error).toBe("Ya existe un producto con la clave «tenis-air-max»");
    expect(db.prepare("select count(*) n from variante").get()).toEqual({ n: 2 });
  });

  test("SKU repetido en otro producto → 409 y se deshace todo el alta", async () => {
    await alta(producto());
    const r = await alta(producto({ nombre: "Otro", variantes: [{ nombre: "Único", precioCentavos: 100, costoCentavos: 1, sku: "AM-26" }] }));
    expect(r.status).toBe(409);
    expect(db.prepare("select count(*) n from producto").get()).toEqual({ n: 1 });
  });

  test("categoría que no existe → 400", async () => {
    const r = await alta(producto({ categoriaId: 99 }));
    expect(r.status).toBe(400);
    expect(((await r.json()) as { error: string }).error).toBe("La categoría o la marca no existe");
  });

  test("si la base rechaza el precio menor al costo, se explica y no queda nada", async () => {
    // la validación ya lo atrapa; esto prueba que el candado de la base también funciona
    const r = await silenciar(() =>
      manejarApiPanel(
        new Request(ORIGEN + "/panel/api/productos", { method: "POST", headers: { Origin: ORIGEN, "Content-Type": "application/json" }, body: JSON.stringify(producto()) }),
        baseQueFalla("El costo no puede ser mayor que el precio de venta"),
        "/panel/api/productos",
      ),
    );
    expect(r.status).toBe(400);
    expect(((await r.json()) as { error: string }).error).toBe("El costo no puede ser mayor que el precio de venta");
  });

  test("error desconocido de la base → 500 sin detalles internos", async () => {
    const r = await silenciar(() =>
      manejarApiPanel(
        new Request(ORIGEN + "/panel/api/productos", { method: "POST", headers: { Origin: ORIGEN, "Content-Type": "application/json" }, body: JSON.stringify(producto()) }),
        baseQueFalla("D1_ERROR: disco lleno en servidor 42"),
        "/panel/api/productos",
      ),
    );
    expect(r.status).toBe(500);
    expect(await r.text()).not.toContain("servidor 42");
  });

  test.each([
    ["sin Origin", { "Content-Type": "application/json" }],
    ["Origin de otro sitio", { Origin: "https://malo.ejemplo", "Content-Type": "application/json" }],
    ["como formulario", { Origin: ORIGEN, "Content-Type": "application/x-www-form-urlencoded" }],
    ["como texto", { Origin: ORIGEN, "Content-Type": "text/plain" }],
  ])("protección CSRF: rechaza %s con 403", async (_n, headers) => {
    expect((await alta(producto(), headers as Record<string, string>)).status).toBe(403);
    expect(db.prepare("select count(*) n from producto").get()).toEqual({ n: 0 });
  });

  test("solo acepta POST", async () => {
    expect((await pedir("/panel/api/productos")).status).toBe(405);
  });
});

describe("POST /panel/api/categorias y /panel/api/marcas", () => {
  const post = (ruta: string, cuerpo: unknown, headers: Record<string, string> = { Origin: ORIGEN, "Content-Type": "application/json" }) =>
    pedir(ruta, { method: "POST", headers, body: JSON.stringify(cuerpo) });

  test("crea una categoría con clave automática y al final del orden", async () => {
    const r = await post("/panel/api/categorias", { nombre: "  Perfumes y Lociones " });
    expect(r.status).toBe(201);
    const { id } = (await r.json()) as { id: number };
    expect(db.prepare("select clave, nombre, orden, publicado from categoria where id = ?").get(id)).toEqual({
      clave: "perfumes-y-lociones",
      nombre: "Perfumes y Lociones",
      orden: 2,
      publicado: 1,
    });
  });

  test("categoría repetida → 409 con mensaje claro", async () => {
    const r = await post("/panel/api/categorias", { nombre: "Tenis" });
    expect(r.status).toBe(409);
    expect(((await r.json()) as { error: string }).error).toBe("Ya existe una categoría con la clave «tenis»");
  });

  test("categoría sin nombre → 400", async () => {
    expect((await post("/panel/api/categorias", { nombre: " " })).status).toBe(400);
  });

  test("crea una marca y rechaza repetidas sin importar mayúsculas", async () => {
    const r = await post("/panel/api/marcas", { nombre: "Coach" });
    expect(r.status).toBe(201);
    const repetida = await post("/panel/api/marcas", { nombre: "NIKE" });
    expect(repetida.status).toBe(409);
    expect(((await repetida.json()) as { error: string }).error).toBe("La marca «NIKE» ya existe");
  });

  test("marca sin nombre → 400", async () => {
    expect((await post("/panel/api/marcas", {})).status).toBe(400);
  });

  test.each(["/panel/api/categorias", "/panel/api/marcas"])("%s: protección CSRF y solo POST", async (ruta) => {
    expect((await post(ruta, { nombre: "X" }, { Origin: "https://malo.ejemplo", "Content-Type": "application/json" })).status).toBe(403);
    expect((await pedir(ruta)).status).toBe(405);
  });
});

describe("PUT /panel/api/productos/<id>", () => {
  const editar = (id: number | string, cuerpo: unknown, headers: Record<string, string> = { Origin: ORIGEN, "Content-Type": "application/json" }) =>
    pedir(`/panel/api/productos/${id}`, { method: "PUT", headers, body: JSON.stringify(cuerpo) });
  const variantesDe = (id: number) =>
    db
      .prepare("select v.id, v.nombre, v.precio_centavos p, c.costo_centavos c, v.disponible d, v.orden o from variante v left join variante_costo c on c.variante_id = v.id where producto_id = ? order by v.orden")
      .all(id);
  let id: number;
  let ids: number[];

  beforeEach(async () => {
    const r = await alta(producto());
    id = ((await r.json()) as { id: number }).id;
    ids = (variantesDe(id) as { id: number }[]).map((v) => v.id);
  });

  test("cambia datos, publica, edita una variante, quita otra y agrega una nueva", async () => {
    const r = await editar(id, {
      ...producto({ nombre: "Tenis Air Max 2", clave: "air-max-2", publicado: true, modo: "existencia", categoriaId: 2, marcaId: null }),
      variantes: [
        { id: ids[0], nombre: "Talla 26 MX", precioCentavos: 199900, costoCentavos: 120000, disponible: false },
        { nombre: "Talla 28", precioCentavos: 259900, costoCentavos: 150000 },
      ],
    });
    expect(r.status).toBe(200);
    expect(db.prepare("select nombre, clave, publicado, modo, categoria_id, marca_id from producto where id = ?").get(id)).toEqual({
      nombre: "Tenis Air Max 2",
      clave: "air-max-2",
      publicado: 1,
      modo: "existencia",
      categoria_id: 2,
      marca_id: null,
    });
    expect(variantesDe(id)).toEqual([
      { id: ids[0], nombre: "Talla 26 MX", p: 199900, c: 120000, d: 0, o: 0 },
      expect.objectContaining({ nombre: "Talla 28", p: 259900, c: 150000, d: 1, o: 1 }),
    ]);
    // la quitada se fue con todo y su costo: solo quedan los costos de las 2 variantes actuales
    expect(db.prepare("select count(*) n from variante_costo").get()).toEqual({ n: 2 });
    expect(db.prepare("select count(*) n from variante where nombre = 'Talla 27'").get()).toEqual({ n: 0 });
  });

  test("baja precio Y costo juntos por debajo del costo anterior (la regla de la base no estorba)", async () => {
    const r = await editar(id, { ...producto(), variantes: [{ id: ids[0], nombre: "Talla 26", precioCentavos: 100000, costoCentavos: 90000 }] });
    expect(r.status).toBe(200);
    expect(variantesDe(id)).toEqual([expect.objectContaining({ p: 100000, c: 90000 })]);
  });

  test("sube costo Y precio por encima del precio anterior", async () => {
    const r = await editar(id, { ...producto(), variantes: [{ id: ids[0], nombre: "Talla 26", precioCentavos: 400000, costoCentavos: 300000 }] });
    expect(r.status).toBe(200);
    expect(variantesDe(id)).toEqual([expect.objectContaining({ p: 400000, c: 300000 })]);
  });

  test("reemplazar todas las variantes por nuevas borra las anteriores", async () => {
    const r = await editar(id, { ...producto(), variantes: [{ nombre: "Único", precioCentavos: 5000, costoCentavos: 1000 }] });
    expect(r.status).toBe(200);
    expect(variantesDe(id)).toEqual([expect.objectContaining({ nombre: "Único" })]);
  });

  test("si algo falla no cambia NADA (todo o nada)", async () => {
    await alta(producto({ nombre: "Otro", clave: "otro", variantes: [{ nombre: "U", precioCentavos: 100, costoCentavos: 1, sku: "SKU-OTRO" }] }));
    const antes = variantesDe(id);
    const r = await editar(id, { ...producto({ nombre: "Cambiado" }), variantes: [{ id: ids[0], nombre: "Talla 26", precioCentavos: 1000, costoCentavos: 1, sku: "SKU-OTRO" }] });
    expect(r.status).toBe(409);
    expect(variantesDe(id)).toEqual(antes);
    expect(db.prepare("select nombre from producto where id = ?").get(id)).toEqual({ nombre: "Tenis Air Max" });
  });

  test("no deja tocar variantes de otro producto", async () => {
    const otro = await alta(producto({ nombre: "Otro", clave: "otro", variantes: [{ nombre: "U", precioCentavos: 100, costoCentavos: 1 }] }));
    const idOtro = ((await otro.json()) as { id: number }).id;
    const ajena = (variantesDe(idOtro) as { id: number }[])[0]!.id;
    const r = await editar(id, { ...producto(), variantes: [{ id: ajena, nombre: "Robada", precioCentavos: 1, costoCentavos: 0 }] });
    expect(r.status).toBe(400);
    expect(variantesDe(idOtro)).toEqual([expect.objectContaining({ nombre: "U" })]);
  });

  test("producto que no existe → 404; datos inválidos → 400; nombres de variante chocando → 409", async () => {
    expect((await editar(999, producto())).status).toBe(404);
    expect((await editar(id, producto({ nombre: "" }))).status).toBe(400);
    const r = await editar(id, { ...producto(), variantes: [{ id: ids[0], nombre: "Talla 27", precioCentavos: 249900, costoCentavos: 1 }, { id: ids[1], nombre: "Talla 26", precioCentavos: 249900, costoCentavos: 1 }] });
    expect(r.status).toBe(409);
  });

  test("solo PUT, con protección CSRF", async () => {
    expect((await pedir(`/panel/api/productos/${id}`, { method: "POST" })).status).toBe(405);
    expect((await editar(id, producto(), { Origin: "https://malo.ejemplo", "Content-Type": "application/json" })).status).toBe(403);
  });
});
