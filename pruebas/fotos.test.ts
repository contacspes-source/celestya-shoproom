import type { DatabaseSync } from "node:sqlite";
import { beforeEach, describe, expect, test } from "vitest";
import { esNombreFoto, servirFoto, tipoReal } from "../worker/fotos";
import { manejar, type Entorno } from "../worker/manejador";
import { manejarApiPanel } from "../worker/panel";
import { bucketFalso, comoD1, sqliteConMigraciones } from "./base-de-prueba";

const ORIGEN = "https://celestya-shoproom.com";
const JPG = new Uint8Array([0xff, 0xd8, 0xff, 0xe0, 1, 2, 3, 4]);
const PNG = new Uint8Array([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]);
const WEBP = new Uint8Array([...new TextEncoder().encode("RIFF"), 0, 0, 0, 0, ...new TextEncoder().encode("WEBPVP8 ")]);

let db: DatabaseSync;
let r2: ReturnType<typeof bucketFalso>;

beforeEach(() => {
  db = sqliteConMigraciones();
  db.exec(`
    insert into categoria (id, clave, nombre) values (1, 'tenis', 'Tenis');
    insert into producto (id, categoria_id, nombre, clave) values (1, 1, 'Tenis Air Max', 'tenis-air-max');
  `);
  r2 = bucketFalso();
});

const subir = (bytes: Uint8Array, tipo: string, headers: Record<string, string> = { Origin: ORIGEN }, id = 1) =>
  manejarApiPanel(
    new Request(`${ORIGEN}/panel/api/productos/${id}/foto`, { method: "POST", headers: { "Content-Type": tipo, ...headers }, body: bytes }),
    comoD1(db),
    `/panel/api/productos/${id}/foto`,
    r2.bucket,
  );
const fotoEnBase = () => (db.prepare("select foto from producto where id = 1").get() as { foto: string | null }).foto;

describe("tipoReal y esNombreFoto", () => {
  test("reconoce JPG, PNG y WebP por sus primeros bytes", () => {
    expect(tipoReal(JPG)).toBe("image/jpeg");
    expect(tipoReal(PNG)).toBe("image/png");
    expect(tipoReal(WEBP)).toBe("image/webp");
    expect(tipoReal(new TextEncoder().encode("<svg onload=alert(1)>"))).toBeNull();
    expect(tipoReal(new Uint8Array())).toBeNull();
  });
  test.each([
    ["tenis-air-max-abc123.webp", true],
    ["a.jpg", false],
    ["../secreto.png", false],
    ["carpeta/foto.png", false],
    [".oculta.png", false],
    ["Mayusculas.jpg", false],
    ["foto.svg", false],
  ])("%s → %s", (nombre, ok) => expect(esNombreFoto(nombre)).toBe(ok));
});

describe("subir foto", () => {
  test("guarda la foto en R2 con nombre nuevo y la apunta en la base", async () => {
    const r = await subir(WEBP, "image/webp");
    expect(r.status).toBe(201);
    const { foto } = (await r.json()) as { foto: string };
    expect(foto).toMatch(/^tenis-air-max-[a-z0-9]{6}\.webp$/);
    expect(fotoEnBase()).toBe(foto);
    expect(r2.objetos.get(foto)?.tipo).toBe("image/webp");
  });

  test("al reemplazarla borra la anterior de R2", async () => {
    const primera = ((await (await subir(JPG, "image/jpeg")).json()) as { foto: string }).foto;
    const segunda = ((await (await subir(PNG, "image/png")).json()) as { foto: string }).foto;
    expect(segunda).toMatch(/\.png$/);
    expect([...r2.objetos.keys()]).toEqual([segunda]);
    expect(primera).not.toBe(segunda);
  });

  test("rechaza un archivo que dice ser imagen pero no lo es", async () => {
    const r = await subir(new TextEncoder().encode("<html>hola</html>"), "image/png");
    expect(r.status).toBe(415);
    expect(r2.objetos.size).toBe(0);
    expect(fotoEnBase()).toBeNull();
  });

  test("rechaza tipos que no son WebP/JPG/PNG (SVG puede llevar código)", async () => {
    expect((await subir(new TextEncoder().encode("<svg/>"), "image/svg+xml")).status).toBe(415);
  });

  test("rechaza fotos de más de 5 MB y cuerpos vacíos", async () => {
    const grande = new Uint8Array(5 * 1024 * 1024 + 1);
    grande.set(JPG);
    expect((await subir(grande, "image/jpeg")).status).toBe(413);
    expect((await subir(new Uint8Array(), "image/jpeg")).status).toBe(400);
  });

  test("producto que no existe → 404 y no sube nada", async () => {
    expect((await subir(JPG, "image/jpeg", { Origin: ORIGEN }, 99)).status).toBe(404);
    expect(r2.objetos.size).toBe(0);
  });

  test("protección CSRF: otro origen → 403", async () => {
    expect((await subir(JPG, "image/jpeg", { Origin: "https://malo.ejemplo" })).status).toBe(403);
    expect((await subir(JPG, "image/jpeg", {})).status).toBe(403);
  });

  test("sin bucket configurado → 503", async () => {
    const r = await manejarApiPanel(
      new Request(`${ORIGEN}/panel/api/productos/1/foto`, { method: "POST", headers: { Origin: ORIGEN, "Content-Type": "image/jpeg" }, body: JPG }),
      comoD1(db),
      "/panel/api/productos/1/foto",
      undefined,
    );
    expect(r.status).toBe(503);
  });
});

