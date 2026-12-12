import { beforeAll, describe, expect, test } from "vitest";
import { verificarPase, type ConfigAcceso, type LlavePublica } from "../worker/acceso";
import { configAcceso, manejar, type Entorno } from "../worker/manejador";
import { comoD1, sqliteConMigraciones } from "./base-de-prueba";

// Simulamos Cloudflare Access: creamos un par de llaves RSA, publicamos la
// pública como lo haría Access y firmamos pases con la privada.
const EQUIPO = "https://celestya.cloudflareaccess.com";
const AUD = "a".repeat(64);
const CONFIG: ConfigAcceso = { equipo: EQUIPO, aud: AUD };
const AHORA = Date.UTC(2026, 11, 12, 12, 0, 0);
const s = Math.floor(AHORA / 1000);

let privada: CryptoKey;
let otraPrivada: CryptoKey;
let publicas: LlavePublica[];

const b64url = (bytes: Uint8Array) => Buffer.from(bytes).toString("base64url");
const parte = (obj: unknown) => b64url(new TextEncoder().encode(JSON.stringify(obj)));

async function firmar(datos: Record<string, unknown>, opciones: { llave?: CryptoKey; cabecera?: Record<string, unknown> } = {}) {
  const cabecera = opciones.cabecera ?? { alg: "RS256", kid: "llave-1", typ: "JWT" };
  const sinFirma = `${parte(cabecera)}.${parte(datos)}`;
  const firma = await crypto.subtle.sign("RSASSA-PKCS1-v1_5", opciones.llave ?? privada, new TextEncoder().encode(sinFirma));
  return `${sinFirma}.${b64url(new Uint8Array(firma))}`;
}

const datosValidos = (extra: Record<string, unknown> = {}) => ({
  iss: EQUIPO,
  aud: [AUD],
  email: "jorge@ejemplo.com",
  iat: s - 10,
  nbf: s - 10,
  exp: s + 3600,
  ...extra,
});

const llaves = async () => publicas;

beforeAll(async () => {
  const algoritmo = { name: "RSASSA-PKCS1-v1_5", modulusLength: 2048, publicExponent: new Uint8Array([1, 0, 1]), hash: "SHA-256" };
  const par = (await crypto.subtle.generateKey(algoritmo, true, ["sign", "verify"])) as CryptoKeyPair;
  const otroPar = (await crypto.subtle.generateKey(algoritmo, true, ["sign", "verify"])) as CryptoKeyPair;
  privada = par.privateKey;
  otraPrivada = otroPar.privateKey;
  publicas = [{ ...(await crypto.subtle.exportKey("jwk", par.publicKey)), kid: "llave-1" }];
});

describe("verificarPase", () => {
  test("acepta un pase válido y devuelve el correo", async () => {
    expect(await verificarPase(await firmar(datosValidos()), CONFIG, llaves, AHORA)).toEqual({ correo: "jorge@ejemplo.com" });
  });

  test("acepta aud como texto (no solo lista) y el equipo con diagonal final", async () => {
    const pase = await firmar(datosValidos({ aud: AUD, iss: EQUIPO + "/" }));
    expect(await verificarPase(pase, CONFIG, llaves, AHORA)).not.toBeNull();
  });

  test("rechaza si no hay pase o no tiene forma de JWT", async () => {
    expect(await verificarPase(null, CONFIG, llaves, AHORA)).toBeNull();
    expect(await verificarPase("", CONFIG, llaves, AHORA)).toBeNull();
    expect(await verificarPase("no.es-un.pase", CONFIG, llaves, AHORA)).toBeNull();
    expect(await verificarPase("a.b", CONFIG, llaves, AHORA)).toBeNull();
  });

  test("rechaza un pase firmado con otra llave", async () => {
    expect(await verificarPase(await firmar(datosValidos(), { llave: otraPrivada }), CONFIG, llaves, AHORA)).toBeNull();
  });

  test("rechaza un pase alterado (cambiar el correo rompe la firma)", async () => {
    const [c, , f] = (await firmar(datosValidos())).split(".");
    const alterado = `${c}.${parte(datosValidos({ email: "intruso@ejemplo.com" }))}.${f}`;
    expect(await verificarPase(alterado, CONFIG, llaves, AHORA)).toBeNull();
  });

  test('rechaza alg "none" y otros algoritmos', async () => {
    const sinFirma = `${parte({ alg: "none", kid: "llave-1" })}.${parte(datosValidos())}.`;
    expect(await verificarPase(sinFirma, CONFIG, llaves, AHORA)).toBeNull();
    const hs = await firmar(datosValidos(), { cabecera: { alg: "HS256", kid: "llave-1" } });
    expect(await verificarPase(hs, CONFIG, llaves, AHORA)).toBeNull();
  });

  test("rechaza si el kid no está entre las llaves publicadas", async () => {
    const pase = await firmar(datosValidos(), { cabecera: { alg: "RS256", kid: "otra" } });
    expect(await verificarPase(pase, CONFIG, llaves, AHORA)).toBeNull();
  });

  test("rechaza otro emisor o otra aplicación", async () => {
    expect(await verificarPase(await firmar(datosValidos({ iss: "https://otro.cloudflareaccess.com" })), CONFIG, llaves, AHORA)).toBeNull();
    expect(await verificarPase(await firmar(datosValidos({ aud: ["b".repeat(64)] })), CONFIG, llaves, AHORA)).toBeNull();
  });

  test("rechaza un pase vencido o que aún no vale (con 60 s de margen)", async () => {
    expect(await verificarPase(await firmar(datosValidos({ exp: s - 61 })), CONFIG, llaves, AHORA)).toBeNull();
    expect(await verificarPase(await firmar(datosValidos({ exp: s - 30 })), CONFIG, llaves, AHORA)).not.toBeNull();
    expect(await verificarPase(await firmar(datosValidos({ nbf: s + 120 })), CONFIG, llaves, AHORA)).toBeNull();
    expect(await verificarPase(await firmar(datosValidos({ exp: undefined })), CONFIG, llaves, AHORA)).toBeNull();
  });

  test("rechaza un pase sin correo", async () => {
    expect(await verificarPase(await firmar(datosValidos({ email: undefined })), CONFIG, llaves, AHORA)).toBeNull();
  });

  test("si no se pueden obtener las llaves, la puerta queda cerrada", async () => {
    const falla = async (): Promise<LlavePublica[]> => {
      throw new Error("sin red");
    };
    expect(await verificarPase(await firmar(datosValidos()), CONFIG, falla, AHORA)).toBeNull();
  });
});

