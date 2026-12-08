/**
 * Pruebas de la base de datos (Cloudflare D1 = SQLite).
 *
 * Cada prueba crea una base nueva en memoria, le aplica TODAS las
 * migraciones en orden (igual que en Cloudflare) y revisa que la base
 * haga cumplir sus reglas aunque el código del Worker tuviera un error.
 */
import { createHash } from "node:crypto";
import { readdirSync, readFileSync } from "node:fs";
import { join } from "node:path";
import { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, test } from "vitest";

const CARPETA = join(__dirname, "..", "basedatos", "migraciones");
const migraciones = readdirSync(CARPETA)
  .filter((n) => n.endsWith(".sql"))
  .sort();

const APLICAR = join(__dirname, "..", "basedatos", "aplicar");

/** Quita los comentarios "-- …" (sin tocar lo que está entre comillas). */
function sinComentarios(sql: string): string {
  let salida = "";
  let comilla: string | null = null;
  for (let i = 0; i < sql.length; i++) {
    const c = sql[i]!;
    if (comilla) {
      salida += c;
      if (c === comilla) comilla = null;
    } else if (c === "'" || c === '"') {
      comilla = c;
      salida += c;
    } else if (c === "-" && sql[i + 1] === "-") {
      while (i < sql.length && sql[i] !== "\n") i++;
      salida += "\n";
    } else salida += c;
  }
  return salida;
}

/** Lo que quedó creado en la base, con el SQL normalizado para comparar. */
function esquema(db: DatabaseSync): string[] {
  return (db.prepare("select type, name, sql from sqlite_master where sql is not null order by type, name").all() as {
    type: string;
    name: string;
    sql: string;
  }[]).map((o) => `${o.type} ${o.name}: ${sinComentarios(o.sql).replace(/\s+/g, " ").trim()}`);
}

function baseNueva(): DatabaseSync {
  const db = new DatabaseSync(":memory:");
  db.exec("pragma foreign_keys = on"); // D1 siempre las revisa
  for (const m of migraciones) db.exec(readFileSync(join(CARPETA, m), "utf8"));
  return db;
}

describe("migraciones", () => {
  test("van numeradas en orden, sin huecos: 0001_algo.sql, 0002_otra.sql…", () => {
    migraciones.forEach((nombre, i) => {
      expect(nombre).toMatch(/^\d{4}_[a-z0-9_]+\.sql$/);
      expect(Number(nombre.slice(0, 4))).toBe(i + 1);
    });
  });

  test("ninguna migración ya registrada se editó", () => {
    // Si cambias una migración aplicada, esta prueba falla. No edites la
    // huella: escribe una migración nueva que corrija la anterior.
    const huellas = JSON.parse(readFileSync(join(CARPETA, "huellas.json"), "utf8")) as Record<string, string>;
    for (const m of migraciones) {
      const actual = createHash("sha256").update(readFileSync(join(CARPETA, m))).digest("hex");
      expect(huellas[m], `falta la huella de ${m} en huellas.json`).toBeDefined();
      expect(actual, `${m} cambió después de registrarse`).toBe(huellas[m]);
    }
  });

  test("se aplican completas en una base vacía", () => {
    expect(() => baseNueva()).not.toThrow();
  });
});

describe("archivos para pegar en la consola de D1 (basedatos/aplicar/)", () => {
  // La consola de D1 junta todo en una sola línea, así que un comentario
  // "--" se comería el resto del archivo. Por eso se pega una copia sin
  // comentarios, que debe crear exactamente lo mismo que la migración.
  test.each(migraciones)("%s tiene su copia para pegar, sin comentarios e idéntica", (m) => {
    const copia = readFileSync(join(APLICAR, m), "utf8");
    expect(sinComentarios(copia)).toBe(copia);

    const original = new DatabaseSync(":memory:");
    original.exec(readFileSync(join(CARPETA, m), "utf8"));
    const pegada = new DatabaseSync(":memory:");
    pegada.exec(copia.replace(/\n/g, " ")); // tal como la deja la consola
    expect(esquema(pegada)).toEqual(esquema(original));
    expect(esquema(pegada).length).toBeGreaterThan(0);
  });
});