describe("quitar foto", () => {
  test("la quita de la base y de R2", async () => {
    await subir(JPG, "image/jpeg");
    const r = await manejarApiPanel(
      new Request(`${ORIGEN}/panel/api/productos/1/foto`, { method: "DELETE", headers: { Origin: ORIGEN } }),
      comoD1(db),
      "/panel/api/productos/1/foto",
      r2.bucket,
    );
    expect(r.status).toBe(200);
    expect(fotoEnBase()).toBeNull();
    expect(r2.objetos.size).toBe(0);
  });

  test("solo POST y DELETE", async () => {
    const r = await manejarApiPanel(new Request(`${ORIGEN}/panel/api/productos/1/foto`), comoD1(db), "/panel/api/productos/1/foto", r2.bucket);
    expect(r.status).toBe(405);
  });
});

describe("GET /fotos/<archivo> (público)", () => {
  const entorno = (): Entorno => ({ DB: comoD1(db), ASSETS: { fetch: async () => new Response("asset") }, FOTOS: r2.bucket });

  test("sirve la foto con su tipo y caché de un año", async () => {
    const foto = ((await (await subir(WEBP, "image/webp")).json()) as { foto: string }).foto;
    const r = await manejar(new Request(`${ORIGEN}/fotos/${foto}`), entorno());
    expect(r.status).toBe(200);
    expect(r.headers.get("Content-Type")).toBe("image/webp");
    expect(r.headers.get("Cache-Control")).toBe("public, max-age=31536000, immutable");
    expect(new Uint8Array(await r.arrayBuffer())).toEqual(WEBP);
  });

  test("foto que no existe o nombre raro → 404 (sin tocar R2 con nombres raros)", async () => {
    let pedidas = 0;
    const espia = { ...r2.bucket, get: async (c: string) => (pedidas++, r2.bucket.get(c)) };
    expect((await servirFoto(new Request(`${ORIGEN}/fotos/x`), espia, "no-existe-123.webp")).status).toBe(404);
    expect((await servirFoto(new Request(`${ORIGEN}/fotos/x`), espia, "..%2Fsecreto.png")).status).toBe(404);
    expect((await servirFoto(new Request(`${ORIGEN}/fotos/x`), espia, "foto.svg")).status).toBe(404);
    expect(pedidas).toBe(1);
  });

  test("HEAD sin cuerpo; POST no permitido", async () => {
    const foto = ((await (await subir(JPG, "image/jpeg")).json()) as { foto: string }).foto;
    const head = await manejar(new Request(`${ORIGEN}/fotos/${foto}`, { method: "HEAD" }), entorno());
    expect(head.status).toBe(200);
    expect(await head.text()).toBe("");
    expect((await manejar(new Request(`${ORIGEN}/fotos/${foto}`, { method: "POST" }), entorno())).status).toBe(405);
  });
});
