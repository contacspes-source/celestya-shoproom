import { beforeEach, describe, expect, test } from "vitest";
import type { ProductoPublico } from "../compartido/tipos";
import { manejar, type Entorno } from "../worker/manejador";
import { comoD1, sqliteConMigraciones } from "./base-de-prueba";

const ORIGEN = "https://celestya-shoproom.com";
let entorno: Entorno;
let pedidosAAssets: string[];

beforeEach(() => {
  const db = sqliteConMigraciones();
  db.exec(`
    insert into categoria (id, clave, nombre) values (1, 'tenis', 'Tenis');
    insert into categoria (id, clave, nombre, publicado) values (2, 'oculta', 'Oculta', 0);
    insert into marca (id, nombre) values (1, 'Marca A');
    insert into producto (id, categoria_id, marca_id, nombre, clave, modo, foto, publicado) values
      (1, 1, 1, 'Tenis blancos', 'tenis-blancos', 'existencia', 'tenis-blancos.webp', 1),
      (2, 1, 1, 'Producto oculto', 'producto-oculto', 'encargo', null, 0),
      (3, 2, null, 'En categoría oculta', 'en-categoria-oculta', 'encargo', null, 1);
    insert into variante (id, producto_id, nombre, precio_centavos, disponible, orden) values
      (1, 1, 'Talla 26', 129900, 1, 1), (2, 1, 'Talla 27', 129900, 0, 2),
      (3, 2, 'Único', 50000, 1, 0), (4, 3, 'Único', 60000, 1, 0);
    insert into variante_costo (variante_id, costo_centavos, enlace_origen) values
      (1, 80000, 'https://proveedor.ejemplo/tenis'), (2, 80000, null), (3, 1000, null), (4, 1000, null);
  `);
  pedidosAAssets = [];
  entorno = {
    DB: comoD1(db),
    ASSETS: {
      fetch: async (p) => {
        pedidosAAssets.push(new URL(p.url).pathname);
        return new Response("archivo estático");
      },
    },
  };
});

const pedir = (ruta: string, init?: RequestInit) => manejar(new Request(ORIGEN + ruta, init), entorno);

describe("/api/catalogo", () => {
  test("devuelve los productos publicados con sus variantes", async () => {
    const r = await pedir("/api/catalogo");
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toContain("application/json");
    const productos = (await r.json()) as ProductoPublico[];
    expect(productos).toEqual([
      {
        id: 1,
        clave: "tenis-blancos",
        nombre: "Tenis blancos",
        descripcion: null,
        modo: "existencia",
        foto: "tenis-blancos.webp",
        categoria: { clave: "tenis", nombre: "Tenis" },
        marca: "Marca A",
        variantes: [
          { id: 1, nombre: "Talla 26", precioCentavos: 129900, disponible: true },
          { id: 2, nombre: "Talla 27", precioCentavos: 129900, disponible: false },
        ],
      },
    ]);
  });

  test("nunca incluye costos ni enlaces de compra", async () => {
    const texto = await (await pedir("/api/catalogo")).text();
    expect(texto).not.toMatch(/costo|enlace|origen|proveedor|80000/i);
  });

  test("se guarda en caché un minuto como máximo", async () => {
    expect((await pedir("/api/catalogo")).headers.get("Cache-Control")).toBe("public, max-age=30, s-maxage=60");
  });

  test.each(["POST", "PUT", "DELETE", "PATCH"])("rechaza %s (solo se puede leer)", async (metodo) => {
    const r = await pedir("/api/catalogo", { method: metodo });
    expect(r.status).toBe(405);
    expect(r.headers.get("Allow")).toBe("GET, HEAD");
  });

  test("si la base falla responde 503 sin mostrar el error interno", async () => {
    entorno.DB = {
      prepare: () => ({
        all: async () => {
          throw new Error("D1_ERROR: no such table: catalogo_publico");
        },
      }),
    };
    const original = console.error;
    console.error = () => {};
    const r = await pedir("/api/catalogo");
    console.error = original;
    expect(r.status).toBe(503);
    expect(await r.text()).not.toContain("D1_ERROR");
  });
});

describe("otras rutas", () => {
  test("una ruta /api/ que no existe da 404", async () => {
    expect((await pedir("/api/costos")).status).toBe(404);
  });

  test("lo que no es /api/ lo sirven los archivos estáticos", async () => {
    const r = await pedir("/");
    expect(await r.text()).toBe("archivo estático");
    expect(pedidosAAssets).toEqual(["/"]);
  });
});