describe("catálogo", () => {
  let db: DatabaseSync;
  let variante: number;

  beforeEach(() => {
    db = baseNueva();
    db.exec(`
      insert into categoria (id, clave, nombre) values (1, 'tenis', 'Tenis');
      insert into categoria (id, clave, nombre, publicado) values (2, 'oculta', 'Oculta', 0);
      insert into marca (id, nombre) values (1, 'Marca de prueba');
      insert into producto (id, categoria_id, marca_id, nombre, clave, publicado) values
        (1, 1, 1, 'Producto publicado', 'producto-publicado', 1),
        (2, 1, 1, 'Producto oculto', 'producto-oculto', 0),
        (3, 2, 1, 'En categoría oculta', 'en-categoria-oculta', 1);
      insert into variante (id, producto_id, nombre, precio_centavos) values
        (1, 1, 'Único', 50000), (2, 2, 'Único', 80000), (3, 3, 'Único', 60000);
      insert into variante_costo (variante_id, costo_centavos, enlace_origen) values
        (1, 30000, 'https://tienda.ejemplo/a'), (2, 40000, 'https://tienda.ejemplo/b'), (3, 1000, null);
    `);
    variante = 1;
  });

  const columnas = (tabla: string) =>
    (db.prepare(`select name from pragma_table_info('${tabla}')`).all() as { name: string }[]).map((c) => c.name);

  describe("lo que ve el público (vista catalogo_publico)", () => {
    test("solo productos publicados de categorías publicadas", () => {
      const filas = db.prepare("select producto_clave from catalogo_publico").all() as { producto_clave: string }[];
      expect(filas.map((f) => f.producto_clave)).toEqual(["producto-publicado"]);
    });

    test("no tiene costos ni enlaces de compra", () => {
      const cols = columnas("catalogo_publico");
      expect(cols).toContain("precio_centavos");
      expect(cols.filter((c) => /costo|enlace|origen/.test(c))).toEqual([]);
    });

    test("dar de baja un producto lo saca del catálogo sin borrarlo", () => {
      db.exec("update producto set publicado = 0 where id = 1");
      expect(db.prepare("select count(*) n from catalogo_publico").get()).toEqual({ n: 0 });
      expect(db.prepare("select count(*) n from producto where id = 1").get()).toEqual({ n: 1 });
    });
  });

  describe("precio contra costo", () => {
    test("rechaza un precio menor al costo", () => {
      expect(() => db.exec(`update variante set precio_centavos = 10000 where id = ${variante}`)).toThrow(/menor que el costo/);
    });

    test("rechaza subir el costo por encima del precio", () => {
      expect(() => db.exec(`update variante_costo set costo_centavos = 90000 where variante_id = ${variante}`)).toThrow(/mayor que el precio/);
    });

    test("rechaza registrar un costo mayor al precio", () => {
      db.exec("insert into variante (id, producto_id, nombre, precio_centavos) values (9, 1, 'Talla M', 20000)");
      expect(() => db.exec("insert into variante_costo (variante_id, costo_centavos) values (9, 25000)")).toThrow(/mayor que el precio/);
    });

    test("permite bajar costo y precio juntos (primero el costo)", () => {
      db.exec(`update variante_costo set costo_centavos = 15000 where variante_id = ${variante}`);
      db.exec(`update variante set precio_centavos = 25000 where id = ${variante}`);
      expect(db.prepare(`select precio_centavos p from variante where id = ${variante}`).get()).toEqual({ p: 25000 });
    });

    test("precio igual al costo sí se permite", () => {
      expect(() => db.exec(`update variante set precio_centavos = 30000 where id = ${variante}`)).not.toThrow();
    });
  });

  describe("datos que la base rechaza", () => {
    test.each([
      ["clave con mayúsculas", "insert into categoria (clave, nombre) values ('Tenis', 'x')"],
      ["clave con espacios", "insert into categoria (clave, nombre) values ('tenis nike', 'x')"],
      ["clave con guion al inicio", "insert into categoria (clave, nombre) values ('-tenis', 'x')"],
      ["clave con doble guion", "insert into categoria (clave, nombre) values ('te--nis', 'x')"],
      ["nombre vacío", "insert into categoria (clave, nombre) values ('vacia', '   ')"],
      ["modo inventado", "insert into producto (categoria_id, nombre, clave, modo) values (1, 'x', 'x', 'regalo')"],
      ["foto con carpeta", "insert into producto (categoria_id, nombre, clave, foto) values (1, 'x', 'x', '../secreto.png')"],
      ["foto que no es imagen", "insert into producto (categoria_id, nombre, clave, foto) values (1, 'x', 'x', 'virus.exe')"],
      ["precio cero", "insert into variante (producto_id, nombre, precio_centavos) values (1, 'Gratis', 0)"],
      ["precio con decimales", "insert into variante (producto_id, nombre, precio_centavos) values (1, 'Raro', 499.9)"],
      ["UPC con letras", "insert into variante (producto_id, nombre, precio_centavos, upc) values (1, 'U', 100, '12345abc')"],
      ["enlace sin https", "update variante_costo set enlace_origen = 'http://tienda.ejemplo' where variante_id = 1"],
      ["producto en categoría que no existe", "insert into producto (categoria_id, nombre, clave) values (99, 'x', 'x')"],
      ["publicado distinto de 0 o 1", "update producto set publicado = 2 where id = 1"],
    ])("%s", (_nombre, sql) => {
      expect(() => db.exec(sql)).toThrow();
    });

    test("acepta una foto válida", () => {
      expect(() => db.exec("update producto set foto = 'tenis-nike_1.webp' where id = 1")).not.toThrow();
    });
  });

  test("borrar un producto borra sus variantes y costos", () => {
    db.exec("delete from producto where id = 2");
    expect(db.prepare("select count(*) n from variante where producto_id = 2").get()).toEqual({ n: 0 });
    expect(db.prepare("select count(*) n from variante_costo where variante_id = 2").get()).toEqual({ n: 0 });
  });

  test("al modificar un producto se actualiza su fecha", () => {
    db.exec("update producto set actualizado_en = '2000-01-01T00:00:00Z' where id = 1");
    expect(db.prepare("select actualizado_en a from producto where id = 1").get()).not.toEqual({ a: "2000-01-01T00:00:00Z" });
  });
});