describe("configAcceso", () => {
  const base = { DB: {} as Entorno["DB"], ASSETS: { fetch: async () => new Response() } };
  test("acepta un equipo de Access y un AUD de 64 caracteres", () => {
    expect(configAcceso({ ...base, ACCESS_EQUIPO: EQUIPO + "/", ACCESS_AUD: AUD })).toEqual(CONFIG);
  });
  test.each([
    ["vacío", "", ""],
    ["sin AUD", EQUIPO, ""],
    ["equipo que no es de Access", "https://malo.ejemplo.com", AUD],
    ["equipo sin https", "http://celestya.cloudflareaccess.com", AUD],
    ["AUD corto", EQUIPO, "abc"],
  ])("rechaza: %s", (_n, equipo, aud) => {
    expect(configAcceso({ ...base, ACCESS_EQUIPO: equipo, ACCESS_AUD: aud })).toBeNull();
  });
});

describe("/panel en el Worker", () => {
  let assets: string[];
  const entorno = (config: Partial<Entorno> = { ACCESS_EQUIPO: EQUIPO, ACCESS_AUD: AUD }): Entorno => ({
    DB: comoD1(sqliteConMigraciones()),
    ASSETS: {
      fetch: async (p) => {
        assets.push(new URL(p.url).pathname);
        return new Response("<h1>panel</h1>", { headers: { "Content-Type": "text/html" } });
      },
    },
    ...config,
  });
  const pedir = async (ruta: string, opciones: { pase?: string; metodo?: string; config?: Partial<Entorno> } = {}) => {
    assets = [];
    const headers = opciones.pase ? { "Cf-Access-Jwt-Assertion": opciones.pase } : undefined;
    const peticion = new Request("https://celestya-shoproom.com" + ruta, { method: opciones.metodo ?? "GET", headers });
    // pases firmados "ahora" para que no estén vencidos con el reloj real
    return manejar(peticion, entorno(opciones.config), llaves);
  };
  const paseDeAhora = () => {
    const t = Math.floor(Date.now() / 1000);
    return firmar(datosValidos({ iat: t, nbf: t, exp: t + 3600 }));
  };

  test("sin configurar Access, el panel responde 503 y no sirve nada", async () => {
    const r = await pedir("/panel/", { pase: await paseDeAhora(), config: { ACCESS_EQUIPO: "", ACCESS_AUD: "" } });
    expect(r.status).toBe(503);
    expect(assets).toEqual([]);
  });

  test.each(["/panel", "/panel/", "/panel/index.html", "/panel/api/yo"])("sin pase, %s responde 403", async (ruta) => {
    const r = await pedir(ruta);
    expect(r.status).toBe(403);
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(assets).toEqual([]);
  });

  test("con pase inválido responde 403", async () => {
    const malo = await firmar(datosValidos(), { llave: otraPrivada });
    expect((await pedir("/panel/", { pase: malo })).status).toBe(403);
  });

  test("con pase válido sirve la página del panel sin caché", async () => {
    const r = await pedir("/panel/", { pase: await paseDeAhora() });
    expect(r.status).toBe(200);
    expect(await r.text()).toBe("<h1>panel</h1>");
    expect(r.headers.get("Cache-Control")).toBe("no-store");
    expect(assets).toEqual(["/panel/"]);
  });

  test("/panel/api/yo devuelve el correo de quien entró", async () => {
    const r = await pedir("/panel/api/yo", { pase: await paseDeAhora() });
    expect(r.status).toBe(200);
    expect(await r.json()).toEqual({ correo: "jorge@ejemplo.com" });
  });

  test("/panel/api/yo solo acepta GET y otras rutas de la API dan 404", async () => {
    const pase = await paseDeAhora();
    expect((await pedir("/panel/api/yo", { pase, metodo: "POST" })).status).toBe(405);
    expect((await pedir("/panel/api/nada", { pase })).status).toBe(404);
    // y la API del panel también queda detrás del candado
    expect((await pedir("/panel/api/catalogo")).status).toBe(403);
    expect((await pedir("/panel/api/catalogo", { pase })).status).toBe(200);
  });

  test("rutas parecidas que no son el panel no pasan por el candado", async () => {
    const r = await pedir("/panelito");
    expect(r.status).toBe(200);
    expect(assets).toEqual(["/panelito"]);
  });
});
